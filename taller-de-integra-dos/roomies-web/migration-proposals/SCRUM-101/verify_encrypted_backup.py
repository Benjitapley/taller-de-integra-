"""Accept a SCRUM-101 backup after custody-side decryption and TOC verification."""

import argparse
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
from collections import Counter
from pathlib import Path


IMAGE = "postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929"
GPG = Path(r"C:\Program Files\GnuPG\bin\gpg.exe")
REPO = Path(__file__).resolve().parents[4]
SCHEMAS = {"haycupo", "auth_users", "listado_applications"}
KNOWN_TABLES = {
    "haycupo.usuario", "haycupo.publicacion", "haycupo.imagen_publicacion", "haycupo.conexion",
    "auth_users.identidad", "auth_users.sesion_revocada",
    "listado_applications.postulacion", "listado_applications.publicacion_metadata",
    "listado_applications.publication_image_operation", "listado_applications.region",
    "listado_applications.comuna",
}
TOC_ENTRY = re.compile(
    r"^\d+; \d+ \d+ (SCHEMA|TABLE DATA|TABLE(?! ATTACH )|SEQUENCE SET|SEQUENCE(?! OWNED BY ))"
    r" (\S+) (\S+)(?: |$)"
)


class VerificationError(ValueError):
    """A diagnostic containing only fixed text."""


def sha256(value):
    if not re.fullmatch(r"[0-9a-fA-F]{64}", value):
        raise argparse.ArgumentTypeError("Se requieren 64 caracteres hexadecimales")
    return value.lower()


def hash_stream(stream):
    digest = hashlib.sha256()
    for block in iter(lambda: stream.read(65536), b""):
        digest.update(block)
    return digest.hexdigest()


def approved_inventory(path):
    inventory = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(inventory, dict) or set(inventory) != {"tables", "sequences"}:
        raise VerificationError("El inventario aprobado debe contener tables y sequences.")
    for names in inventory.values():
        if not isinstance(names, list) or any(
            not isinstance(name, str) or not re.fullmatch(r"[a-z_][a-z_0-9]*\.[a-z_][a-z_0-9]*", name)
            or name.split(".")[0] not in SCHEMAS for name in names
        ) or len(names) != len(set(names)):
            raise VerificationError("Inventario inválido: se esperan nombres esquema.objeto únicos.")
    tables, sequences = (set(inventory[field]) for field in ("tables", "sequences"))
    if not KNOWN_TABLES <= tables or not sequences or tables & sequences:
        raise VerificationError("El inventario aprobado omite tablas o secuencias del alcance.")
    return tables, sequences


def verify_toc(toc, tables, sequences):
    entries = Counter()
    for line in toc.decode("utf-8", errors="replace").splitlines():
        match = TOC_ENTRY.match(line)
        if match:
            kind, schema, name = match.groups()
            entries[kind, name if kind == "SCHEMA" and schema == "-" else f"{schema}.{name}"] += 1
    expected = Counter({("SCHEMA", schema): 1 for schema in SCHEMAS})
    for kind, objects in (
        ("TABLE", tables), ("TABLE DATA", tables),
        ("SEQUENCE", sequences), ("SEQUENCE SET", sequences),
    ):
        expected.update({(kind, name): 1 for name in objects})
    if entries != expected:
        raise VerificationError("El TOC difiere del inventario aprobado de esquemas, tablas, datos o secuencias.")


def decrypt_and_inspect(source, home):
    decrypt = [str(GPG), "--no-options", "--homedir", str(home), "--batch", "--no-tty",
               "--output", "-", "--decrypt"]
    toc_reader = [
        "docker", "run", "--rm", "-i", "--pull=never", "--network", "none", "--read-only",
        "--log-driver", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--tmpfs", "/var/lib/postgresql/data:rw,noexec,nosuid,nodev",
        "--entrypoint", "pg_restore", IMAGE, "--list",
    ]
    digest = hashlib.sha256()
    header = b""
    toc = bytearray()
    reader_errors = []
    with subprocess.Popen(decrypt, stdin=source, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as gpg:
        try:
            with subprocess.Popen(
                toc_reader, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
            ) as restore:
                def read_toc():
                    try:
                        for part in iter(lambda: restore.stdout.read(65536), b""):
                            if len(toc) + len(part) <= 8 * 1024 * 1024:
                                toc.extend(part)
                            else:
                                reader_errors.append("TOC demasiado grande")
                                break
                    except OSError:
                        reader_errors.append("Error leyendo el TOC")
                    finally:
                        restore.stdout.close()

                reader = threading.Thread(target=read_toc)
                reader.start()
                try:
                    feed_toc = True
                    for block in iter(lambda: gpg.stdout.read(65536), b""):
                        digest.update(block)
                        header = (header + block[:5])[:5]
                        if feed_toc:
                            try:
                                restore.stdin.write(block)
                            except BrokenPipeError:
                                # --list may finish at the TOC. GPG must still reach EOF.
                                feed_toc = False
                    try:
                        restore.stdin.close()
                    except BrokenPipeError:
                        pass
                    gpg_status = gpg.wait(timeout=30)
                    restore_status = restore.wait(timeout=30)
                except BaseException:
                    restore.kill()
                    raise
                finally:
                    reader.join()
        except BaseException:
            gpg.kill()
            raise
    print(f"GPG={gpg_status}; pg_restore --list={restore_status}")
    if gpg_status or restore_status or reader_errors or header != b"PGDMP":
        raise VerificationError("Falló el descifrado completo o la lectura del archivo custom.")
    return digest.hexdigest(), bytes(toc)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", required=True, type=Path)
    parser.add_argument("--cipher-sha256", required=True, type=sha256)
    parser.add_argument("--dump-sha256", required=True, type=sha256)
    parser.add_argument("--gpg-home", required=True, type=Path)
    parser.add_argument("--inventory", required=True, type=Path)
    args = parser.parse_args()
    if os.name != "nt":
        raise VerificationError("La promoción sin sobrescritura de este controlador requiere Windows.")
    if args.file.is_symlink() or not args.file.name.endswith(".gpg.partial"):
        raise VerificationError("Se requiere el archivo original .gpg.partial, sin enlace simbólico.")
    source_path = args.file.resolve(strict=True)
    home = args.gpg_home.resolve(strict=True)
    if not home.is_dir() or any(path.is_relative_to(REPO) for path in (source_path, home)):
        raise VerificationError("El respaldo y el llavero privado deben estar fuera del repositorio.")
    target = source_path.with_suffix("")
    if os.path.lexists(target):
        raise VerificationError("El nombre final ya existe. No se sobrescribirá.")
    tables, sequences = approved_inventory(args.inventory)
    with source_path.open("rb") as source:
        initial = os.fstat(source.fileno())
        if not hmac.compare_digest(hash_stream(source), args.cipher_sha256):
            raise VerificationError("SHA-256 del cifrado incorrecto.")
        source.seek(0)
        plain_hash, toc = decrypt_and_inspect(source, home)
        if not hmac.compare_digest(plain_hash, args.dump_sha256):
            raise VerificationError("SHA-256 del dump descifrado incorrecto.")
        verify_toc(toc, tables, sequences)
        source.seek(0)
        if not hmac.compare_digest(hash_stream(source), args.cipher_sha256):
            raise VerificationError("El cifrado cambió durante la verificación.")
    current = source_path.stat()
    if not os.path.samestat(initial, current) or (initial.st_size, initial.st_mtime_ns) != (
        current.st_size, current.st_mtime_ns
    ):
        raise VerificationError("El archivo cambió antes de su promoción.")
    # On Windows rename fails if the destination already exists.
    source_path.rename(target)
    print(f"Respaldo aceptado: {target.name}. Cifrado, flujo completo y TOC coinciden.")


if __name__ == "__main__":
    try:
        main()
    except VerificationError as exc:
        print(f"Detenido: {exc}", file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt) as exc:
        print(f"Detenido: {type(exc).__name__}. No se eliminó el candidato.", file=sys.stderr)
        sys.exit(1)

"""Stream one SCRUM-101 PostgreSQL custom dump into the approved public key."""

import argparse
import getpass
import hashlib
import re
import subprocess
import sys
import warnings
from pathlib import Path
from uuid import uuid4


IMAGE = "postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929"
GPG = Path(r"C:\Program Files\GnuPG\bin\gpg.exe")
TEST_KEY = "E726EF00CECC8398E238DAC09342F125B5000AE8"
REPO = Path(__file__).resolve().parents[4]
CLIENT = r"""
set -eu
umask 077
IFS= read -r entry
test -n "$entry"
printf '%s\n' "$entry" > /run/pg-secret/pgpass
unset entry
exec timeout 600 pg_dump --no-password --format=custom --strict-names \
    --lock-wait-timeout=5s --no-acl --no-large-objects \
    --schema=haycupo --schema=auth_users --schema=listado_applications
"""


class ValidationError(ValueError):
    """A diagnostic whose message contains only fixed text."""


def pgpass_field(value):
    if any(character in value for character in "\r\n\0"):
        raise ValueError("Campo pgpass inválido")
    return value.replace("\\", "\\\\").replace(":", "\\:")


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def capture(args, gpg):
    run = "scrum101-backup-" + uuid4().hex
    output = args.output_dir / (run + ".dump.gpg.partial")
    docker = [
        "docker", "run", "--rm", "-i", "--pull=never", "--name", run,
        "--network", "bridge", "--read-only", "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges", "--log-driver", "none",
        "--tmpfs", "/run/pg-secret:rw,noexec,nosuid,nodev,mode=0700",
        "--tmpfs", "/var/lib/postgresql/data:rw,noexec,nosuid,nodev",
        "--mount", f"type=bind,source={args.ca},target=/run/source-ca.crt,readonly",
        "-e", f"PGHOST={args.host}", "-e", "PGPORT=5432",
        "-e", f"PGDATABASE={args.database}", "-e", f"PGUSER={args.user}",
        "-e", "PGSSLMODE=verify-full", "-e", "PGSSLROOTCERT=/run/source-ca.crt",
        "-e", "PGGSSENCMODE=disable", "-e", "PGCONNECT_TIMEOUT=5",
        "-e", "PGPASSFILE=/run/pg-secret/pgpass",
        "--entrypoint", "/bin/sh", IMAGE, "-c", CLIENT,
    ]
    encrypt = gpg + [
        "--batch", "--no-tty", "--trust-model", "always", "--recipient", args.recipient,
        "--cipher-algo", "AES256", "--compress-algo", "none", "--output", "-", "--encrypt",
    ]
    if not sys.stdin.isatty():
        raise ValueError("Se necesita una consola interactiva para la entrada oculta")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        password = getpass.getpass("Contraseña PostgreSQL (entrada oculta): ")
    if not password:
        raise ValueError("Credencial vacía")
    fields = (args.host, "5432", args.database, args.user, password)
    entry = (":".join(map(pgpass_field, fields)) + "\n").encode("utf-8")
    del fields, password

    digest = hashlib.sha256()
    total = 0
    header = b""
    print(f"Archivo candidato: {output}", flush=True)
    with output.open("xb") as encrypted, subprocess.Popen(
        docker, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
    ) as dump:
        try:
            with subprocess.Popen(
                encrypt, stdin=subprocess.PIPE, stdout=encrypted, stderr=subprocess.DEVNULL
            ) as cipher:
                try:
                    dump.stdin.write(entry)
                    dump.stdin.close()
                    del entry
                    for chunk in iter(lambda: dump.stdout.read(65536), b""):
                        digest.update(chunk)
                        total += len(chunk)
                        header = (header + chunk[:5])[:5]
                        cipher.stdin.write(chunk)
                    cipher.stdin.close()
                    dump_status = dump.wait(timeout=30)
                    cipher_status = cipher.wait(timeout=30)
                except BaseException:
                    cipher.kill()
                    raise
        except BaseException:
            dump.kill()
            raise
    print(f"docker/pg_dump={dump_status}; GPG={cipher_status}; bytes={total}")
    if dump_status or cipher_status or header != b"PGDMP" or not output.stat().st_size:
        raise ValueError("Captura incompleta o formato inesperado")
    print("SHA-256 del flujo custom:", digest.hexdigest())
    print("SHA-256 del cifrado:", file_hash(output))
    print("Candidato pendiente de validación independiente por el custodio.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True)
    parser.add_argument("--database", required=True)
    parser.add_argument("--user", required=True)
    parser.add_argument("--ca", required=True, type=Path)
    parser.add_argument("--ca-sha256", required=True)
    parser.add_argument("--gpg-home", required=True, type=Path)
    parser.add_argument("--recipient", required=True)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--capture", action="store_true", help="Permitir la captura tras aprobar la custodia")
    args = parser.parse_args()
    args.host = args.host.strip().lower()
    args.recipient = "".join(args.recipient.split()).upper()
    args.ca_sha256 = args.ca_sha256.strip().lower()
    if not re.fullmatch(r"db\.[a-z0-9]+\.supabase\.co|[a-z0-9-]+\.pooler\.supabase\.com", args.host):
        raise ValidationError("--host debe contener solo el hostname directo o del Session pooler, sin URL ni puerto.")
    if not re.fullmatch(r"[0-9A-F]{40}|[0-9A-F]{64}", args.recipient):
        raise ValidationError("--recipient requiere la huella OpenPGP completa de la clave primaria.")
    if args.recipient == TEST_KEY:
        raise ValidationError("--recipient corresponde a la clave ficticia, excluida de la captura real.")
    if not re.fullmatch(r"[0-9a-f]{64}", args.ca_sha256):
        raise ValidationError("--ca-sha256 requiere los 64 caracteres hexadecimales de la huella aprobada.")
    for field in ("ca", "gpg_home", "output_dir"):
        option = "--" + field.replace("_", "-")
        try:
            path = getattr(args, field).resolve(strict=True)
        except OSError:
            raise ValidationError(f"{option}: ruta inexistente o inaccesible.") from None
        if path.is_relative_to(REPO):
            raise ValidationError(f"{option}: la ruta resuelta debe quedar fuera del repositorio.")
        setattr(args, field, path)
    if not args.ca.is_file():
        raise ValidationError("--ca debe apuntar a un archivo de certificado.")
    try:
        ca_hash = file_hash(args.ca)
    except OSError:
        raise ValidationError("--ca: no se pudo leer el certificado.") from None
    if ca_hash != args.ca_sha256:
        raise ValidationError("--ca: la huella del archivo difiere de --ca-sha256.")
    if not args.gpg_home.is_dir():
        raise ValidationError("--gpg-home debe apuntar a un directorio de llavero.")
    if not args.output_dir.is_dir():
        raise ValidationError("--output-dir debe apuntar a un directorio de respaldo.")
    gpg = [str(GPG), "--no-options", "--homedir", str(args.gpg_home)]
    try:
        keys = subprocess.run(
            gpg + ["--batch", "--with-colons", "--with-fingerprint", "--list-keys", args.recipient],
            check=True, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15,
        ).stdout.splitlines()
    except (OSError, subprocess.SubprocessError):
        raise ValidationError("GPG no pudo consultar --recipient en --gpg-home. Revisa el llavero y la clave pública importada.") from None
    fingerprints = [line.split(":")[9] for line in keys if line.startswith("fpr:")]
    if not fingerprints or fingerprints[0] != args.recipient:
        raise ValidationError("--recipient difiere de la huella de la clave primaria en el llavero.")
    if not any(
        line.startswith("sub:") and "e" in line.split(":")[11] and line.split(":")[1] not in ("r", "e", "d", "i")
        for line in keys
    ):
        raise ValidationError("La clave pública de custodia carece de una subclave de cifrado utilizable.")
    print("CA y destinatario cotejados localmente.")
    if args.capture:
        capture(args, gpg)
    else:
        print("Validación local; no se abrió una conexión ni se solicitó la credencial.")


if __name__ == "__main__":
    try:
        main()
    except ValidationError as exc:
        print(f"Detenido: {exc}", file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, subprocess.SubprocessError, getpass.GetPassWarning, KeyboardInterrupt) as exc:
        print(f"Detenido: {type(exc).__name__}. No se reintentó la captura.", file=sys.stderr)
        sys.exit(1)

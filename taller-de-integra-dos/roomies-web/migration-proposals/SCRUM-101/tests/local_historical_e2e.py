"""Explicit local rehearsal of the approved historical backup. No remote connections."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import kubero_historical as k
import historical_load as h


CIPHER = "d53fd1f1a6e061a1cbfd17043f23f4465095580462b36d2fd7cbcf45e4d48902"
DUMP = "32510c93c0d6baeadbf688c05a8af1380973aff2276f35d04beaefe837da3416"
TLS_IMAGE = "sha256:647e22c52f7e48f72c4069fa7c44c72b410f310ec874a41e0a5a6442116a19f7"
LABEL = "scrum101.historical-e2e"


class CommandFailed(Exception):
    def __init__(self, program, result):
        self.code = result.returncode
        states = re.findall(rb"ERROR:\s+([0-9A-Z]{5})", result.stderr)
        self.state = states[-1].decode() if states else "no disponible"
        status = sorted(set(re.findall(rb"\[GNUPG:\] (\w+)", result.stderr)))
        suffix = "; GPG=" + ",".join(item.decode() for item in status) if status else ""
        super().__init__(f"{Path(program).name}={self.code}; SQLSTATE={self.state}{suffix}")


def run(*command, data=None, cwd=None, timeout=180):
    result = subprocess.run(command, input=data, capture_output=True, cwd=cwd, timeout=timeout)
    if result.returncode:
        raise CommandFailed(command[0], result)
    return result.stdout


def docker(*command, **kwargs):
    return run("docker", *command, **kwargs)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def local_sql(container, database, statement):
    return docker(
        "exec", "-i", container, "psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-v",
        "VERBOSITY=sqlstate", "-h", "/var/run/postgresql", "-d", database, "-U", "postgres",
        data=statement.encode(),
    ).decode().strip()


def wait_ready(container):
    for _ in range(35):
        try:
            docker("exec", container, "sh", "-ec",
                   'test "$(cat /proc/1/comm)" = postgres && pg_isready -q', timeout=5)
            return
        except CommandFailed:
            if docker("inspect", "--format", "{{.State.Running}}", container).strip() != b"true":
                break
            time.sleep(1)
    raise ValueError("PostgreSQL local no quedó listo")


def create(name, image, *options, server_args=()):
    volume = name + "-data"
    h.require(docker("volume", "ls", "-q", "--filter", "name=" + volume).strip() == b"",
              "Ya existe el volumen de ensayo")
    docker("volume", "create", "--label", f"{LABEL}={name}", volume)
    h.require(docker("volume", "inspect", "--format", '{{index .Labels "scrum101.historical-e2e"}}',
                     volume).decode().strip() == name, "Volumen no atribuible al ensayo")
    cid = docker(
        "create", "--pull=never", "--name", name, "--label", f"{LABEL}={name}",
        "--network", "none", "--log-driver", "none", "--mount",
        f"type=volume,source={volume},target=/var/lib/postgresql/data", *options, image, *server_args,
    ).decode().strip()
    info = h.inspect(cid)
    config = info["HostConfig"]
    h.require(
        info["Id"] == cid and info["Config"]["Labels"].get(LABEL) == name
        and config["NetworkMode"] == "none" and not config["PortBindings"]
        and [(m["Type"], m["Name"], m["Destination"]) for m in info["Mounts"]]
        == [("volume", volume, "/var/lib/postgresql/data")],
        "Contenedor local sin aislamiento comprobado",
    )
    print(f"{name} {cid} volumen={volume}", flush=True)
    docker("start", cid)
    wait_ready(cid)
    return cid


def counts(cid, db, schemas):
    names = ",".join(repr(schema) for schema in schemas)
    query = f"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT format('SELECT %L, count(*) FROM %I.%I;', schemaname||'.'||tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname IN ({names}) ORDER BY schemaname,tablename
\gexec
SELECT 'secuencias',count(*) FROM pg_sequences WHERE schemaname IN ({names});
ROLLBACK;
"""
    return dict((table, int(count)) for table, count in
                (line.split("|") for line in local_sql(cid, db, query).splitlines()))


def target_connect(cid, sql):
    # Inside the isolated target, resolve the verified DNS SAN to its own loopback.
    command = [
        "exec", "-i", "-e", "PGHOST=" + k.HOST, "-e", "PGHOSTADDR=127.0.0.1",
        "-e", "PGPORT=5432", "-e", "PGDATABASE=" + k.DATABASE, "-e", "PGUSER=postgres",
        "-e", "PGSSLMODE=verify-full", "-e", "PGGSSENCMODE=disable",
        "-e", "PGSSLROOTCERT=/tmp/rehearsal-ca.crt", cid, "sh", "-ec",
        'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -XqAtw -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -f -',
    ]
    return docker(*command, data=sql.encode()).decode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("backup", "keyring", "gpg", "bash", "workdir"):
        parser.add_argument("--" + option, required=True, type=Path)
    args = parser.parse_args()
    h.require(args.workdir.is_dir() and not args.workdir.resolve().is_relative_to(k.ROOT.parents[3]),
              "El directorio protegido debe estar fuera del worktree")
    h.require(args.gpg.is_file() and args.bash.is_file(), "Falta GPG o Bash autorizado")
    os.environ["PATH"] = str(args.gpg.parent) + os.pathsep + os.environ["PATH"]
    print("Verificando respaldo y descifrando en memoria", flush=True)
    h.require(digest(args.backup.read_bytes()) == CIPHER, "SHA-256 del cifrado inesperado")
    archive = run(str(args.gpg), "--no-options", "--status-fd", "2", "--homedir", str(args.keyring),
                  "--decrypt", str(args.backup), timeout=180)
    h.require(digest(archive) == DUMP, "SHA-256 del dump inesperado")
    print(f"GPG=0; dump={len(archive)} bytes; ambas huellas coinciden", flush=True)
    docker("image", "inspect", h.IMAGE, TLS_IMAGE, "--format", "{{.Id}}")
    name = "scrum101-hist-e2e-" + secrets.token_hex(6)
    src = create(name + "-origin", h.IMAGE, "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
                 server_args=("-c", "listen_addresses="))
    local_sql(src, "postgres", """
CREATE TYPE public.estadoconexion AS ENUM ('Pendiente','Aceptada','Rechazada');
CREATE ROLE sql_auth_users NOLOGIN;
CREATE ROLE sql_listado_applications NOLOGIN;
""")
    docker("exec", "-i", src, "pg_restore", "--single-transaction", "--exit-on-error", "--no-owner",
           "--no-acl", "-h", "/var/run/postgresql", "-U", "postgres", "-d", "postgres", data=archive)
    del archive
    origin = counts(src, "postgres", ("haycupo", "auth_users", "listado_applications"))
    h.require(origin.pop("secuencias") == 6 and len(origin) == 18 and sum(origin.values()) == 411,
              "Inventario histórico inesperado")
    h.require(origin.get("haycupo.conexion") == 3, "Inventario de Match inesperado")
    print("pg_restore=0; origen: 18 tablas, 6 secuencias, 411 filas", flush=True)
    with tempfile.TemporaryDirectory(prefix=name + "-", dir=args.workdir) as directory:
        work = Path(directory)
        run(str(args.bash), str(k.ROOT / "postgres-tls/generar-certificados.sh"),
            "roomies-pg-tls-test", "roomies", "test", cwd=work)
        certs = work / "certs-roomies-pg-tls-test"
        env = work / "local.env"
        env.write_text(
            f"POSTGRES_DB={k.DATABASE}\nPOSTGRES_PASSWORD={secrets.token_hex(24)}\n"
            "TLS_CERT_B64=" + (certs / "TLS_CERT_B64.txt").read_text().strip() + "\n"
            "TLS_KEY_B64=" + (certs / "TLS_KEY_B64.txt").read_text().strip() + "\n"
        )
        dst = create(name + "-target", TLS_IMAGE, "--read-only", "--tmpfs",
                     "/tmp:rw,nosuid,nodev,mode=1777", "--env-file", str(env))
        docker("exec", "-i", dst, "sh", "-ec", "cat > /tmp/rehearsal-ca.crt",
               data=(certs / "ca.crt").read_bytes())
        sid = local_sql(dst, k.DATABASE, "SELECT system_identifier FROM pg_control_system()")
        h.require(re.fullmatch(r"[0-9]{16,20}", sid) and sid != k.SYSTEM_ID, "Identidad local inválida")
        k.GUARD = k.GUARD.replace(k.SYSTEM_ID, sid)

        # Dedicated ephemeral OpenPGP recipient, independent of the backup's custody key.
        transport = work / "transport"
        transport.mkdir(mode=0o700)
        uid = "SCRUM-101 local rehearsal " + name
        run(str(args.gpg), "--no-options", "--homedir", str(transport), "--batch",
            "--pinentry-mode", "loopback", "--passphrase", "", "--quick-generate-key", uid, "rsa2048", "encr", "1d")
        keys = run(str(args.gpg), "--no-options", "--homedir", str(transport), "--with-colons", "--list-keys")
        fingerprint = next(line.split(b":")[9].decode() for line in keys.splitlines() if line.startswith(b"fpr:"))
        packet = work / "historical.gpg"
        k.export(SimpleNamespace(packet=packet, keyring=transport, recipient=fingerprint), source=src)
        raw = run(str(args.gpg), "--no-options", "--homedir", str(transport), "--batch",
                  "--decrypt", str(packet))
        target = lambda sql: target_connect(dst, sql)
        k.preflight(target)
        print("Preflight local: código 0, verify-full", flush=True)

        def fail_at_commit(sql):
            return target(sql.replace("\nRESET ROLE;\nCOMMIT;", "\nRESET ROLE;\nSELECT 1/0;\nCOMMIT;"))

        ddl = k.installation()
        try:
            k.apply_projection(raw, ddl, fail_at_commit)
        except CommandFailed as error:
            h.require(error.state == "22012", "Fallo inesperado antes de la inyección de reversión")
        else:
            raise ValueError("La prueba negativa no falló")
        k.preflight(target)
        print("Reversión tardía 22012: esquemas y roles reservados ausentes", flush=True)
        k.apply_projection(raw, ddl, target)
        for table, size in counts(dst, k.DATABASE, h.SCHEMAS).items():
            if size:
                print(f"{table}={size}")
        h.require(target("""
BEGIN READ ONLY;
SELECT count(*) FROM match_conexion.conexion;
SELECT count(*) FROM match_conexion.relacion_aceptada;
SELECT estado,count(*) FROM listado_applications.publication_image_operation GROUP BY estado ORDER BY estado;
SELECT 'invalid_constraints',count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
 WHERE n.nspname IN ('auth_users','listado_applications','match_conexion','convivencia_mensajeria','reportes') AND NOT convalidated;
SELECT 'invalid_indexes',count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
 JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('auth_users','listado_applications','match_conexion','convivencia_mensajeria','reportes') AND NOT indisvalid;
ROLLBACK;
""").splitlines() == ["0", "0", "Cleaned|1", "Complete|1", "Prepared|1", "invalid_constraints|0", "invalid_indexes|0"],
                  "Inventario, estados o catálogo posteriores inesperados")
        for table, column, _, floor, _ in h.TABLES:
            if floor is None or table == "match_conexion.conexion":
                continue
            sequence = target(f"SELECT pg_get_serial_sequence('{table}','{column}');").strip()
            h.require(re.fullmatch(r"[a-z_]+\.[a-z_]+", sequence), "Secuencia inesperada")
            h.require(target(f"SELECT last_value,is_called FROM {sequence};").strip() == f"{floor+1}|f",
                      "Secuencia no alineada")
            print(f"{sequence} próximo={floor+1} sin consumir")
        try:
            k.preflight(target)
        except CommandFailed as error:
            h.require(error.state == "P0001", "Colisión no diagnosticada")
        else:
            raise ValueError("Preflight aceptó un destino provisionado")
        print("Colisión rechazada, Match 0/0, Prepared 1, catálogo válido", flush=True)
        original = counts(src, "postgres", ("haycupo", "auth_users", "listado_applications"))
        h.require(original.pop("secuencias") == 6 and original == origin, "Cambió el inventario del origen")
        print("Inventario original intacto", flush=True)
        # Release handles before TemporaryDirectory removes only newly generated artifacts.
        gpgconf = shutil.which("gpgconf")
        if gpgconf:
            run(gpgconf, "--homedir", str(transport), "--kill", "gpg-agent")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        safe = str(error) if type(error) in (ValueError, CommandFailed) else type(error).__name__
        print("Detenido:", safe, file=sys.stderr)
        sys.exit(1)

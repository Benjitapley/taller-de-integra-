"""Install private-v1 and load the approved Match-excluded projection in Kubero TEST."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

import historical_load as historical


ROOT = historical.ROOT
HOST = "roomies-pg-tls-test-kuberoapp"
DATABASE = "roomies_scrum101_test"
SYSTEM_ID = "7713241664464461876"
ADMIN = "postgres"
APPROVED_SOURCE = "09726a4faf88f229cc4825c3248e845666d9153f1d80e22c0921df773a74806f"
GUARD = f"""
SET LOCAL search_path = pg_catalog;
DO $kubero$ BEGIN
    IF current_database() <> '{DATABASE}' OR session_user <> '{ADMIN}'
       OR current_user <> session_user
       OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname=session_user AND rolsuper AND rolcanlogin)
       OR current_setting('server_version_num') <> '170006'
       OR pg_is_in_recovery()
       OR inet_server_port() IS DISTINCT FROM 5432
       OR NOT EXISTS (SELECT FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
    THEN RAISE EXCEPTION 'Destino, administrador o TLS inesperados'; END IF;
    IF (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '{SYSTEM_ID}'
    THEN RAISE EXCEPTION 'Identificador de clúster inesperado'; END IF;
END $kubero$;
"""
AVAILABLE = """
DO $available$ BEGIN
    IF EXISTS (SELECT FROM pg_namespace WHERE nspname IN
        ('auth_users','listado_applications','match_conexion','convivencia_mensajeria','reportes','haycupo'))
       OR EXISTS (SELECT FROM pg_roles WHERE rolname IN
        ('scrum101_owner','sql_auth_users','sql_listado_applications','sql_match_conexion',
         'sql_convivencia_mensajeria','sql_reportes'))
       OR EXISTS (SELECT FROM pg_event_trigger)
       OR EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database()
                  AND backend_type='client backend' AND pid<>pg_backend_pid())
       OR EXISTS (SELECT FROM pg_prepared_xacts WHERE database=current_database())
    THEN RAISE EXCEPTION 'Colisión, actividad incompatible o trigger de eventos'; END IF;
END $available$;
"""
INVENTORY = """
SELECT 'existing database count', count(*) FROM pg_database WHERE NOT datistemplate;
SELECT 'existing schemas', nspname FROM pg_namespace
 WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' ORDER BY nspname;
SELECT 'public dependent objects', count(*) FROM pg_depend
 WHERE refclassid='pg_namespace'::regclass AND refobjid='public'::regnamespace;
SELECT 'public ACL grants to PUBLIC', count(*) FROM pg_namespace n,
 LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
 WHERE n.nspname='public' AND a.grantee=0;
SELECT 'database ACL grants to PUBLIC', count(*) FROM pg_database d,
 LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
 WHERE d.datname=current_database() AND a.grantee=0;
"""


def expand(path, stack=()):
    path = path.resolve()
    historical.require(path.is_relative_to(ROOT) and path not in stack, "Include inválido")
    relative = path.relative_to(ROOT).as_posix()
    if relative in ("checks/target.sql", "checks/convivencia-target.sql"):
        return GUARD
    if relative == "checks/pristine.sql":
        return AVAILABLE
    text = path.read_text(encoding="utf-8")
    if relative == "010-provision.sql":
        text = text.replace("roomies_scrum101_disposable", DATABASE)
    if relative == "020-auth-base.sql":
        # Retain the original SQL hash assertion over the reviewed file bytes.
        # The remote PostgreSQL pod does not have the client source tree mounted.
        original = "pg_read_binary_file('/scrum101/upstream/001_auth_users_schema.up.sql')"
        historical.require(text.count(original) == 1, "Huella de Auth 001 no adaptable")
        source = (ROOT / "upstream/001_auth_users_schema.up.sql").read_bytes()
        text = text.replace(original, f"decode('{source.hex()}','hex')")
    if path.parent == ROOT:
        lines = text.strip().splitlines()
        historical.require(
            lines[0] == r"\set ON_ERROR_STOP on"
            and lines[1] in ("BEGIN;", "BEGIN TRANSACTION READ ONLY;")
            and lines[-1] == ("COMMIT;" if lines[1] == "BEGIN;" else "ROLLBACK;"),
            "Envoltura inesperada de fase",
        )
        text = "\n".join(lines[2:-1])
    output = []
    for line in text.splitlines():
        match = re.fullmatch(r"\\ir ([\w./-]+\.sql)", line)
        if match:
            output.append(expand(path.parent / match[1], (*stack, path)))
        else:
            historical.require(not line.lstrip().startswith("\\"), "Metacomando inesperado")
            output.append(line)
    return "\n".join(output) + "\n"


def installation():
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    scripts = []
    for step in manifest["steps"]:
        for key in ("entrypoint", "verify"):
            if step.get(key):
                scripts.append(expand(ROOT / step[key]))
                scripts.append("RESET ROLE;\n")
    return "".join(scripts)


def approved_digest(ddl):
    return hashlib.sha256(
        ddl.encode() + Path(__file__).read_bytes() + Path(historical.__file__).read_bytes()
    ).hexdigest()


def psql(sql, ca, passfile):
    historical.require(ca.is_absolute() and ca.is_file() and passfile.is_absolute() and passfile.is_file(),
                       "CA o passfile no disponible")
    keep = {"PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP"}
    env = {key: value for key, value in os.environ.items() if key.upper() in keep}
    env.update(PGHOST=HOST, PGPORT="80", PGDATABASE=DATABASE, PGUSER=ADMIN,
               PGSSLMODE="verify-full", PGSSLROOTCERT=str(ca), PGGSSENCMODE="disable",
               PGPASSFILE=str(passfile), PGCONNECT_TIMEOUT="5", PGCLIENTENCODING="UTF8",
               PGAPPNAME="scrum101-kubero-historical")
    result = subprocess.run(
        ["psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=sqlstate", "-f", "-"],
        env=env, input=sql.encode("utf-8"), capture_output=True, timeout=180,
    )
    if result.returncode:
        states = re.findall(rb"ERROR:\s+([A-Z0-9]{5})", result.stderr)
        raise ValueError(f"psql={result.returncode}; SQLSTATE={states[-1].decode() if states else 'no disponible'}")
    return result.stdout.decode("utf-8")


def export(args, *, source=historical.SOURCE):
    historical.require(args.packet.is_absolute() and not args.packet.resolve().is_relative_to(ROOT.parents[3]),
                       "El paquete cifrado debe guardarse fuera del worktree")
    historical.require(not args.packet.exists(), "La ruta del paquete ya existe")
    historical.require(re.fullmatch(r"[0-9A-Fa-f]{40}", args.recipient), "Huella OpenPGP inválida")
    raw = historical.read_source(None, source=source)
    historical.load_sql(raw, None, "", "", copy_payload=True)
    with args.packet.open("xb") as output:
        result = subprocess.run(
            ["gpg", "--no-options", "--homedir", str(args.keyring), "--batch", "--no-tty",
             "--trust-model", "always", "--recipient", args.recipient, "--encrypt"],
            input=raw, stdout=output, stderr=subprocess.PIPE, timeout=60,
        )
    historical.require(result.returncode == 0, "Falló el cifrado; no utilizar el archivo")
    print("Paquete sin Match, SHA-256", hashlib.sha256(args.packet.read_bytes()).hexdigest())


def reconciliation(raw):
    # load_sql has already validated the identifiers, counts and column sets.
    projections = json.loads(raw)
    queries = []
    for table, key, _, _, _ in historical.TABLES:
        if table not in projections:
            continue
        names = ",".join(f'"{column}"' for column in projections[table][0])
        queries.append(f"""
SELECT '{table}', count(*), encode(sha256(convert_to(
    jsonb_agg(to_jsonb(x) ORDER BY {key})::text,'UTF8')),'hex')
FROM (SELECT {names} FROM {table}) x;
""")
    return "".join(queries)


def preflight(connect):
    return connect("BEGIN READ ONLY;\n" + GUARD + INVENTORY + AVAILABLE + "ROLLBACK;")


def public_audit(roles):
    historical.require(all(re.fullmatch(r"[A-Za-z0-9_-]{1,63}", role) for role in roles),
                       "Nombre de rol no admitido en el inventario")
    selected = ",".join(f"'{role}'" for role in roles) or "NULL"
    return f"""
BEGIN READ ONLY;
{GUARD}
WITH objects AS (
    SELECT 'database' AS object, datacl AS acl, datdba AS owner, 'd'::"char" AS kind
    FROM pg_database WHERE datname = current_database()
    UNION ALL
    SELECT 'schema public', nspacl, nspowner, 'n'::"char"
    FROM pg_namespace WHERE nspname = 'public'
), privileges(object, privilege) AS (
    VALUES ('database','CONNECT'),('database','TEMPORARY'),('database','CREATE'),
           ('schema public','USAGE'),('schema public','CREATE')
), effective AS (
    SELECT r.rolname, r.rolcanlogin, p.object, p.privilege,
           bool_or(a.grantee = 0) AS via_public,
           r.rolsuper OR coalesce(bool_or(CASE WHEN a.grantee <> 0
               THEN pg_has_role(r.oid,a.grantee,'USAGE') ELSE false END),false) AS via_named
    FROM pg_roles r CROSS JOIN privileges p JOIN objects o USING (object)
    LEFT JOIN LATERAL aclexplode(coalesce(o.acl,acldefault(o.kind,o.owner))) a
      ON a.privilege_type = p.privilege
    GROUP BY r.rolname,r.rolcanlogin,r.rolsuper,p.object,p.privilege
)
SELECT object,privilege,
       count(*) FILTER (WHERE rolcanlogin AND via_public AND NOT via_named)
FROM effective GROUP BY object,privilege ORDER BY object,privilege;

SELECT count(*) AS roles_requested, count(*) FILTER (WHERE oid IS NOT NULL) AS roles_found
FROM unnest(ARRAY[{selected}]::text[]) AS requested(name)
LEFT JOIN pg_roles ON rolname = requested.name WHERE requested.name IS NOT NULL;

WITH objects AS (
    SELECT 'database' AS object, datacl AS acl, datdba AS owner, 'd'::"char" AS kind
    FROM pg_database WHERE datname = current_database()
    UNION ALL
    SELECT 'schema public', nspacl, nspowner, 'n'::"char"
    FROM pg_namespace WHERE nspname = 'public'
)
SELECT r.rolname, o.object, a.privilege_type
FROM pg_roles r CROSS JOIN objects o
CROSS JOIN LATERAL aclexplode(coalesce(o.acl,acldefault(o.kind,o.owner))) a
WHERE r.rolname IN ({selected}) AND NOT r.rolsuper AND a.grantee=0
  AND NOT EXISTS (
    SELECT FROM aclexplode(coalesce(o.acl,acldefault(o.kind,o.owner))) named
    WHERE named.privilege_type=a.privilege_type
      AND CASE WHEN named.grantee<>0 THEN pg_has_role(r.oid,named.grantee,'USAGE') ELSE false END
  )
ORDER BY r.rolname,o.object,a.privilege_type;
ROLLBACK;
"""


def apply_projection(raw, ddl, connect):
    """Run the same transactional installation and independent checks for both transports."""
    load = historical.load_sql(raw, None, GUARD, expand(ROOT / "checks/listado-cut.sql"), copy_payload=True)
    sql = (
        "BEGIN;\nSET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='60s';\n"
        + GUARD + "SELECT pg_advisory_xact_lock(101,10);\n" + AVAILABLE
        + "SET LOCAL log_statement='none';\nSET LOCAL log_min_error_statement='panic';\n"
        + "SET LOCAL log_error_verbosity='terse';\nSET LOCAL log_min_messages='panic';\n"
        + ddl + load + "\nRESET ROLE;\nCOMMIT;\n"
    )
    output = connect(sql)
    historical.report_load(output.splitlines(), None)
    print("Verificación independiente de catálogo:")
    observed = connect(
        "BEGIN READ ONLY;\nSET LOCAL TimeZone='UTC';\n"
        + expand(ROOT / "062-reportes-verify.sql") + reconciliation(raw) + "ROLLBACK;"
    )
    pattern = re.compile(r"[a-z_]+\.[a-z_]+\|[0-9]+\|[0-9a-f]{64}")
    before = {line for line in output.splitlines() if pattern.fullmatch(line)}
    after = {line for line in observed.splitlines() if pattern.fullmatch(line)}
    historical.require(len(before) == 6 and before == after,
                       "COMMIT confirmado, pero la reconciliación posterior difiere; no reintentar")
    print("Verificador 062 y seis huellas posteriores: código 0")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("plan", "export", "preflight", "public-audit", "apply"))
    parser.add_argument("--ca", type=Path)
    parser.add_argument("--passfile", type=Path)
    parser.add_argument("--packet", type=Path)
    parser.add_argument("--keyring", type=Path)
    parser.add_argument("--recipient")
    parser.add_argument("--packet-sha256")
    parser.add_argument("--approved-plan")
    parser.add_argument("--approve-public-revoke", action="store_true")
    parser.add_argument("--role", action="append", default=[])
    args = parser.parse_args()
    ddl = installation()
    digest = approved_digest(ddl)
    if args.phase == "plan":
        print("Plan SHA-256", digest)
        return
    if args.phase == "export":
        historical.require(args.packet and args.keyring and args.recipient, "Falta paquete, llavero o destinatario")
        export(args, source=APPROVED_SOURCE)
        return
    historical.require(args.ca and args.passfile, "Falta CA o passfile")
    def connect(sql):
        return psql(sql, args.ca, args.passfile)

    if args.phase == "preflight":
        print(preflight(connect))
        return
    if args.phase == "public-audit":
        print(connect(public_audit(args.role)))
        return
    historical.require(args.approved_plan == digest and args.approve_public_revoke,
                       "Falta aprobación del plan o del impacto sobre PUBLIC")
    historical.require(args.packet and args.keyring and args.packet_sha256, "Falta paquete aprobado o llavero")
    encrypted = args.packet.read_bytes()
    historical.require(hashlib.sha256(encrypted).hexdigest() == args.packet_sha256,
                       "SHA-256 del paquete distinto de la referencia")
    decrypted = subprocess.run(
        ["gpg", "--no-options", "--homedir", str(args.keyring), "--no-tty", "--decrypt"],
        input=encrypted, capture_output=True, timeout=60,
    )
    historical.require(decrypted.returncode == 0, "GPG no autenticó el paquete")
    apply_projection(decrypted.stdout, ddl, connect)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never show connection vectors, payloads, or raw diagnostics.
        message = str(error) if type(error) is ValueError and not isinstance(error, (UnicodeError, json.JSONDecodeError)) else type(error).__name__
        print("Detenido:", message, file=sys.stderr)
        sys.exit(1)

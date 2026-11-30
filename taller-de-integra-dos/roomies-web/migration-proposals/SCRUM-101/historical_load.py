"""Load the accepted historical snapshot into a dedicated local private-v1 rehearsal."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import time
from uuid import uuid4
from zoneinfo import ZoneInfo


ROOT = Path(__file__).resolve().parent
SOURCE = "d61139b2a3440f179795e29c70f53c016b21756678b9839d0772cf18b4e420e1"
IMAGE = "postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929"
DATABASE = "roomies_scrum101_disposable"
LABEL = "roomies.scrum101.historical-rehearsal"
NAME = re.compile(r"scrum101-transform-[0-9a-f]{32}")
SCHEMAS = ("auth_users", "listado_applications", "match_conexion", "convivencia_mensajeria", "reportes")
TABLES = (
    ("auth_users.usuario", "id_usuario", 8, 14, False),
    ("auth_users.sesion_revocada", "session_id", 12, None, False),
    ("listado_applications.publicacion", "id_publicacion", 4, 36, True),
    ("listado_applications.imagen_publicacion", "id_imagen", 3, 14, True),
    ("listado_applications.postulacion", "id_postulacion", 4, 6, True),
    ("listado_applications.publication_image_operation", "id_usuario, operation_key", 3, None, False),
    ("match_conexion.conexion", "id_conexion", 3, 6, True),
)

EXTRACTION = """
WITH projections AS (
    SELECT 'auth_users.usuario' AS relation, jsonb_agg(to_jsonb(x) ORDER BY id_usuario) AS rows FROM (
        SELECT u.id_usuario,i.supabase_user_id,u.nombre,u.fecha_nacimiento,NULL::smallint AS edad,
               u.ocupacion,u.ciudad,u.breve_descripcion,u.sobre_mi,u.foto_perfil,u.presupuesto,u.zona_interes
        FROM haycupo.usuario u JOIN auth_users.identidad i USING(id_usuario)
    ) x
    UNION ALL SELECT 'auth_users.sesion_revocada',jsonb_agg(to_jsonb(x) ORDER BY session_id) FROM (
        SELECT session_id,subject,revocada_en FROM auth_users.sesion_revocada
    ) x
    UNION ALL SELECT 'listado_applications.publicacion',jsonb_agg(to_jsonb(x) ORDER BY id_publicacion) FROM (
        SELECT p.id_publicacion,p.id_usuario,p.tipo,p.titulo,p.descripcion,p.contenido,p.precio::bigint AS precio,
               p.ubicacion,p.estado,p.cupos_totales,p.categoria,p.tipo_vivienda,p.mascota,p.permitir_comentarios,
               m.fecha_publicacion,p.id_region,p.id_comuna,p.reglas,p.ocupacion_confirmada,p.version_ocupacion,
               p.version_imagenes,p.version_capacidad
        FROM haycupo.publicacion p JOIN listado_applications.publicacion_metadata m USING(id_publicacion)
    ) x
    UNION ALL SELECT 'listado_applications.imagen_publicacion',jsonb_agg(to_jsonb(x) ORDER BY id_imagen) FROM (
        SELECT id_imagen,id_publicacion,url,orden,id_usuario,bucket,object_path,mime,size_bytes
        FROM haycupo.imagen_publicacion
    ) x
    UNION ALL SELECT 'listado_applications.postulacion',jsonb_agg(to_jsonb(x) ORDER BY id_postulacion) FROM (
        SELECT id_postulacion,id_publicacion,id_usuario,estado,motivo,fecha_postulacion,actualizada_en,id_arriendo
        FROM listado_applications.postulacion
    ) x
    UNION ALL SELECT 'listado_applications.publication_image_operation',jsonb_agg(to_jsonb(x) ORDER BY id_usuario,operation_key) FROM (
        SELECT id_usuario,operation_key,fingerprint,id_publicacion,base_version,plan,estado,touched_at
        FROM listado_applications.publication_image_operation
    ) x
    {match_projection}
)
SELECT jsonb_object_agg(relation,rows) FROM projections;
"""
MATCH = """
    UNION ALL SELECT 'match_conexion.conexion',jsonb_agg(to_jsonb(x) ORDER BY id_conexion) FROM (
        SELECT id_conexion,"id_solicitante_FK","id_receptor_FK",estado::text AS estado,
               fecha_solicitud AT TIME ZONE '{zone}' AS fecha_solicitud FROM haycupo.conexion
    ) x
"""


def require(condition, message):
    if not condition:
        raise ValueError(message)


def run(command, data=None):
    process = subprocess.run(command, input=data, capture_output=True, timeout=120)
    if process.returncode:
        # PostgreSQL can include row values in DETAIL or CONTEXT. Keep only SQLSTATE.
        state = re.search(rb"ERROR:\s+([A-Z0-9]{5}):", process.stderr)
        raise ValueError(f"Proceso {command[0]}: código {process.returncode}"
                         + (f", SQLSTATE {state[1].decode()}" if state else ""))
    return process.stdout


def inspect(container):
    return json.loads(run(["docker", "container", "inspect", container]))[0]


def target(container):
    require(re.fullmatch(r"[0-9a-f]{64}", container) and container != SOURCE, "ID de destino inválido")
    obj = inspect(container)
    config = obj["HostConfig"]
    name = obj["Name"].lstrip("/")
    mounts = obj["Mounts"]
    bind = [m for m in mounts if m["Type"] == "bind"]
    source = str(ROOT).replace("\\", "/")
    docker_source = "/run/desktop/mnt/host/" + source[0].lower() + source[2:]
    require(
        obj["Id"] == container and obj["Config"]["Image"] == IMAGE and NAME.fullmatch(name)
        and obj["Config"]["Labels"].get(LABEL) == name and obj["State"]["Running"]
        and config["NetworkMode"] == "none" and not config["PortBindings"] and not obj["NetworkSettings"]["Ports"]
        and config["RestartPolicy"]["Name"] in ("", "no")
        and set(config["Tmpfs"]) == {"/var/lib/postgresql/data"}
        and len(bind) == 1 and bind[0]["Destination"] == "/scrum101" and not bind[0]["RW"]
        and bind[0]["Source"].replace("\\", "/").lower() in (source.lower(), docker_source.lower())
        and all(m["Type"] == "bind" or (m["Type"] == "tmpfs" and m["Destination"] == "/var/lib/postgresql/data")
                for m in mounts),
        "El contenedor no cumple el contrato del destino aislado",
    )
    return name


def psql(container, database, user, sql=None, file=None, system_id=None):
    cmd = ["docker", "exec", "-i", container, "psql", "-XqAt", "-w",
           "-h", "/var/run/postgresql", "-U", user, "-d", database,
           "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
    if system_id:
        cmd += ["-v", f"scrum101_system_id={system_id}"]
    if file:
        cmd += ["-f", "/scrum101/" + file]
    return run(cmd, sql.encode() if sql else None)


def create():
    name = "scrum101-transform-" + uuid4().hex
    require(name not in run(["docker", "ps", "-a", "--format", "{{.Names}}"]).decode().splitlines(),
            "El nombre propuesto ya existe")
    cid = run(["docker", "run", "--pull=never", "--detach", "--name", name, "--label", LABEL + "=" + name,
               "--network", "none", "--restart=no", "--log-driver", "none",
               "--tmpfs", "/var/lib/postgresql/data:rw,nosuid,nodev,size=384m",
               "--mount", f"type=bind,source={ROOT},target=/scrum101,readonly",
               "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "-e", "POSTGRES_USER=scrum101_admin",
               "-e", f"POSTGRES_DB={DATABASE}", IMAGE, "-c", "listen_addresses="]).decode().strip()
    print("Nuevo destino:", cid, flush=True)
    target(cid)
    deadline = time.monotonic() + 60
    probe = ["docker", "exec", cid, "sh", "-c",
             'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -h /var/run/postgresql -U scrum101_admin -d ' + DATABASE]
    while subprocess.run(probe, capture_output=True, timeout=5).returncode:
        require(time.monotonic() < deadline, "El servidor definitivo no quedó listo")
        time.sleep(1)
    system_id = psql(cid, DATABASE, "scrum101_admin", """
BEGIN READ ONLY;
SELECT system_identifier FROM pg_control_system()
WHERE current_setting('server_version_num')='170006' AND current_setting('listen_addresses')=''
AND inet_server_addr() IS NULL AND NOT pg_is_in_recovery()
AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname IN ('auth_users','listado_applications','match_conexion'));
ROLLBACK;
""").decode().strip()
    require(re.fullmatch(r"[0-9]{16,20}", system_id), "No se pudo establecer la identidad inicial del clúster nuevo")
    print("Identificador del destino nuevo, pendiente de aprobación:", system_id)


def guard(system_id):
    require(re.fullmatch(r"[0-9]{16,20}", system_id), "system_identifier inválido")
    return f"""
DO $target$ BEGIN
    IF current_database() <> '{DATABASE}' OR session_user <> 'scrum101_admin'
        OR inet_server_addr() IS NOT NULL OR pg_is_in_recovery() OR current_setting('server_version_num')<>'170006'
        OR current_setting('listen_addresses') <> ''
        OR (SELECT system_identifier::text FROM pg_control_system()) <> '{system_id}'
        OR EXISTS (SELECT FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid())
    THEN RAISE EXCEPTION 'Identidad o actividad de destino inesperada'; END IF;
END $target$;
"""


def provision(cid, system_id):
    target(cid)
    files = [ROOT / "manifest.json", *ROOT.glob("0*.sql"), *ROOT.glob("checks/*.sql"), *ROOT.glob("upstream/*.sql")]
    hashes = "".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.relative_to(ROOT).as_posix()}\n"
        for path in sorted(files)
    )
    run(["docker", "exec", "-i", "-w", "/scrum101", cid, "sha256sum", "-c", "-"], hashes.encode())
    psql(cid, DATABASE, "scrum101_admin", "BEGIN READ ONLY;\n" + guard(system_id) + "\n\\i /scrum101/checks/pristine.sql\nROLLBACK;")
    psql(cid, DATABASE, "scrum101_admin", guard(system_id) +
         f"COMMENT ON DATABASE {DATABASE} IS 'SCRUM-101 disposable private-v1';")
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    for step in manifest["steps"]:
        target(cid)
        psql(cid, DATABASE, "scrum101_admin", "BEGIN READ ONLY;\n" + guard(system_id) + "\nROLLBACK;")
        psql(cid, DATABASE, "scrum101_admin", file=step["entrypoint"], system_id=system_id)
        if step.get("verify"):
            psql(cid, DATABASE, "scrum101_admin", file=step["verify"], system_id=system_id)
        print(f"Fase {step['id']}: código 0", flush=True)


def read_source(zone, *, source=SOURCE):
    require(re.fullmatch(r"[0-9a-f]{64}", source), "ID del origen inválido")
    obj = inspect(source)
    require(obj["Id"] == source and obj["State"]["Running"] and obj["HostConfig"]["NetworkMode"] == "none"
            and not obj["HostConfig"]["PortBindings"], "Identidad del origen restaurado inesperada")
    sql = """
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TimeZone='UTC';
DO $source$ BEGIN
    IF current_database()<>'postgres' OR inet_server_addr() IS NOT NULL
       OR current_setting('transaction_read_only')<>'on' OR current_setting('server_version_num')<>'170006'
       OR (SELECT count(*) FROM haycupo.usuario)<>8 OR (SELECT count(*) FROM auth_users.identidad)<>8
       OR (SELECT count(*) FROM haycupo.publicacion)<>4 OR (SELECT count(*) FROM listado_applications.publicacion_metadata)<>4
       OR EXISTS (SELECT FROM haycupo.usuario WHERE edad IS NOT NULL)
       OR EXISTS (SELECT FROM haycupo.publicacion WHERE precio IS NULL OR precio::numeric<>trunc(precio::numeric)
                 OR precio NOT BETWEEN 0 AND 999999999999)
    THEN RAISE EXCEPTION 'Origen no coincide con el escenario aprobado'; END IF;
END $source$;
""" + EXTRACTION.format(match_projection=MATCH.format(zone=zone) if zone else "") + "\nROLLBACK;"
    return psql(source, "postgres", "postgres", sql).strip()


def align_sql(sequences):
    # Identity sequence RESTART is transactional, unlike setval.
    operations = []
    for table, key, floor in sequences:
        operations.append(f"""
DO $seq$ DECLARE seq regclass; current_value bigint; called boolean; next_id bigint; BEGIN
  seq := pg_get_serial_sequence('{table}','{key}')::regclass;
  IF seq IS NULL OR NOT EXISTS (SELECT FROM pg_sequence WHERE seqrelid=seq AND seqincrement=1 AND NOT seqcycle)
  THEN RAISE EXCEPTION 'Secuencia inesperada'; END IF;
  EXECUTE format('SELECT last_value,is_called FROM %s',seq) INTO current_value,called;
  SELECT greatest({floor}+1,max({key})+1,current_value+CASE WHEN called THEN 1 ELSE 0 END)
  INTO next_id FROM {table};
  IF next_id > current_value OR called THEN EXECUTE format('ALTER SEQUENCE %s RESTART WITH %s',seq,next_id); END IF;
END $seq$;""")
    return "\n".join(operations)


def load(cid, system_id, zone):
    target(cid)
    psql(cid, DATABASE, "scrum101_admin", "BEGIN READ ONLY;\n" + guard(system_id) + "\nROLLBACK;")
    psql(cid, DATABASE, "scrum101_admin", file="062-reportes-verify.sql", system_id=system_id)
    raw = read_source(zone)
    sql = load_sql(raw, zone, guard(system_id), "\\i /scrum101/checks/listado-cut.sql")
    target(cid)
    fingerprints = psql(cid, DATABASE, "scrum101_admin", "BEGIN;\n" + sql + "\nCOMMIT;").decode().splitlines()
    report_load(fingerprints, zone)


def load_sql(raw, zone, target_guard, cut_check, *, copy_payload=False):
    payload = json.loads(raw)
    included = [item for item in TABLES if zone or item[0] != "match_conexion.conexion"]
    require(set(payload) == {item[0] for item in included}, "Proyección incompleta")
    operations = []
    for table, key, count, floor, override in included:
        rows = payload[table]
        require(len(rows) == count and all(row.keys() == rows[0].keys() for row in rows), "Conteo o filas inconsistentes")
        columns = list(rows[0])
        require(all(re.fullmatch(r"[a-zA-Z_][a-zA-Z_0-9]*", col) for col in columns), "Identificador inesperado")
        names = ",".join(f'"{col}"' for col in columns)
        # Use the original PostgreSQL JSON so numeric values are never re-encoded by Python.
        array = f"current_setting('scrum101.historical_payload')::jsonb -> '{table}'"
        projection = f"SELECT {names} FROM {table}"
        operations.append(f"""
INSERT INTO {table} ({names}) {"OVERRIDING SYSTEM VALUE" if override else ""}
SELECT {names} FROM jsonb_populate_recordset(NULL::{table},{array});
DO $match$ BEGIN
    IF (SELECT jsonb_agg(to_jsonb(x) ORDER BY {key}) FROM ({projection}) x) IS DISTINCT FROM {array}
    THEN RAISE EXCEPTION 'Proyección no coincide'; END IF;
END $match$;
SELECT '{table}', {count}, encode(sha256(convert_to(({array})::text,'UTF8')),'hex');
""")
    expected = 400 if zone else 396
    if copy_payload:
        # COPY data is not part of the SQL statement or its text in pg_stat_activity.
        payload_sql = (
            "CREATE TEMP TABLE historical_input (encoded text) ON COMMIT DROP;\n"
            "\\copy historical_input FROM STDIN\n" + raw.hex() + "\n\\.\n"
            "DO $payload$ BEGIN PERFORM set_config('scrum101.historical_payload',"
            "convert_from(decode((SELECT encoded FROM pg_temp.historical_input),'hex'),'UTF8'),true); END $payload$;\n"
        )
    else:
        payload_sql = (f"DO $payload$ BEGIN PERFORM set_config('scrum101.historical_payload',"
                       f"convert_from(decode('{raw.hex()}','hex'),'UTF8'),true); END $payload$;\n")
    return "SET LOCAL TimeZone='UTC';\n" + target_guard + """
SET LOCAL lock_timeout='5s';
SELECT pg_advisory_xact_lock(101,20);
""" + cut_check + """
DO $empty$ DECLARE t record; occupied boolean; BEGIN
 FOR t IN SELECT schemaname,tablename FROM pg_tables
  WHERE schemaname IN ('auth_users','listado_applications','match_conexion','convivencia_mensajeria','reportes')
  AND (schemaname,tablename) NOT IN (('listado_applications','region'),('listado_applications','comuna'))
 LOOP
  EXECUTE format('SELECT EXISTS (SELECT FROM %I.%I)',t.schemaname,t.tablename) INTO occupied;
  IF occupied THEN RAISE EXCEPTION 'Destino con datos previos'; END IF;
 END LOOP;
END $empty$;
""" + payload_sql + """
SET LOCAL ROLE scrum101_owner;
""" + "\n".join(operations) + f"""
DO $final$ DECLARE t record; total bigint:=0; n bigint; BEGIN
 IF (SELECT count(*) FROM match_conexion.relacion_aceptada)<>{1 if zone else 0}
 THEN RAISE EXCEPTION 'Historial Match inesperado'; END IF;
 IF EXISTS (SELECT FROM listado_applications.publicacion p
            WHERE NOT EXISTS (SELECT FROM auth_users.usuario u WHERE u.id_usuario=p.id_usuario))
 OR EXISTS (SELECT FROM listado_applications.postulacion p
            WHERE NOT EXISTS (SELECT FROM auth_users.usuario u WHERE u.id_usuario=p.id_usuario))
 OR EXISTS (SELECT FROM listado_applications.imagen_publicacion i JOIN listado_applications.publicacion p USING(id_publicacion)
            WHERE i.id_usuario IS DISTINCT FROM p.id_usuario)
 OR EXISTS (SELECT FROM match_conexion.conexion c
            WHERE NOT EXISTS (SELECT FROM auth_users.usuario u WHERE u.id_usuario=c."id_solicitante_FK")
               OR NOT EXISTS (SELECT FROM auth_users.usuario u WHERE u.id_usuario=c."id_receptor_FK"))
 THEN RAISE EXCEPTION 'Referencias entre dominios inesperadas'; END IF;
 FOR t IN SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ({",".join(repr(s) for s in SCHEMAS)})
 LOOP
  EXECUTE format('SELECT count(*) FROM %I.%I',t.schemaname,t.tablename) INTO n;
  total:=total+n;
 END LOOP;
 IF total<>{expected} THEN RAISE EXCEPTION 'Total transformado inesperado'; END IF;
END $final$;
""" + align_sql((t, k, floor) for t, k, _, floor, _ in included if floor is not None)


def report_load(fingerprints, zone):
    expected = 400 if zone else 396
    print(f"Carga confirmada: {expected} filas esperadas, incluidas las 362 del CUT.")
    for line in fingerprints:
        if re.fullmatch(r"[a-z_]+\.[a-z_]+\|[0-9]+\|[0-9a-f]{64}", line):
            table, count, fingerprint = line.split("|")
            print(f"{table}: {count} filas, SHA-256 de la proyección {fingerprint}")
    if not zone:
        print("Ensayo parcial: Match excluido por zona histórica pendiente.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("create", "provision", "load"))
    parser.add_argument("--target")
    parser.add_argument("--system-id")
    parser.add_argument("--match-zone")
    parser.add_argument("--without-match", action="store_true")
    args = parser.parse_args()
    if args.phase == "create":
        create()
        return
    require(args.target and args.system_id, "Se requieren ID Docker completo e identificador de clúster aprobado")
    if args.phase == "provision":
        provision(args.target, args.system_id)
        return
    require(bool(args.match_zone) != args.without_match,
            "Confirma --match-zone o solicita explícitamente un ensayo parcial con --without-match")
    if args.match_zone:
        require(re.fullmatch(r"[A-Za-z0-9_+/-]+", args.match_zone), "Zona de Match inválida")
        if args.match_zone != "UTC":
            ZoneInfo(args.match_zone)
    load(args.target, args.system_id, args.match_zone)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        # Application errors above consist of fixed messages or process codes.
        print(str(error) if type(error) is ValueError else type(error).__name__, file=sys.stderr)
        sys.exit(1)

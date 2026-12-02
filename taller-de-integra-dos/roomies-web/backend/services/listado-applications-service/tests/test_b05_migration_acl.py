"""B05 sobre filas históricas, con ACL versionadas y conexiones de negocio reales."""
import os
from pathlib import Path
from unittest.mock import Mock
from uuid import UUID

import psycopg
from psycopg import errors, sql
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
import pytest

from app.application.notifications import dispatch
from app.infrastructure.repository import PostgresPublications
from backend.service_runtime.contracts import RuleViolation
from backend.service_runtime.delivery import DeliveryFailure


SERVICE = Path(__file__).resolve().parents[1]
WEB = SERVICE.parents[2]
LISTING = "sql_listado_applications"
CONVIVENCIA = "sql_convivencia_mensajeria"
MATCH = "sql_match_conexion"
OPERATION = UUID(int=103)


@pytest.fixture(scope="module")
def acl_database(database):
    settings = conninfo_to_dict(os.environ["PUBLICATIONS_TEST_ADMIN_DSN"])
    assert settings["host"] == "127.0.0.1" and settings["dbname"] == "roomies_sprint2_disposable"
    name = "roomies_b05_acl"
    with psycopg.connect(**settings, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        admin.execute("CREATE ROLE sql_convivencia_mensajeria LOGIN NOINHERIT")
    return {**settings, "dbname": name}


def connect(settings, role=None):
    credentials = settings if role is None else {**settings, "user": role}
    return psycopg.connect(**credentials, autocommit=True, row_factory=dict_row)


def apply(connection, path):
    connection.execute(path.read_text(encoding="utf-8"))


def relation_filenode(connection, table):
    return connection.execute("SELECT pg_relation_filenode(%s) AS filenode", (table,)).fetchone()["filenode"]


def assert_business_role(connection, role):
    assert connection.execute("""
        SELECT current_user AS role, rolsuper, rolbypassrls
        FROM pg_roles WHERE rolname = current_user
        """).fetchone() == {"role": role, "rolsuper": False, "rolbypassrls": False}


def test_listado_005_preserva_historial_y_reentrega_con_acl_034(acl_database, monkeypatch):
    table = "listado_applications.outbox"
    bootstrap = (WEB / "backend/local_stack/bootstrap.sql").read_text(encoding="utf-8")
    definition = bootstrap.split(f"CREATE TABLE {table} (", 1)[1].split(");", 1)[0]
    historical_acl = (WEB / "migration-proposals/SCRUM-101/034-listado-admissions-acl.sql").read_text(encoding="utf-8")
    start = f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;"
    acl = start + historical_acl.split(start, 1)[1].split("ALTER TABLE listado_applications.region", 1)[0]
    event = {"event_key": "postulacion:7:Aceptada", "id_usuario": 4, "referencia_id": 7, "estado": "Aceptada"}
    with connect(acl_database) as admin:
        admin.execute("CREATE SCHEMA listado_applications")
        admin.execute("GRANT USAGE ON SCHEMA listado_applications TO sql_listado_applications, sql_match_conexion")
        admin.execute(f"CREATE TABLE {table} ({definition});")
        admin.execute(acl)
        admin.execute("""
            INSERT INTO listado_applications.outbox(event_key,id_usuario,referencia_id,estado,enviado)
            VALUES ('postulacion:7:Aceptada',4,7,'Aceptada',false),
                   ('postulacion:8:Aceptada',5,8,'Aceptada',true)
            """)
        historical = admin.execute(f"SELECT * FROM {table} ORDER BY event_key").fetchall()
        filenode = relation_filenode(admin, table)
        apply(admin, SERVICE / "migrations/005_ocupacion_evento.sql")
        assert relation_filenode(admin, table) == filenode
        assert admin.execute(f"""
            SELECT event_key,id_usuario,referencia_id,estado,enviado FROM {table} ORDER BY event_key
            """).fetchall() == historical

    repo = PostgresPublications()
    monkeypatch.setattr(repo, "connect", lambda: connect(acl_database, LISTING))
    with connect(acl_database, LISTING) as runtime:
        assert_business_role(runtime, LISTING)
        assert runtime.execute(f"SELECT row_security_active('{table}') AS active").fetchone()["active"]
        assert runtime.execute(f"""
            SELECT NOT has_table_privilege('{table}', 'SELECT')
               AND NOT has_table_privilege('{table}', 'UPDATE') AS restricted
            """).fetchone()["restricted"]

        assert repo.pending_events() == [event]
        destination = Mock()
        for reason, delay in [("transport", 15), ("configuration", 300)]:
            destination.send.side_effect = DeliveryFailure(reason)
            assert dispatch(repo, destination) == 0
            row = runtime.execute(f"""
                SELECT enviado, proximo_intento > clock_timestamp() AS deferred,
                       extract(epoch FROM proximo_intento - statement_timestamp()) BETWEEN %s AND %s AS bounded
                FROM {table} WHERE event_key=%s
                """, (delay - 5, delay, event["event_key"])).fetchone()
            assert row == {"enviado": False, "deferred": True, "bounded": True}
            assert repo.pending_events() == []
            runtime.execute(f"UPDATE {table} SET proximo_intento=CURRENT_TIMESTAMP WHERE event_key=%s",
                            (event["event_key"],))

        destination.send.side_effect = None
        assert dispatch(repo, destination) == 1
        repo.event({"id_usuario": 4, "id_postulacion": 7, "estado": "Aceptada"})
        assert dispatch(repo, destination) == 0
        assert destination.send.call_count == 3
        assert all(call.args == (event,) for call in destination.send.call_args_list)
        assert runtime.execute(f"SELECT event_key,enviado FROM {table} ORDER BY event_key").fetchall() == [
            {"event_key": event["event_key"], "enviado": True},
            {"event_key": "postulacion:8:Aceptada", "enviado": True},
        ]
        repo.event({"id_usuario": 4, "id_postulacion": 7, "estado": "Cancelada"})
        assert [row["event_key"] for row in repo.pending_events()] == ["postulacion:7:Cancelada"]

        payload = {"ocupacion": 0, "finalizado": True}
        assert repo.record_occupancy_event(7, 1, OPERATION, payload)
        assert not repo.record_occupancy_event(7, 1, OPERATION, payload)
        with pytest.raises(RuleViolation) as conflict:
            repo.record_occupancy_event(7, 1, OPERATION, {"ocupacion": 1, "finalizado": True})
        assert conflict.value.status == 409
        assert runtime.execute("SELECT id_operacion,contenido FROM listado_applications.ocupacion_evento").fetchall() == [
            {"id_operacion": OPERATION, "contenido": payload},
        ]

    with connect(acl_database, MATCH) as other:
        assert_business_role(other, MATCH)
        for query in (f"SELECT proximo_intento FROM {table}", f"UPDATE {table} SET proximo_intento=CURRENT_TIMESTAMP",
                      "SELECT * FROM listado_applications.ocupacion_evento"):
            with pytest.raises(errors.InsufficientPrivilege):
                other.execute(query)


def test_convivencia_008_preserva_proyeccion_y_grants_de_007(acl_database):
    migrations = WEB / "backend/services/convivencia-mensajeria-service/migrations"
    table = "convivencia_mensajeria.expulsion_outbox"
    with connect(acl_database) as admin:
        apply(admin, migrations / "001_convivencia_schema.up.sql")
        apply(admin, migrations / "007_expulsiones.up.sql")
        admin.execute("""
            INSERT INTO convivencia_mensajeria.arriendo(id_publicacion,cupos_totales,version_capacidad)
            VALUES (7,2,1)
            """)
        for key, user, sent in ((OPERATION, 4, False), (UUID(int=104), 5, True)):
            admin.execute("""
                INSERT INTO convivencia_mensajeria.expulsion
                    (id_expulsion,id_arriendo,id_usuario,id_actor,motivo,respuesta)
                VALUES (%s,1,%s,1,'Prueba Temuco','{}')
                """, (key, user))
            admin.execute(f"""
                INSERT INTO {table} (id_expulsion,id_publicacion,proyeccion,enviado)
                VALUES (%s,7,'{{"ocupacion":0,"version_ocupacion":2,"id_arriendo":1}}',%s)
                """, (key, sent))
        historical = admin.execute(f"SELECT * FROM {table} ORDER BY id_expulsion").fetchall()
        filenode = relation_filenode(admin, table)
        apply(admin, migrations / "008_b05_reentrega.up.sql")
        assert relation_filenode(admin, table) == filenode

    with connect(acl_database, CONVIVENCIA) as runtime:
        assert_business_role(runtime, CONVIVENCIA)
        assert runtime.execute(f"""
            SELECT id_expulsion,id_publicacion,proyeccion,enviado FROM {table} ORDER BY id_expulsion
            """).fetchall() == historical
        assert runtime.execute(f"""
            SELECT id_expulsion FROM {table}
            WHERE NOT enviado AND proximo_intento <= clock_timestamp()
            """).fetchall() == [{"id_expulsion": OPERATION}]
        runtime.execute(f"""
            UPDATE {table} SET proximo_intento=clock_timestamp() + interval '15 seconds'
            WHERE id_expulsion=%s AND NOT enviado
            """, (OPERATION,))
        assert runtime.execute(f"""
            SELECT count(*) AS due FROM {table} WHERE NOT enviado AND proximo_intento <= clock_timestamp()
            """).fetchone()["due"] == 0

    with connect(acl_database, LISTING) as other:
        assert_business_role(other, LISTING)
        with pytest.raises(errors.InsufficientPrivilege):
            other.execute(f"SELECT proximo_intento FROM {table}")

def test_motivo_con_acl_privada_preserva_historial_y_limita_privilegios(acl_database):
    table = "listado_applications.postulacion"
    path = WEB / "migration-proposals/SCRUM-101/034-listado-admissions-acl.sql"
    source = path.read_text(encoding="utf-8")
    start = f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;"
    acl = start + source.split(start, 1)[1].split("ALTER TABLE listado_applications.outbox", 1)[0]
    with connect(acl_database) as admin:
        admin.execute("CREATE SCHEMA IF NOT EXISTS listado_applications")
        admin.execute(f"GRANT USAGE ON SCHEMA listado_applications TO {LISTING}, {MATCH}")
        admin.execute(f"""
            CREATE TABLE {table} (
                id_postulacion bigint GENERATED ALWAYS AS IDENTITY,
                id_publicacion bigint, id_usuario bigint, estado text, motivo text,
                fecha_postulacion timestamptz, actualizada_en timestamptz, id_arriendo bigint
            )
        """)
        admin.execute(acl)
        admin.execute(f"INSERT INTO {table} (id_publicacion,id_usuario) VALUES (1,2)")
        for name in ("005_postulation_applicant_motive.sql", "006_postulation_applicant_motive_acl.sql"):
            apply(admin, SERVICE / "migrations" / name)
    with connect(acl_database, LISTING) as runtime:
        assert runtime.execute(f"SELECT row_security_active('{table}') AS active").fetchone()["active"]
        assert runtime.execute(f"SELECT motivo_postulante FROM {table}").fetchone()["motivo_postulante"] == ""
        row = runtime.execute(f"""
            INSERT INTO {table} (id_publicacion,id_usuario,motivo_postulante)
            VALUES (1,3,'Busco un arriendo en Temuco.') RETURNING *
        """).fetchone()
        assert row["motivo_postulante"] == "Busco un arriendo en Temuco."
        with pytest.raises(errors.InsufficientPrivilege):
            runtime.execute(f"UPDATE {table} SET motivo_postulante = 'Otro'")
        with pytest.raises(errors.InsufficientPrivilege):
            runtime.execute(f"DELETE FROM {table}")
    with connect(acl_database, MATCH) as runtime:
        with pytest.raises(errors.InsufficientPrivilege):
            runtime.execute(f"SELECT motivo_postulante FROM {table}")

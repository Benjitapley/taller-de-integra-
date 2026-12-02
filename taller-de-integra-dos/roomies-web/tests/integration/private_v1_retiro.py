"""Regresión de retiro para el runner E05 con una base desechable propia."""
from uuid import uuid4

import psycopg


def _sqlstate(database, statement, arguments, role, expected):
    try:
        with database.transaction():
            database.execute(f"SET LOCAL ROLE {role}")
            cursor = database.execute(statement, arguments)
            assert cursor.rowcount == 0, "Una pertenencia inactiva no debe reabrirse."
    except psycopg.Error as error:
        assert error.sqlstate == expected, (error.sqlstate, expected)
    else:
        assert expected is None, ("Faltó rechazo SQL", expected)


def _snapshot(database, id_arriendo):
    return database.execute("""
        SELECT
            (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id_pertenencia)
             FROM convivencia_mensajeria.pertenencia p WHERE id_arriendo = %s),
            (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id_retiro)
             FROM convivencia_mensajeria.retiro r WHERE id_arriendo = %s),
            (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id_retiro, o.accion)
             FROM convivencia_mensajeria.retiro_outbox o
             JOIN convivencia_mensajeria.retiro r USING (id_retiro)
             WHERE r.id_arriendo = %s),
            (SELECT ROW(relowner, relacl, relrowsecurity, relforcerowsecurity)::text
             FROM pg_class WHERE oid = 'convivencia_mensajeria.pertenencia'::regclass)
    """, (id_arriendo, id_arriendo, id_arriendo)).fetchone()


def prepare_historical_departures(database, root):
    """Instala el fragmento 053 de pertenencia antes de probar retiro por HTTP."""
    assert database.info.dbname == "roomies_sprint2_disposable"
    assert database.execute("SELECT inet_server_addr() = inet '127.0.0.1'").fetchone()[0]
    base = root / "backend/services/convivencia-mensajeria-service/migrations/private-v1"
    up = (base / "009_retiro_rls.up.sql").read_text(encoding="utf-8")
    down = (base / "009_retiro_rls.down.sql").read_text(encoding="utf-8")
    history = (root / "migration-proposals/SCRUM-101/053-convivencia-acl-rls.sql").read_text(encoding="utf-8")
    start = "ALTER TABLE convivencia_mensajeria.pertenencia ENABLE ROW LEVEL SECURITY;"
    end = "ALTER TABLE convivencia_mensajeria.outbox ENABLE ROW LEVEL SECURITY;"
    database.execute(start + history.split(start, 1)[1].split(end, 1)[0])

    role = "sql_convivencia_mensajeria"
    with database.transaction():
        database.execute(f"SET LOCAL ROLE {role}")
        rental = database.execute("""
            INSERT INTO convivencia_mensajeria.arriendo(id_publicacion,cupos_totales,version_capacidad)
            VALUES(9100001,2,1) RETURNING id_arriendo
        """).fetchone()[0]
        members = []
        for number in (9100002, 9100003):
            operation = uuid4()
            database.execute("""
                INSERT INTO convivencia_mensajeria.incorporacion(id_operacion,payload) VALUES(%s,'{}')
            """, (operation,))
            database.execute("""
                UPDATE convivencia_mensajeria.incorporacion SET estado='Terminada',http_status=201,respuesta='{}'
                WHERE id_operacion=%s
            """, (operation,))
            member = database.execute("""
                INSERT INTO convivencia_mensajeria.pertenencia(id_arriendo,id_usuario,id_postulacion,id_operacion)
                VALUES(%s,%s,%s,%s) RETURNING id_pertenencia
            """, (rental, number, number, operation)).fetchone()[0]
            members.append(member)
        for lock in ("FOR SHARE", "FOR UPDATE"):
            assert database.execute(f"""
                SELECT true FROM convivencia_mensajeria.pertenencia
                WHERE id_pertenencia=%s {lock}
            """, (members[0],)).fetchone() == (True,)
        database.execute("""
            INSERT INTO convivencia_mensajeria.tarea(id_arriendo,titulo,id_creador,id_asignado)
            VALUES(%s,'Tarea sintetica',9100003,9100002)
        """, (rental,))

    retire = "UPDATE convivencia_mensajeria.pertenencia SET estado='Inactiva' WHERE id_pertenencia=%s"
    _sqlstate(database, retire, (members[0],), role, "42501")
    initial_acl = _snapshot(database, rental)[3]
    database.execute(up)
    with database.transaction():
        database.execute(f"SET LOCAL ROLE {role}")
        assert database.execute(retire + " RETURNING terminada_en >= creada_en", (members[0],)).fetchone() == (True,)
        assert database.execute("""
            SELECT id_asignado IS NULL FROM convivencia_mensajeria.tarea WHERE id_arriendo=%s
        """, (rental,)).fetchone() == (True,)
        retirement = uuid4()
        database.execute("""
            INSERT INTO convivencia_mensajeria.retiro(id_retiro,id_arriendo,id_usuario,id_actor,motivo,respuesta)
            VALUES(%s,%s,9100002,9100004,'Fixture','{}')
        """, (retirement, rental))
        database.execute("""
            INSERT INTO convivencia_mensajeria.retiro_outbox(id_retiro,accion,payload,enviado)
            VALUES(%s,'Ocupacion','{}',true)
        """, (retirement,))

    _sqlstate(database, retire.replace("'Inactiva'", "'Activa'"), (members[0],), role, None)
    _sqlstate(database, retire.replace("estado='Inactiva'", "id_usuario=9100004"), (members[1],), role, "42501")
    _sqlstate(database, retire, (members[1],), "sql_listado_applications", "42501")
    snapshot = _snapshot(database, rental)
    assert snapshot[3] == initial_acl
    database.execute(down)
    _sqlstate(database, retire, (members[1],), role, "42501")
    assert _snapshot(database, rental) == snapshot
    database.execute(up)
    assert _snapshot(database, rental) == snapshot
    print("PASS RLS 053: 42501 previo, 009, disparadores, ACL, controles negativos, rollback durable y reaplicación", flush=True)

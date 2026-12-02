-- Lecturas del canal del sistema. No modifica notificaciones ni reportes existentes.
CREATE TABLE auth_users.administracion_lectura (
 id_usuario BIGINT NOT NULL CHECK(id_usuario>0),
 id_notificacion BIGINT NOT NULL CHECK(id_notificacion>0),
 leida_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(id_usuario,id_notificacion)
);
ALTER TABLE auth_users.administracion_lectura ENABLE ROW LEVEL SECURITY;
CREATE POLICY administracion_lectura_runtime ON auth_users.administracion_lectura TO sql_auth_users USING (true) WITH CHECK (true);
REVOKE ALL ON auth_users.administracion_lectura FROM PUBLIC;
GRANT SELECT,INSERT ON auth_users.administracion_lectura TO sql_auth_users;
DO $$ BEGIN
 IF to_regclass('auth_users.notificacion') IS NOT NULL THEN
  CREATE INDEX IF NOT EXISTS notificacion_administracion_usuario
   ON auth_users.notificacion(id_usuario,id DESC)
   WHERE tipo='reporte_actualizado' AND estado IN ('Resuelto','Descartado');
 END IF;
END $$;

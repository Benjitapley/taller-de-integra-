-- Reversión del canal: conserva las notificaciones y los reportes originales.
-- Solo se pierde la marca de lectura; los avisos volverán a figurar como nuevos.
DROP INDEX IF EXISTS auth_users.notificacion_administracion_usuario;
DROP TABLE auth_users.administracion_lectura;

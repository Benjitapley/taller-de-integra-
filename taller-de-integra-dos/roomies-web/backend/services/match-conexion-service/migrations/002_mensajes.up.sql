BEGIN;
CREATE TABLE match_conexion.mensaje (
 id_mensaje BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 id_conexion BIGINT NOT NULL,
 id_emisor BIGINT NOT NULL CHECK(id_emisor > 0),
 nombre_emisor VARCHAR(200) NOT NULL,
 contenido VARCHAR(2000) NOT NULL CHECK(length(trim(contenido)) > 0),
 id_cliente UUID NOT NULL,
 fecha TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id_conexion,id_emisor,id_cliente)
);
CREATE INDEX ON match_conexion.mensaje(id_conexion,id_mensaje);
REVOKE ALL ON match_conexion.mensaje FROM PUBLIC;
GRANT SELECT,INSERT ON match_conexion.mensaje TO sql_match_conexion;
GRANT USAGE ON SEQUENCE match_conexion.mensaje_id_mensaje_seq TO sql_match_conexion;
COMMIT;

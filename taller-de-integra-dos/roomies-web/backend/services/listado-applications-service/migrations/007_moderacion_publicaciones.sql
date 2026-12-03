BEGIN;
CREATE TABLE listado_applications.publicacion_moderacion (
 id_publicacion BIGINT PRIMARY KEY CHECK(id_publicacion>0),
 oculta BOOLEAN NOT NULL,
 actualizada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE listado_applications.moderacion_historial (
 id_actuacion BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 id_operacion UUID NOT NULL UNIQUE,
 id_publicacion BIGINT NOT NULL CHECK(id_publicacion>0),
 id_administrador BIGINT NOT NULL CHECK(id_administrador>0),
 id_reporte BIGINT CHECK(id_reporte>0),
 oculta_anterior BOOLEAN NOT NULL,
 oculta_nueva BOOLEAN NOT NULL,
 motivo TEXT NOT NULL CHECK(char_length(btrim(motivo)) BETWEEN 1 AND 1000),
 fecha TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON listado_applications.moderacion_historial(id_publicacion,id_actuacion DESC);
REVOKE ALL ON listado_applications.publicacion_moderacion,listado_applications.moderacion_historial FROM PUBLIC;
GRANT SELECT,INSERT (id_publicacion,oculta),UPDATE (oculta,actualizada_en) ON listado_applications.publicacion_moderacion TO sql_listado_applications;
GRANT SELECT,INSERT (id_operacion,id_publicacion,id_administrador,id_reporte,oculta_anterior,oculta_nueva,motivo)
 ON listado_applications.moderacion_historial TO sql_listado_applications;
COMMIT;

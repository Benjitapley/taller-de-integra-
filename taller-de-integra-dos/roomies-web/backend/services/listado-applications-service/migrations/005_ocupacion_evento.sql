BEGIN;
CREATE TABLE listado_applications.ocupacion_evento (
    id_operacion uuid PRIMARY KEY,
    id_publicacion bigint NOT NULL,
    version_ocupacion bigint NOT NULL,
    contenido jsonb NOT NULL,
    UNIQUE (id_publicacion, version_ocupacion)
);
REVOKE ALL ON listado_applications.ocupacion_evento FROM PUBLIC;
GRANT SELECT, INSERT ON listado_applications.ocupacion_evento TO sql_listado_applications;
ALTER TABLE listado_applications.outbox
    ADD COLUMN proximo_intento timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP;
GRANT SELECT (proximo_intento), UPDATE (proximo_intento)
ON TABLE listado_applications.outbox
TO sql_listado_applications;
COMMIT;

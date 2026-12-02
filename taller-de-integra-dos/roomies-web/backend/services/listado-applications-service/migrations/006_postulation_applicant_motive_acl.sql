BEGIN;
GRANT SELECT (motivo_postulante), INSERT (motivo_postulante)
    ON listado_applications.postulacion TO sql_listado_applications;
COMMIT;

-- Revierte solo la habilitación de nuevos retiros. Conserva los datos durables.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog;
LOCK TABLE convivencia_mensajeria.pertenencia IN ACCESS EXCLUSIVE MODE;

DO $check$
BEGIN
    IF (SELECT count(*) FROM pg_policy
        WHERE polrelid = 'convivencia_mensajeria.pertenencia'::regclass) <> 3
       OR NOT EXISTS (
        SELECT FROM pg_policies WHERE schemaname = 'convivencia_mensajeria'
          AND tablename = 'pertenencia' AND policyname = 'runtime_update'
          AND roles = ARRAY['sql_convivencia_mensajeria']::name[]
          AND permissive = 'PERMISSIVE' AND cmd = 'UPDATE'
          AND qual = '(estado = ''Activa''::text)'
          AND with_check = '((estado = ''Inactiva''::text) AND (terminada_en IS NOT NULL))'
    ) THEN
        RAISE EXCEPTION 'El rollback 009 requiere la política instalada por 009 y el inventario esperado';
    END IF;
END
$check$;

ALTER POLICY runtime_update ON convivencia_mensajeria.pertenencia
    USING (estado = 'Activa') WITH CHECK (false);
COMMIT;

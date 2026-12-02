-- Delta exclusivo de private-v1 histórico (053 + retiro/tareas).
-- La cadena desechable de servicio no instala 053 ni debe ejecutar este archivo.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog;
LOCK TABLE convivencia_mensajeria.pertenencia IN ACCESS EXCLUSIVE MODE;

DO $check$
DECLARE
    target regclass := 'convivencia_mensajeria.pertenencia'::regclass;
    runtime name := 'sql_convivencia_mensajeria';
    update_columns text[];
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_class c JOIN pg_roles r ON r.rolname = runtime
        WHERE c.oid = target AND c.relrowsecurity AND c.relowner <> r.oid
          AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolinherit)
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
    ) THEN
        RAISE EXCEPTION '009 requiere RLS y un runtime dedicado sin privilegios heredados';
    END IF;

    IF (SELECT count(*) FROM pg_policy WHERE polrelid = target) <> 3 OR
       (SELECT count(*) FROM pg_policies p
        WHERE p.schemaname = 'convivencia_mensajeria' AND p.tablename = 'pertenencia'
          AND p.roles = ARRAY[runtime] AND p.permissive = 'PERMISSIVE'
          AND CASE p.policyname
              WHEN 'runtime_select' THEN p.cmd = 'SELECT' AND p.qual = 'true' AND p.with_check IS NULL
              WHEN 'runtime_insert' THEN p.cmd = 'INSERT' AND p.qual IS NULL
                  AND p.with_check = '((estado = ''Activa''::text) AND (terminada_en IS NULL))'
              WHEN 'runtime_update' THEN p.cmd = 'UPDATE'
                  AND p.qual = '(estado = ''Activa''::text)' AND p.with_check = 'false'
              ELSE false END) <> 3 THEN
        RAISE EXCEPTION '009 requiere las tres políticas históricas de 053; no usar en el esquema desechable';
    END IF;

    SELECT array_agg(attname::text ORDER BY attname) INTO update_columns
    FROM pg_attribute WHERE attrelid = target AND attnum > 0 AND NOT attisdropped
      AND has_column_privilege(runtime, target, attnum, 'UPDATE');
    IF update_columns IS DISTINCT FROM ARRAY['estado', 'terminada_en']
       OR has_table_privilege(runtime, target, 'UPDATE,DELETE,TRUNCATE')
       OR EXISTS (
            SELECT FROM unnest(ARRAY['id_arriendo','id_usuario','id_postulacion','id_operacion']) AS cols(col)
            WHERE NOT has_column_privilege(runtime,target,col,'INSERT')
       )
       OR NOT has_column_privilege(runtime,target,'id_pertenencia','SELECT')
       OR NOT has_column_privilege(runtime,target,'estado','SELECT')
       OR NOT has_column_privilege(runtime,target,'terminada_en','SELECT') THEN
        RAISE EXCEPTION '009 encontró ACL incompatibles con 053 y 005_retiro';
    END IF;

    IF (SELECT count(*) FROM pg_trigger WHERE tgrelid = target AND NOT tgisinternal) <> 3 OR
       (SELECT count(*) FROM pg_trigger t
        JOIN pg_proc f ON f.oid = t.tgfoid
        JOIN pg_namespace n ON n.oid = f.pronamespace
        WHERE t.tgrelid = target AND NOT t.tgisinternal AND t.tgenabled = 'O'
          AND t.tgqual IS NULL AND t.tgnargs = 0 AND NOT f.prosecdef
          AND n.nspname = 'convivencia_mensajeria'
          AND (pg_get_triggerdef(t.oid), f.proname::text,
               encode(sha256(convert_to(replace(f.prosrc,E'\r\n',E'\n'),'UTF8')),'hex'))
              IN (('CREATE TRIGGER registrar_fin_pertenencia BEFORE UPDATE OF estado ON convivencia_mensajeria.pertenencia FOR EACH ROW EXECUTE FUNCTION convivencia_mensajeria.registrar_fin_pertenencia()',
                   'registrar_fin_pertenencia','904e34394c616219916c7ae7c29a01536140b56b9c75beb64fc21dc2fc1aed3c'),
                  ('CREATE TRIGGER pertenencia_capacidad BEFORE INSERT OR UPDATE ON convivencia_mensajeria.pertenencia FOR EACH ROW EXECUTE FUNCTION convivencia_mensajeria.validar_cupo()',
                   'validar_cupo','910228143e106d600849ea82abb8dbab9a13be352122c9d55f33793c9332ffa6'),
                  ('CREATE TRIGGER desasignar_tareas_retirado AFTER UPDATE OF estado ON convivencia_mensajeria.pertenencia FOR EACH ROW EXECUTE FUNCTION convivencia_mensajeria.desasignar_tareas_retirado()',
                   'desasignar_tareas_retirado','1ea13010ee2be61bbf0d4982f0c2398f611451b12bc23e6e726397d10ef6c0bb'))) <> 3
       OR NOT EXISTS (
          SELECT FROM pg_constraint WHERE conrelid = target AND convalidated
          AND conname = 'pertenencia_intervalo_valido'
          AND pg_get_constraintdef(oid) =
              'CHECK (((terminada_en IS NULL) OR ((estado = ''Inactiva''::text) AND (terminada_en >= creada_en))))'
       )
       OR NOT EXISTS (
          SELECT FROM pg_constraint WHERE conrelid = target AND convalidated
          AND conname = 'pertenencia_estado_check'
          AND pg_get_constraintdef(oid) =
              'CHECK ((estado = ANY (ARRAY[''Activa''::text, ''Inactiva''::text])))'
       ) THEN
        RAISE EXCEPTION '009 requiere los triggers y restricciones históricos de pertenencia';
    END IF;
END
$check$;

ALTER POLICY runtime_update ON convivencia_mensajeria.pertenencia
    USING (estado = 'Activa')
    WITH CHECK (estado = 'Inactiva' AND terminada_en IS NOT NULL);
COMMIT;

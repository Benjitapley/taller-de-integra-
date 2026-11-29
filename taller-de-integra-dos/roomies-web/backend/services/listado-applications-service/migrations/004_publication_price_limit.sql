-- El precio máximo público se fija en 10.000.000 CLP.
-- Abortamos con IDs para que ningún aviso heredado se trunque en silencio.
BEGIN;
DO $$
DECLARE target regclass; invalid_ids text;
BEGIN
 target := COALESCE(to_regclass('listado_applications.publicacion'),to_regclass('haycupo.publicacion'));
 IF target IS NULL THEN RAISE EXCEPTION 'Falta la tabla de publicaciones'; END IF;
 EXECUTE format('SELECT string_agg(id_publicacion::text,'','' ORDER BY id_publicacion) FROM %s WHERE precio > 10000000',target) INTO invalid_ids;
 IF invalid_ids IS NOT NULL THEN
  RAISE EXCEPTION 'Publicaciones sobre el nuevo máximo de 10000000 CLP requieren corrección explícita: %',invalid_ids;
 END IF;
 EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS publicacion_precio_clp',target);
 EXECUTE format('ALTER TABLE %s ADD CONSTRAINT publicacion_precio_clp CHECK (precio BETWEEN 0 AND 10000000)',target);
END $$;
COMMIT;

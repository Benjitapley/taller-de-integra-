\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT id_publicacion, precio
FROM listado_applications.publicacion
WHERE precio IS NULL OR precio < 0 OR precio > 10000000 OR precio <> trunc(precio)
ORDER BY id_publicacion;
ROLLBACK;

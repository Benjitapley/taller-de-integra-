BEGIN;
ALTER TABLE convivencia_mensajeria.arriendo ADD COLUMN id_responsable BIGINT CHECK (id_responsable > 0);
UPDATE convivencia_mensajeria.arriendo a SET id_responsable=(SELECT p.id_usuario FROM convivencia_mensajeria.pertenencia p WHERE p.id_arriendo=a.id_arriendo AND p.estado='Activa' ORDER BY p.id_pertenencia LIMIT 1);
GRANT SELECT(id_responsable), UPDATE(id_responsable) ON convivencia_mensajeria.arriendo TO sql_convivencia_mensajeria;
COMMIT;

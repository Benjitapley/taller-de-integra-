-- El motivo de postulación pertenece al postulante; el campo motivo existente
-- se conserva para rechazos, retiros y otros cambios de estado.
BEGIN;
ALTER TABLE listado_applications.postulacion
  ADD COLUMN motivo_postulante TEXT NOT NULL DEFAULT ''
  CHECK (char_length(motivo_postulante) <= 1000);
COMMIT;

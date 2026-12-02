BEGIN;
ALTER TABLE convivencia_mensajeria.expulsion_outbox
    ADD COLUMN proximo_intento timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP;
COMMIT;

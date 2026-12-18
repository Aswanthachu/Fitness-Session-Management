BEGIN;

LOCK TABLE clients, trainers, sessions IN ACCESS EXCLUSIVE MODE;

ALTER TABLE clients ADD COLUMN uuid_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE trainers ADD COLUMN uuid_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE sessions ADD COLUMN client_uuid uuid, ADD COLUMN trainer_uuid uuid;

UPDATE sessions AS s
SET client_uuid = c.uuid_id, trainer_uuid = t.uuid_id
FROM clients AS c, trainers AS t
WHERE s.client_id = c.id AND s.trainer_id = t.id;

ALTER TABLE sessions
  ALTER COLUMN client_uuid SET NOT NULL,
  ALTER COLUMN trainer_uuid SET NOT NULL,
  DROP CONSTRAINT sessions_client_id_fkey,
  DROP CONSTRAINT sessions_trainer_id_fkey,
  DROP COLUMN client_id,
  DROP COLUMN trainer_id;

ALTER TABLE clients DROP COLUMN id;
ALTER TABLE clients RENAME COLUMN uuid_id TO id;
ALTER TABLE clients ADD CONSTRAINT clients_pkey PRIMARY KEY (id);

ALTER TABLE trainers DROP COLUMN id;
ALTER TABLE trainers RENAME COLUMN uuid_id TO id;
ALTER TABLE trainers ADD CONSTRAINT trainers_pkey PRIMARY KEY (id);

ALTER TABLE sessions RENAME COLUMN client_uuid TO client_id;
ALTER TABLE sessions RENAME COLUMN trainer_uuid TO trainer_id;
ALTER TABLE sessions
  ADD CONSTRAINT sessions_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE RESTRICT,
  ADD CONSTRAINT sessions_trainer_id_fkey FOREIGN KEY (trainer_id) REFERENCES trainers (id) ON DELETE RESTRICT;

CREATE INDEX sessions_client_idx ON sessions (client_id);
CREATE INDEX sessions_trainer_idx ON sessions (trainer_id);

COMMIT;

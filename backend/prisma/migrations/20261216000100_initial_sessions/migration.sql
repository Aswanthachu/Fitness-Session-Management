CREATE TABLE clients (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 120)
);

CREATE TABLE trainers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 120)
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  trainer_id bigint NOT NULL REFERENCES trainers(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
  status text NOT NULL DEFAULT 'Scheduled'
    CHECK (status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled'))
);

CREATE INDEX sessions_start_idx ON sessions (starts_at, id);
CREATE INDEX sessions_client_idx ON sessions (client_id);
CREATE INDEX sessions_trainer_idx ON sessions (trainer_id);

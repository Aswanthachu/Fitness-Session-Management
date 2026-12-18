BEGIN;

ALTER TABLE sessions ADD COLUMN created_at timestamptz(6);
ALTER TABLE sessions ALTER COLUMN created_at SET DEFAULT now();

CREATE TYPE "SessionEventKind" AS ENUM ('Created', 'Rescheduled', 'StatusChanged', 'Edited');

CREATE TABLE session_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  kind "SessionEventKind" NOT NULL,
  recorded_at timestamptz(6) NOT NULL DEFAULT clock_timestamp(),
  changes jsonb NOT NULL
);
CREATE INDEX session_events_session_time_idx ON session_events (session_id, recorded_at, id);

-- Keep the timeline atomic with session writes, including local demo seeding.
CREATE FUNCTION record_session_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
  event_kind "SessionEventKind";
  event_changes jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO session_events (session_id, kind, changes)
    VALUES (NEW.id, 'Created', jsonb_build_array(
      jsonb_build_object('field', 'startsAt', 'previous', NULL, 'next', NEW.starts_at),
      jsonb_build_object('field', 'status', 'previous', NULL, 'next', NEW.status)
    ));
    RETURN NEW;
  END IF;

  SELECT jsonb_agg(jsonb_build_object('field', field, 'previous', before_value, 'next', after_value) ORDER BY position)
  INTO event_changes
  FROM (VALUES
    (1, 'startsAt', to_jsonb(OLD.starts_at), to_jsonb(NEW.starts_at)),
    (2, 'status', to_jsonb(OLD.status), to_jsonb(NEW.status)),
    (3, 'title', to_jsonb(OLD.title), to_jsonb(NEW.title)),
    (4, 'durationMinutes', to_jsonb(OLD.duration_minutes), to_jsonb(NEW.duration_minutes)),
    (5, 'clientName',
      CASE WHEN OLD.client_id <> NEW.client_id THEN (SELECT to_jsonb(name) FROM clients WHERE id = OLD.client_id) END,
      CASE WHEN OLD.client_id <> NEW.client_id THEN (SELECT to_jsonb(name) FROM clients WHERE id = NEW.client_id) END),
    (6, 'trainerName',
      CASE WHEN OLD.trainer_id <> NEW.trainer_id THEN (SELECT to_jsonb(name) FROM trainers WHERE id = OLD.trainer_id) END,
      CASE WHEN OLD.trainer_id <> NEW.trainer_id THEN (SELECT to_jsonb(name) FROM trainers WHERE id = NEW.trainer_id) END)
  ) AS diff(position, field, before_value, after_value)
  WHERE before_value IS DISTINCT FROM after_value;

  IF event_changes IS NOT NULL THEN
    event_kind := CASE
      WHEN OLD.starts_at IS DISTINCT FROM NEW.starts_at THEN 'Rescheduled'::"SessionEventKind"
      WHEN OLD.status IS DISTINCT FROM NEW.status THEN 'StatusChanged'::"SessionEventKind"
      ELSE 'Edited'::"SessionEventKind"
    END;
    INSERT INTO session_events (session_id, kind, changes) VALUES (NEW.id, event_kind, event_changes);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sessions_record_event
AFTER INSERT OR UPDATE ON sessions
FOR EACH ROW EXECUTE FUNCTION record_session_event();

COMMIT;

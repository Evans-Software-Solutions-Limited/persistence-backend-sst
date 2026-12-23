-- PER-246 (localisation): what a client writes, in their coach's language.
--
-- Two more kinds of row in content_translations, the same way round for the
-- coach as reader:
--   coach_form_response  the typed answers of one form or check-in
--   coach_event          the note a client left on a finished workout, as
--                        copied to ONE coach's notifications
-- Both belong to one client and one coach, so no translation is ever shared
-- between coaches. Many answers are about health, so a translation goes in the
-- same transaction as whatever let the coach read it:
--   * the answer or note is deleted or changed (also by an account purge)
--   * the client deletes the workout, or changes its note
--   * coaching ends
--   * the client stops sharing Workouts (workout notes only: forms have no
--     sharing switch of their own)
--   * either account is set to be deleted
-- The worker holds the rows these triggers sit on while it saves
-- (contentOriginals.ts), so nothing can be saved just after.
--
-- Additive and idempotent; no row is written here. Rollback:
-- supabase/rollbacks/20261224110000_client_text_translations.sql

ALTER TABLE content_translations
  DROP CONSTRAINT IF EXISTS content_translations_entity_type_check;
ALTER TABLE content_translations
  ADD CONSTRAINT content_translations_entity_type_check CHECK (entity_type IN (
    'workout', 'workout_program', 'coach_form', 'coach_form_version',
    'nutrition_plan', 'nutrition_plan_assignment', 'coach_resource',
    'notification', 'coach_form_response', 'coach_event'
  ));

-- Every translation of this client's words made for this coach.
CREATE OR REPLACE FUNCTION forget_client_text(
  p_trainer uuid, p_client uuid, p_answers boolean
) RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  DELETE FROM content_translations WHERE entity_id IN (
    SELECT id FROM coach_events
      WHERE trainer_id = p_trainer AND client_id = p_client
        AND kind = 'workout_completed'
    UNION ALL
    SELECT r.id FROM coach_form_responses r
      JOIN coach_form_requests q ON q.id = r.request_id
      WHERE p_answers AND q.trainer_id = p_trainer AND q.client_id = p_client
  );
$$;

-- SECURITY DEFINER for the same reason as forget_content_translations(): older
-- app versions change some of these rows as `authenticated`.
CREATE OR REPLACE FUNCTION forget_client_text_translations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME IN ('coach_form_responses', 'coach_events') THEN
    DELETE FROM content_translations WHERE entity_id = OLD.id;
  ELSIF TG_TABLE_NAME = 'workout_sessions' THEN
    -- Through the client's coaches, for the (trainer_id, dedupe_key) index.
    DELETE FROM content_translations WHERE entity_id IN (
      SELECT e.id FROM coach_events e
        WHERE e.trainer_id IN (
          SELECT trainer_id FROM pt_client_relationships
            WHERE client_id = OLD.user_id)
          AND e.dedupe_key = 'workout_completed:' || OLD.id);
  ELSIF TG_TABLE_NAME = 'pt_client_relationships' THEN
    PERFORM forget_client_text(OLD.trainer_id, OLD.client_id, true);
  ELSIF TG_TABLE_NAME = 'coach_data_sharing_areas' THEN
    PERFORM forget_client_text(NEW.trainer_id, NEW.client_id, false);
  ELSIF TG_TABLE_NAME = 'profiles' THEN
    PERFORM forget_client_text(trainer_id, client_id, true)
      FROM pt_client_relationships
      WHERE trainer_id = OLD.id OR client_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION forget_client_text(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION forget_client_text_translations() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS forget_client_text ON coach_form_responses;
CREATE TRIGGER forget_client_text
  AFTER DELETE OR UPDATE OF answers ON coach_form_responses
  FOR EACH ROW EXECUTE FUNCTION forget_client_text_translations();

-- The payload also holds other things (email state), so only a changed note.
DROP TRIGGER IF EXISTS forget_client_text_changed ON coach_events;
CREATE TRIGGER forget_client_text_changed
  AFTER UPDATE OF payload ON coach_events
  FOR EACH ROW WHEN (OLD.kind = 'workout_completed'
    AND NEW.payload ->> 'note' IS DISTINCT FROM OLD.payload ->> 'note')
  EXECUTE FUNCTION forget_client_text_translations();
DROP TRIGGER IF EXISTS forget_client_text_deleted ON coach_events;
CREATE TRIGGER forget_client_text_deleted
  AFTER DELETE ON coach_events
  FOR EACH ROW WHEN (OLD.kind = 'workout_completed')
  EXECUTE FUNCTION forget_client_text_translations();

DROP TRIGGER IF EXISTS forget_client_text_changed ON workout_sessions;
CREATE TRIGGER forget_client_text_changed
  AFTER UPDATE OF user_notes ON workout_sessions
  FOR EACH ROW WHEN (OLD.user_notes IS NOT NULL
    AND NEW.user_notes IS DISTINCT FROM OLD.user_notes)
  EXECUTE FUNCTION forget_client_text_translations();
DROP TRIGGER IF EXISTS forget_client_text_deleted ON workout_sessions;
CREATE TRIGGER forget_client_text_deleted
  AFTER DELETE ON workout_sessions
  FOR EACH ROW WHEN (OLD.user_notes IS NOT NULL)
  EXECUTE FUNCTION forget_client_text_translations();

DROP TRIGGER IF EXISTS forget_client_text ON pt_client_relationships;
CREATE TRIGGER forget_client_text
  AFTER UPDATE OF status ON pt_client_relationships
  FOR EACH ROW WHEN (OLD.status = 'active'
    AND NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION forget_client_text_translations();

DROP TRIGGER IF EXISTS forget_client_text ON coach_data_sharing_areas;
CREATE TRIGGER forget_client_text
  AFTER INSERT OR UPDATE OF workouts ON coach_data_sharing_areas
  FOR EACH ROW WHEN (NOT NEW.workouts)
  EXECUTE FUNCTION forget_client_text_translations();

DROP TRIGGER IF EXISTS forget_client_text ON profiles;
CREATE TRIGGER forget_client_text
  AFTER UPDATE OF deleted_at ON profiles
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION forget_client_text_translations();

COMMENT ON TABLE content_translations IS 'PER-246: machine translations of what coaches write for clients, and of typed form answers and workout notes for the coach reading them. Only read through the original; removed with it, and client text also when the coach may no longer read it.';

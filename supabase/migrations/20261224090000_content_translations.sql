-- PER-246 (localisation, L9–L11): what a coach writes, in their client's language.
--
-- The original stays where it is and is always what a person sees first or
-- falls back to. A row here is a copy of ONE exact text of one parent row
-- (`source_hash`), so an edited original never matches an old translation.
-- Rows are keyed by the parent (the workout, the plan, …), not by the exercise
-- or meal row inside it: those get new ids each time a coach saves.
--
-- Triggers remove a translation in the same transaction that edits or deletes
-- its original, whatever did it: a route, a cascade or an account purge. They
-- run at commit, because a coach's save deletes and reinserts every exercise
-- and meal: by then it is clear which texts are really gone.
--
-- Server-only: RLS on, no client grants. Additive and idempotent; empty tables
-- change nothing. Rollback:
-- supabase/rollbacks/20261224090000_content_translations.sql

CREATE TABLE IF NOT EXISTS content_translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  -- The parent row. No foreign key, as it is one of several tables; the
  -- triggers below do that job.
  entity_id uuid NOT NULL,
  -- The language translated into.
  language text NOT NULL,
  -- sha256 of the original, in hex.
  source_hash text NOT NULL,
  source_language text,
  status text NOT NULL,
  text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_translations_entity_type_check CHECK (entity_type IN (
    'workout', 'workout_program', 'coach_form', 'coach_form_version',
    'nutrition_plan', 'nutrition_plan_assignment', 'coach_resource',
    'notification'
  )),
  CONSTRAINT content_translations_status_check
    CHECK (status IN ('translated', 'not_needed', 'too_long', 'unusable')),
  CONSTRAINT content_translations_text_check
    CHECK ((status = 'translated') = (text IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS content_translations_source_uq
  ON content_translations (entity_id, language, source_hash);

CREATE TABLE IF NOT EXISTS content_translation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  translation_id uuid NOT NULL
    REFERENCES content_translations(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS content_translation_reports_once_uq
  ON content_translation_reports (translation_id, reporter_id);
CREATE INDEX IF NOT EXISTS content_translation_reports_reporter_idx
  ON content_translation_reports (reporter_id);

ALTER TABLE content_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_translation_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE content_translations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE content_translation_reports FROM PUBLIC, anon, authenticated;

-- Arguments: the column holding the parent's id, then the text columns.
-- A deleted parent loses every translation. Otherwise an old text's goes only
-- when nothing under that parent still says exactly the same. SECURITY DEFINER
-- because whoever may change the original (older app versions do so as
-- `authenticated`) has no rights on this table.
CREATE OR REPLACE FUNCTION forget_content_translations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(NEW) END;
  v_parent uuid := (v_old ->> TG_ARGV[0])::uuid;
  v_text text;
  v_hash text;
  v_used boolean;
BEGIN
  IF TG_OP = 'DELETE' AND TG_ARGV[0] = 'id' THEN
    DELETE FROM content_translations WHERE entity_id = v_parent;
    RETURN NULL;
  END IF;
  FOR i IN 1 .. TG_NARGS - 1 LOOP
    v_text := v_old ->> TG_ARGV[i];
    CONTINUE WHEN v_text IS NULL
      OR (v_new IS NOT NULL
        AND v_new ->> TG_ARGV[i] IS NOT DISTINCT FROM v_text);
    v_hash := encode(sha256(convert_to(v_text, 'UTF8')), 'hex');
    -- Locked before looking: if two saves each drop one of two rows with this
    -- text, the second waits here and then sees that the first is gone too.
    PERFORM 1 FROM content_translations
      WHERE entity_id = v_parent AND source_hash = v_hash
      ORDER BY id FOR UPDATE;
    CONTINUE WHEN NOT FOUND;

    IF TG_TABLE_NAME IN ('workouts', 'workout_exercises') THEN
      v_used := EXISTS (SELECT 1 FROM workouts
          WHERE id = v_parent AND (name = v_text OR description = v_text))
        OR EXISTS (SELECT 1 FROM workout_exercises
          WHERE workout_id = v_parent AND notes = v_text);
    ELSIF TG_TABLE_NAME IN ('nutrition_plans', 'nutrition_plan_meals') THEN
      v_used := EXISTS (SELECT 1 FROM nutrition_plans
          WHERE id = v_parent AND (name = v_text OR notes = v_text))
        OR EXISTS (SELECT 1 FROM nutrition_plan_meals
          WHERE plan_id = v_parent AND name = v_text);
    ELSIF TG_TABLE_NAME = 'workout_programs' THEN
      v_used := EXISTS (SELECT 1 FROM workout_programs
        WHERE id = v_parent AND (name = v_text OR description = v_text));
    ELSIF TG_TABLE_NAME = 'coach_forms' THEN
      v_used := EXISTS (SELECT 1 FROM coach_forms
        WHERE id = v_parent AND (title = v_text OR description = v_text));
    ELSIF TG_TABLE_NAME = 'nutrition_plan_assignments' THEN
      v_used := EXISTS (SELECT 1 FROM nutrition_plan_assignments
        WHERE id = v_parent AND note = v_text);
    ELSIF TG_TABLE_NAME = 'coach_resources' THEN
      v_used := EXISTS (SELECT 1 FROM coach_resources
        WHERE id = v_parent AND title = v_text);
    ELSIF TG_TABLE_NAME = 'notifications' THEN
      v_used := EXISTS (SELECT 1 FROM notifications
        WHERE id = v_parent AND message = v_text);
    ELSE
      v_used := false;
    END IF;

    IF NOT v_used THEN
      DELETE FROM content_translations
        WHERE entity_id = v_parent AND source_hash = v_hash;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION forget_content_translations() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS forget_translations ON workouts;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF name, description ON workouts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('id', 'name', 'description');

DROP TRIGGER IF EXISTS forget_translations ON workout_exercises;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF notes ON workout_exercises
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.notes IS NOT NULL)
  EXECUTE FUNCTION forget_content_translations('workout_id', 'notes');

DROP TRIGGER IF EXISTS forget_translations ON workout_programs;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF name, description ON workout_programs
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('id', 'name', 'description');

DROP TRIGGER IF EXISTS forget_translations ON coach_forms;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF title, description ON coach_forms
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('id', 'title', 'description');

-- A version's questions never change: a database rule already stops that.
DROP TRIGGER IF EXISTS forget_translations ON coach_form_versions;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE ON coach_form_versions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('id');

DROP TRIGGER IF EXISTS forget_translations ON nutrition_plans;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF name, notes ON nutrition_plans
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('id', 'name', 'notes');

DROP TRIGGER IF EXISTS forget_translations ON nutrition_plan_meals;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF name ON nutrition_plan_meals
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('plan_id', 'name');

DROP TRIGGER IF EXISTS forget_translations ON nutrition_plan_assignments;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF note ON nutrition_plan_assignments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.note IS NOT NULL)
  EXECUTE FUNCTION forget_content_translations('id', 'note');

DROP TRIGGER IF EXISTS forget_translations ON coach_resources;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF title ON coach_resources
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION forget_content_translations('id', 'title');

DROP TRIGGER IF EXISTS forget_translations ON notifications;
CREATE CONSTRAINT TRIGGER forget_translations
  AFTER DELETE OR UPDATE OF message ON notifications
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.type = 'coach_brief')
  EXECUTE FUNCTION forget_content_translations('id', 'message');

COMMENT ON TABLE content_translations IS 'PER-246: machine translations of what coaches write for clients. Only read through the original; removed with it.';
COMMENT ON TABLE content_translation_reports IS 'PER-246: a reader said a translation is wrong. Nothing happens automatically.';

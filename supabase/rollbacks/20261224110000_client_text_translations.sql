-- Rollback for 20261224110000_client_text_translations.sql (PER-246).
--
-- Turn TRANSLATION_ENABLED off (or roll back the core deploy) FIRST, or the
-- worker's saves fail on the restored check. Translations of client text and
-- their reports are deleted; the originals are untouched.
DROP TRIGGER IF EXISTS forget_client_text ON coach_form_responses;
DROP TRIGGER IF EXISTS forget_client_text_changed ON coach_events;
DROP TRIGGER IF EXISTS forget_client_text_deleted ON coach_events;
DROP TRIGGER IF EXISTS forget_client_text_changed ON workout_sessions;
DROP TRIGGER IF EXISTS forget_client_text_deleted ON workout_sessions;
DROP TRIGGER IF EXISTS forget_client_text ON pt_client_relationships;
DROP TRIGGER IF EXISTS forget_client_text ON coach_data_sharing_areas;
DROP TRIGGER IF EXISTS forget_client_text ON profiles;
DROP FUNCTION IF EXISTS forget_client_text_translations();
DROP FUNCTION IF EXISTS forget_client_text(uuid, uuid, boolean);

DELETE FROM content_translations
  WHERE entity_type IN ('coach_form_response', 'coach_event');
ALTER TABLE content_translations
  DROP CONSTRAINT IF EXISTS content_translations_entity_type_check;
ALTER TABLE content_translations
  ADD CONSTRAINT content_translations_entity_type_check CHECK (entity_type IN (
    'workout', 'workout_program', 'coach_form', 'coach_form_version',
    'nutrition_plan', 'nutrition_plan_assignment', 'coach_resource',
    'notification'
  ));
COMMENT ON TABLE content_translations IS 'PER-246: machine translations of what coaches write for clients. Only read through the original; removed with it.';

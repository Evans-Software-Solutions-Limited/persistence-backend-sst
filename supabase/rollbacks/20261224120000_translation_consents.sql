-- Rollback for 20261224120000_translation_consents.sql (PER-246).
--
-- Turn TRANSLATION_ENABLED off (or roll back the core deploy) FIRST. This
-- deletes the consent history, so export it before if anyone has agreed. The
-- translations that relied on it are deleted too. Translations on Stream
-- messages stay there, and the list of them is lost: let the scheduler finish
-- (no chat_translations row left) after withdrawing everyone, if any exist.
DROP TRIGGER IF EXISTS end_translation_consent ON pt_client_relationships;
DROP TABLE IF EXISTS chat_translations;
DROP TABLE IF EXISTS translation_consents;
DROP FUNCTION IF EXISTS end_translation_consent();
DROP FUNCTION IF EXISTS forget_agreed_translations();
DROP FUNCTION IF EXISTS keep_translation_consents();

DELETE FROM content_translations WHERE entity_type IN (
  'nutrition_plan_assignment', 'notification', 'coach_form_response',
  'coach_event'
);

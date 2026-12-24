-- PER-246 (localisation, canvas H1–H11): a client's agreement to having what
-- they and one coach write to each other translated, health details included.
--
-- 1. translation_consents: append-only. One row each time the client agrees
--    ('grant'), says not now ('decline') or turns it off ('withdraw'), and one
--    when coaching ends ('end'). The newest row of a relationship decides.
--    Separate from data_sharing_consents: agreeing to one never covers the
--    other. Withdrawn times are the 'withdraw' and 'end' rows.
-- 2. chat_translations: which Stream messages hold a translation of ours, ids
--    only. Without it nothing could find them again to take them off.
--
-- Anything but a 'grant' deletes, in the same transaction, the translations it
-- covered in our database and marks the ones in Stream for removal
-- (chat/chatTranslationRemoval.ts, retried until it works). Workouts, forms,
-- plans and resources a coach reuses aren't covered, and stay.
--
-- Server-only: RLS on, no client grants. Additive and idempotent; no row is
-- written here. Rollback:
-- supabase/rollbacks/20261224120000_translation_consents.sql

CREATE TABLE IF NOT EXISTS translation_consents (
  -- Rows of one relationship are written under its row lock, so the highest id
  -- is the newest. created_at could tie.
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trainer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  relationship_id uuid NOT NULL
    REFERENCES pt_client_relationships(id) ON DELETE CASCADE,
  action text NOT NULL,
  -- For a grant, the wording the client agreed to. Otherwise the current one.
  consent_version text NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT translation_consents_action_check
    CHECK (action IN ('grant', 'decline', 'withdraw', 'end')),
  CONSTRAINT translation_consents_source_check
    CHECK (source IN ('chat', 'form', 'language', 'coaching_ended'))
);
CREATE INDEX IF NOT EXISTS translation_consents_relationship_idx
  ON translation_consents (relationship_id, id DESC);
CREATE INDEX IF NOT EXISTS translation_consents_trainer_idx
  ON translation_consents (trainer_id);
CREATE INDEX IF NOT EXISTS translation_consents_client_idx
  ON translation_consents (client_id);

CREATE TABLE IF NOT EXISTS chat_translations (
  message_id text PRIMARY KEY,
  relationship_id uuid NOT NULL
    REFERENCES pt_client_relationships(id) ON DELETE CASCADE,
  -- Stream wants the message's sender with every change to it.
  sender_id uuid NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  -- Set: take the translation off the message in Stream.
  remove_at timestamptz,
  CONSTRAINT chat_translations_message_id_check
    CHECK (char_length(message_id) BETWEEN 1 AND 255)
);
CREATE INDEX IF NOT EXISTS chat_translations_relationship_idx
  ON chat_translations (relationship_id);
CREATE INDEX IF NOT EXISTS chat_translations_remove_idx
  ON chat_translations (remove_at) WHERE remove_at IS NOT NULL;

ALTER TABLE translation_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE translation_consents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE chat_translations FROM PUBLIC, anon, authenticated;

-- Append-only: a row is never changed. It is only deleted with an account.
CREATE OR REPLACE FUNCTION keep_translation_consents()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'translation_consents is append-only';
END;
$$;

CREATE OR REPLACE FUNCTION forget_agreed_translations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- The client's answers and workout notes, for this coach.
  PERFORM forget_client_text(NEW.trainer_id, NEW.client_id, true);
  -- The coach's notes to this client.
  DELETE FROM content_translations WHERE entity_id IN (
    SELECT id FROM nutrition_plan_assignments
      WHERE trainer_id = NEW.trainer_id AND client_id = NEW.client_id
    UNION ALL
    SELECT id FROM notifications
      WHERE user_id = NEW.client_id AND type = 'coach_brief'
        AND data ->> 'trainerId' = NEW.trainer_id::text
  );
  UPDATE chat_translations SET remove_at = now()
    WHERE relationship_id = NEW.relationship_id AND remove_at IS NULL;
  RETURN NULL;
END;
$$;

-- However coaching ends, the agreement ends with it. The same relationship row
-- is used again if they start once more, and then the client is asked again.
CREATE OR REPLACE FUNCTION end_translation_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO translation_consents
    (trainer_id, client_id, relationship_id, action, consent_version, source)
  SELECT trainer_id, client_id, relationship_id, 'end', consent_version,
      'coaching_ended'
    FROM (SELECT * FROM translation_consents
            WHERE relationship_id = NEW.id ORDER BY id DESC LIMIT 1) latest
    WHERE latest.action <> 'end';
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION keep_translation_consents() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION forget_agreed_translations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION end_translation_consent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS keep_translation_consents ON translation_consents;
CREATE TRIGGER keep_translation_consents
  BEFORE UPDATE ON translation_consents
  FOR EACH ROW EXECUTE FUNCTION keep_translation_consents();

DROP TRIGGER IF EXISTS forget_agreed_translations ON translation_consents;
CREATE TRIGGER forget_agreed_translations
  AFTER INSERT ON translation_consents
  FOR EACH ROW WHEN (NEW.action <> 'grant')
  EXECUTE FUNCTION forget_agreed_translations();

DROP TRIGGER IF EXISTS end_translation_consent ON pt_client_relationships;
CREATE TRIGGER end_translation_consent
  AFTER UPDATE OF status ON pt_client_relationships
  FOR EACH ROW WHEN (OLD.status = 'active'
    AND NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION end_translation_consent();

COMMENT ON TABLE translation_consents IS 'PER-246: append-only history of a client agreeing to have what they and one coach write to each other translated, health details included. The newest row of a relationship decides. Server-only.';
COMMENT ON TABLE chat_translations IS 'PER-246: Stream messages holding a translation of ours, so it can be taken off again. Ids only, never text. Server-only.';

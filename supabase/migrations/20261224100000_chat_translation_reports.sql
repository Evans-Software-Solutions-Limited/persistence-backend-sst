-- PER-246 (localisation, canvas M3): "Report translation" on a chat message.
--
-- Chat messages and their translations live in Stream only, so a report just
-- points at one: who reported it, Stream's id for the message, the chat, the
-- language it was translated into, and when. No message text, ever.
--
-- `relationship_id` is the chat: its Stream channel is `coaching:coach-<id>`.
-- A relationship goes with either person's account, and reports go with it.
--
-- Server-only: RLS on, no client grants. Additive and idempotent. Rollback:
-- supabase/rollbacks/20261224100000_chat_translation_reports.sql

CREATE TABLE IF NOT EXISTS chat_translation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  relationship_id uuid NOT NULL
    REFERENCES pt_client_relationships(id) ON DELETE CASCADE,
  message_id text NOT NULL,
  language text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_translation_reports_message_id_check
    CHECK (char_length(message_id) BETWEEN 1 AND 255)
);

-- Reporting twice counts once.
CREATE UNIQUE INDEX IF NOT EXISTS chat_translation_reports_once_uq
  ON chat_translation_reports (message_id, reporter_id);
CREATE INDEX IF NOT EXISTS chat_translation_reports_reporter_idx
  ON chat_translation_reports (reporter_id);
CREATE INDEX IF NOT EXISTS chat_translation_reports_relationship_idx
  ON chat_translation_reports (relationship_id);

ALTER TABLE chat_translation_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE chat_translation_reports FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE chat_translation_reports IS 'PER-246: a reader said the translation of a chat message is wrong. Holds no message text. Nothing happens automatically.';

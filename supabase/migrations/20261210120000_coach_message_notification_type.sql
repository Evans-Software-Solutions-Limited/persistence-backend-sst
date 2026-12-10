-- The athlete's in-app row for new messages from their coach.
--
--   coach_message — written by the Stream webhook when the coach sends a
--                   message in an active coaching thread: one unread row per
--                   thread, bumped in place as more arrive (`data.count`),
--                   never pushed (Stream pushes the message). Tapping it opens
--                   the thread via data.deepLink. Message text is never stored.
--
-- Standalone file: Postgres forbids using a newly added enum value in the
-- transaction that adds it (same precedent as
-- 20260709120000_coach_brief_notification_type.sql).
--
-- Deploy order: this migration BEFORE the core deploy that writes the type;
-- until then the webhook's write fails, is logged and swallowed.
--
-- Idempotent: ADD VALUE IF NOT EXISTS is a no-op on re-run. Append-only;
-- see supabase/rollbacks/ for the (no-op) rollback note.

ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'coach_message';

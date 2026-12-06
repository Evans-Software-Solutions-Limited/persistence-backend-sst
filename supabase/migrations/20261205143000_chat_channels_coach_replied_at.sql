-- PER-222 — when the coach last wrote in a coaching chat thread.
--
-- The coach's client "This week" band (canvas C10f) shows how many of the
-- client's messages in the last 7 days are still waiting for the coach. The
-- client's messages are already recorded (`coach_events` kind
-- `message_received`, written by the Stream webhook); the coach's replies
-- were not. The webhook now stamps this column when the coach sends a
-- message in an active channel, and the band counts the client's messages
-- after it. Message text is still never stored.
--
--   * chat_channels.coach_replied_at timestamptz — the newest coach message
--     seen. NULL = none seen since this column was added (the band then
--     counts every unactioned client message in the window).
--
-- Additive and idempotent: one nullable column, no default, no backfill.
-- Re-running is a no-op. RLS and policies on chat_channels are unchanged.
-- Rollback: supabase/rollbacks/20261205143000_chat_channels_coach_replied_at.sql

ALTER TABLE chat_channels ADD COLUMN IF NOT EXISTS coach_replied_at timestamptz NULL;

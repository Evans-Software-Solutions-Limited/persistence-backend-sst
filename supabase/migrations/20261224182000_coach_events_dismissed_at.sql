-- PER-242: a coach can remove notifications from their Notifications page.
--
-- Hidden from that page and its unread count only. Today, "this week" and the
-- other coach screens read the same events and still show them, and the row
-- has to stay: its dedupe_key stops the event being written again.
--
-- Additive and safe to run twice. Run before the core deploy that reads it.
-- Rollback: supabase/rollbacks/20261224182000_coach_events_dismissed_at.sql

ALTER TABLE coach_events ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;

COMMENT ON COLUMN coach_events.dismissed_at IS 'PER-242: when the coach removed it from their Notifications page. Null while it shows there.';

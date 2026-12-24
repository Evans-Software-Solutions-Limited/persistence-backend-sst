-- PER-242: people can remove notifications from their list.
--
-- Hidden, not deleted: form requests, coach invites and coach messages look
-- for the row before they send again, and deleting it would push twice.
--
-- Additive and safe to run twice. Run before the core deploy that reads it.
-- Rollback: supabase/rollbacks/20261224180000_notifications_dismissed_at.sql

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;

COMMENT ON COLUMN notifications.dismissed_at IS 'PER-242: when the user removed it from their list. Null while it shows.';

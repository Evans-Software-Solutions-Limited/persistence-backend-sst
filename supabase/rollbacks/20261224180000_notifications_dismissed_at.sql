-- Rollback for 20261224180000_notifications_dismissed_at.sql (PER-242).
--
-- Roll back the core deploy FIRST: notification reads and writes name this
-- column. Notifications people removed show in their lists again.

ALTER TABLE notifications DROP COLUMN IF EXISTS dismissed_at;

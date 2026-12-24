-- Rollback for 20261224182000_coach_events_dismissed_at.sql (PER-242).
--
-- Roll back the core deploy FIRST: coach event reads and writes name this
-- column. Events coaches removed show on their Notifications page again.

ALTER TABLE coach_events DROP COLUMN IF EXISTS dismissed_at;

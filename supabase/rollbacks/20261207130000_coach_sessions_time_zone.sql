-- Rollback for 20261207130000_coach_sessions_time_zone.sql (PER-195).
--
-- Roll back the core deploy FIRST: session writes set this column. The
-- previous core build never reads it, so dropping it only loses the stored
-- booking zones (series edits fall back to the request or profile zone).
ALTER TABLE coach_sessions DROP CONSTRAINT IF EXISTS coach_sessions_time_zone_check;
ALTER TABLE coach_sessions DROP COLUMN IF EXISTS time_zone;

-- PER-195 — the time zone a coach session was booked in.
--
-- A weekly series is laid out in the zone the coach booked it in (their
-- phone's, sent as repeat.timeZone; else profiles.timezone). Editing the
-- series shifts its later occurrences keeping their wall-clock time, so it
-- must use that same zone, not the zone the coach happens to be in when
-- they edit, or the series drifts an hour around a clock change.
--
--   * coach_sessions.time_zone — IANA zone the row was booked in. Nullable:
--     NULL means "not known" and the core API falls back to the edit
--     request's zone, then profiles.timezone.
--
-- Backfill: existing series rows take the coach's profiles.timezone, the zone
-- the core API laid them out in before this column existed. Single sessions
-- are left NULL (a one-off edit never shifts other occurrences).
--
-- Additive and idempotent: ADD COLUMN IF NOT EXISTS, a guarded named CHECK,
-- and a backfill that only touches rows still NULL. Re-running is a no-op.
-- Rollback: supabase/rollbacks/20261207130000_coach_sessions_time_zone.sql

ALTER TABLE coach_sessions ADD COLUMN IF NOT EXISTS time_zone text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coach_sessions_time_zone_check'
  ) THEN
    ALTER TABLE coach_sessions
      ADD CONSTRAINT coach_sessions_time_zone_check
      CHECK (time_zone IS NULL OR char_length(time_zone) BETWEEN 1 AND 64);
  END IF;
END $$;

UPDATE coach_sessions AS s
   SET time_zone = p.timezone
  FROM profiles AS p
 WHERE p.id = s.trainer_id
   AND s.series_id IS NOT NULL
   AND s.time_zone IS NULL
   AND p.timezone IS NOT NULL
   AND char_length(p.timezone) BETWEEN 1 AND 64;

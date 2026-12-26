-- PER-247: an athlete can dismiss an overdue or missed check-in.
--
-- athlete_dismissed_at: when they did, or NULL. It only hides the request from
-- the athlete's own lists. The status, adherence and everything the coach sees
-- stay as they are. Answering it late, or the coach sending it again, clears it.
--
-- Additive and idempotent; no row is written here. Rollback:
-- supabase/rollbacks/20261224181000_athlete_dismissed_forms.sql

ALTER TABLE coach_form_requests
  ADD COLUMN IF NOT EXISTS athlete_dismissed_at timestamptz;

COMMENT ON COLUMN coach_form_requests.athlete_dismissed_at IS 'PER-247: when the athlete dismissed this overdue or missed form. Hides it from their own lists only; coaches are not told.';

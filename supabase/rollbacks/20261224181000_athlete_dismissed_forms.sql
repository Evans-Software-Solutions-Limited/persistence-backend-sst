-- Rollback for 20261224181000_athlete_dismissed_forms.sql. Dismissed forms
-- show again to the athlete. Nothing else is lost.
ALTER TABLE coach_form_requests DROP COLUMN IF EXISTS athlete_dismissed_at;

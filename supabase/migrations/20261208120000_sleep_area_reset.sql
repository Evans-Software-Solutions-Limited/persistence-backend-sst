-- PER-239 (PR 1), DPIA addendum section 7, step 2: reset every stored Sleep
-- tick before the Sleep and heart data area is released.
-- Spec: specs/28-coach-data-sharing-consent/drafts/DPIA-coach-health-data-DRAFT.md
-- (signed off by Brad, 8 Dec 2026).
--
-- Why: PR A (#636) showed a live "Sleep and heart data" row from 5 Dec 2026
-- until PR B (#644) hid it. Ticks made then were agreed under the v1-2026-07
-- copy, which said sleep and heart rate are "never shared", so they are not
-- valid consent for the coach read of sleep and heart data (UK GDPR Art.
-- 9(2)(a)). The release flag (COACH_SLEEP_SHARING_ENABLED) only gates reads,
-- so these stored ticks must be cleared before it is turned on (PR 2).
--
-- What it does, in one statement (so one transaction):
--   1. sets sleep = false and updated_at = now() on every
--      coach_data_sharing_areas row where sleep = true;
--   2. for each relationship it changed, appends one data_sharing_consents
--      row: action 'grant', consent_version 'v1-2026-07' (the version the
--      remaining areas were agreed under), source 'sleep_area_reset', and
--      areas = the row's areas after the change (Sleep off). The other areas
--      stay granted as before.
-- After it runs, Sleep turns on only through a new tick sent with consent
-- version v2-2026-12 or later (the server gate in the same release).
--
-- Idempotent: a second run finds no sleep = true rows, so it updates nothing
-- and the INSERT ... SELECT over the updated rows writes no consent rows.
-- No schema change: data_sharing_consents.source has no CHECK constraint.
--
-- Rollback: there is deliberately no data rollback. Putting sleep = true back
-- would restore ticks that are not valid consent for this processing. The
-- relationships that were reset can be found from their consent rows
-- (source = 'sleep_area_reset'); see
-- supabase/rollbacks/20261208120000_sleep_area_reset.sql. Rolling back the
-- core deploy does not need this migration undone: the older code reads
-- sleep = false as "not shared".
--
-- Applied automatically by CI on merge (supabase db push). Never run by hand.

WITH reset AS (
  UPDATE coach_data_sharing_areas
  SET sleep = false,
      updated_at = now()
  WHERE sleep = true
  RETURNING trainer_id, client_id, workouts, food, body, habits, photos, sleep
)
INSERT INTO data_sharing_consents
  (trainer_id, client_id, action, consent_version, source, areas)
SELECT
  trainer_id,
  client_id,
  'grant',
  'v1-2026-07',
  'sleep_area_reset',
  jsonb_build_object(
    'workouts', workouts,
    'food', food,
    'body', body,
    'habits', habits,
    'photos', photos,
    'sleep', sleep
  )
FROM reset;

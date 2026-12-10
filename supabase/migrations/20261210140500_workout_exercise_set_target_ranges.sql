-- Rep ranges per set (staging audit, Dec 2026): a set can prescribe a range
-- ("8–10") as well as an exact number. Brad: "the reps should still be a
-- range… for each exercise or for each set, e.g. 8–10, 10–12, 12–15".
--
-- `workout_exercise_set_targets.target_reps` stays the exact reps, or the
-- BOTTOM of the range; the new nullable `target_reps_max` is the top.
-- NULL = a single value, so every existing row reads exactly as before.
--
--   * Builds from before ranges read `target_reps` only (the API's `reps`)
--     and keep working: a range shows as its bottom there.
--   * The parent workout_exercises row keeps holding the derived values:
--     target_reps_min = lowest bottom, target_reps_max = highest top, so
--     1.2.0 bundles show "3 × 8–12" for 8–10 / 10–12 / 10–12.
--
-- Additive and idempotent: re-running is a no-op.
-- Rollback: supabase/rollbacks/20261210140500_workout_exercise_set_target_ranges.sql
-- Deploy order: this migration, then core (core reads the column).

ALTER TABLE workout_exercise_set_targets
  ADD COLUMN IF NOT EXISTS target_reps_max smallint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'workout_exercise_set_targets_target_reps_max_check'
  ) THEN
    ALTER TABLE workout_exercise_set_targets
      ADD CONSTRAINT workout_exercise_set_targets_target_reps_max_check
      CHECK (
        target_reps_max IS NULL
        OR (target_reps_max > target_reps AND target_reps_max <= 100)
      );
  END IF;
END $$;

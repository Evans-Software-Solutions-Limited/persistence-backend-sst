-- Rollback for 20261210140500_workout_exercise_set_target_ranges.sql.
--
-- ⚠ Roll back the core deploy FIRST: workout reads select this column.
-- Dropping it loses the top of every per-set range; each set keeps its
-- bottom (`target_reps`) and the parent rows keep their derived range.
ALTER TABLE workout_exercise_set_targets
  DROP CONSTRAINT IF EXISTS workout_exercise_set_targets_target_reps_max_check;
ALTER TABLE workout_exercise_set_targets
  DROP COLUMN IF EXISTS target_reps_max;

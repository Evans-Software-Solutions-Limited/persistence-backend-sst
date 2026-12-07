-- Rollback for 20261206120100_meal_plan_assignment_opened_at.sql (PER-191).
--
-- Roll back the core deploy FIRST: the meal-plan reads select this column.
-- The previous core build never reads it, so dropping it loses only the
-- opened stamps.
ALTER TABLE nutrition_plan_assignments DROP COLUMN IF EXISTS opened_at;

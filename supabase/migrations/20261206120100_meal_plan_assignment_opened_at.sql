-- PER-191 — whether a client opened a meal plan the coach sent.
--
-- The coach's client Nutrition tab on iPhone (canvas C3.2b) reads
-- "Sent 2 days ago · not opened". Until now a sent plan kept no open.
--
--   * nutrition_plan_assignments.opened_at timestamptz — when the client
--     first opened the plan (`POST /nutrition/meal-plans/:id/assignment`
--     with `opened: true`). NULL = not opened since this column was added.
--     A re-send of a dismissed plan clears it.
--
-- Additive and idempotent: one nullable column, no default, no backfill.
-- Re-running is a no-op. RLS and policies on the table are unchanged.
-- Rollback: supabase/rollbacks/20261206120100_meal_plan_assignment_opened_at.sql

ALTER TABLE nutrition_plan_assignments
  ADD COLUMN IF NOT EXISTS opened_at timestamptz NULL;

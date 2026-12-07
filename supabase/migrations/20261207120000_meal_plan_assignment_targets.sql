-- PER-205 — per-plan targets on a meal plan a coach sent to a client.
--
-- The coach's client Nutrition tab (canvas C3.2a) shows "Targets for this
-- plan" with Edit targets, and measures each day against the plan the client
-- followed that day. Until now a plan had no target of its own (Brad, 17 Nov;
-- reversed by the canvas decision of 2 Dec).
--
--   * nutrition_plan_assignment_targets — one row per assignment (the plan as
--     sent to one client on one relationship): daily_kcal, protein_g, carbs_g,
--     fat_g. No row = the plan is measured against the client's own target.
--     Deleting the assignment deletes its targets.
--
-- Additive and idempotent: CREATE TABLE IF NOT EXISTS and guarded named
-- CHECKs. Re-running is a no-op. Limits match CLIENT_SETUP_LIMITS (kcal
-- 0–20,000, each macro 0–2,000 g).
-- Service-role only (RLS on, no policies): read and written through the core
-- API, which scopes every query to the coach's own assignment.
-- Rollback: supabase/rollbacks/20261207120000_meal_plan_assignment_targets.sql

CREATE TABLE IF NOT EXISTS nutrition_plan_assignment_targets (
  assignment_id  uuid PRIMARY KEY REFERENCES nutrition_plan_assignments(id) ON DELETE CASCADE,
  trainer_id     uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  daily_kcal     numeric NOT NULL,
  protein_g      numeric NOT NULL,
  carbs_g        numeric NOT NULL,
  fat_g          numeric NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'nutrition_plan_assignment_targets_kcal_check'
  ) THEN
    ALTER TABLE nutrition_plan_assignment_targets
      ADD CONSTRAINT nutrition_plan_assignment_targets_kcal_check
      CHECK (daily_kcal >= 0 AND daily_kcal <= 20000);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'nutrition_plan_assignment_targets_macros_check'
  ) THEN
    ALTER TABLE nutrition_plan_assignment_targets
      ADD CONSTRAINT nutrition_plan_assignment_targets_macros_check
      CHECK (
        protein_g >= 0 AND protein_g <= 2000
        AND carbs_g >= 0 AND carbs_g <= 2000
        AND fat_g >= 0 AND fat_g <= 2000
      );
  END IF;
END $$;

ALTER TABLE nutrition_plan_assignment_targets ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE nutrition_plan_assignment_targets IS 'PER-205: a coach''s calorie and macro targets for one plan sent to one client (C3.2a). Backend-only: RLS on, no policies.';

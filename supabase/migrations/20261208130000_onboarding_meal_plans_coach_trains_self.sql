-- Onboarding redesign (8 Dec 2026): two additions to onboarding_states.
--
--   1. A new answer, 'nutrition_meal_plans' (build your own meal plans), the
--      Premium rung on the nutrition page between barcodes (Free) and the AI
--      answers (Premium+).
--   2. coach_trains_self: whether a coach will also train themselves in the
--      app. With the client band it picks the recommended coach plan. NULL for
--      athletes and for coaches who have not answered.
--
-- Additive and idempotent: the column uses IF NOT EXISTS, and the check is
-- dropped and re-created with the wider list, so a re-run is a no-op. The new
-- list is a superset of the old one, so every existing row still passes.
-- Deploy before the mobile build that sends either value.

ALTER TABLE public.onboarding_states
  ADD COLUMN IF NOT EXISTS coach_trains_self boolean;

ALTER TABLE public.onboarding_states
  DROP CONSTRAINT IF EXISTS onboarding_states_intent_keys_check;

ALTER TABLE public.onboarding_states
  ADD CONSTRAINT onboarding_states_intent_keys_check CHECK (
    intent_keys <@ ARRAY['nutrition_barcode', 'nutrition_meal_plans', 'nutrition_photo_estimate', 'nutrition_mealprint', 'training_three_workouts', 'training_unlimited_workouts', 'training_loadout']::text[]
  );

-- PER-246 phase 0 (German food data) — a second nutrition market.
--
--   * foods.ingredients_analysis_tags — Open Food Facts' language-independent
--     ingredient verdicts ('en:vegan', 'en:non-vegetarian', …), normalised like
--     the other tag columns. NULL = UNKNOWN. In the German market this is the
--     vegan/vegetarian verdict, and a row without one is excluded ("tags first,
--     fail closed", Brad, 16 Dec 2026). The values exist only in the Open Food
--     Facts dump, so the column stays NULL until the "Load Foods"
--     workflow has loaded each market. The UK market does not read it.
--
--   * profiles.nutrition_market — which country's catalogue food search and
--     Mealprint draw from. Separate from language: a German speaker in the UK
--     needs UK products. NULL = never set; the API then uses the locale saved
--     with the Mealprint preferences, then 'en-GB'. NULL is kept distinct from
--     'en-GB' so the app can tell "default it from the device region" apart
--     from "the person chose the UK".
--
--     On `profiles`, not `nutrition_preferences`, because food search is free
--     while the preferences endpoint needs a Mealprint entitlement, a
--     preferences row switches off the first-run wizard, and installed app
--     versions send locale 'en-GB' with every preferences save.
--
-- Values must match SUPPORTED_LOCALES in
-- microservices/core/src/application/nutrition/mealprint/preferences/vocabulary.ts.
--
-- Additive and idempotent. The GIN index is built while the column is entirely
-- NULL, so it is near-instant; if it ever needs rebuilding after the load, do
-- it by hand with CONCURRENTLY.
-- Rollback: supabase/rollbacks/20261222150000_food_markets.sql

ALTER TABLE foods
  ADD COLUMN IF NOT EXISTS ingredients_analysis_tags text[];

CREATE INDEX IF NOT EXISTS foods_ingredients_analysis_tags_gin
  ON foods USING gin (ingredients_analysis_tags);

COMMENT ON COLUMN foods.ingredients_analysis_tags IS 'PER-246: OFF ingredients_analysis_tags, normalised ("en:vegan"). NULL = UNKNOWN, which the German market treats as unsafe for a dietary pattern.';

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS nutrition_market text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_nutrition_market_check'
  ) THEN
    ALTER TABLE profiles
      ADD CONSTRAINT profiles_nutrition_market_check
      CHECK (nutrition_market IS NULL OR nutrition_market IN ('en-GB', 'de-DE'));
  END IF;
END $$;

COMMENT ON COLUMN profiles.nutrition_market IS 'PER-246: the food market (en-GB, de-DE) for food search and Mealprint. NULL = never set. Not the app language.';

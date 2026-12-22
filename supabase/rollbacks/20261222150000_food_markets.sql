-- Rollback for 20261222150000_food_markets.sql (PER-246).
--
-- Roll back the core deploy FIRST: food reads and writes name
-- ingredients_analysis_tags, and profile reads name nutrition_market.
-- Dropping them loses the ingested verdicts (reload with the refresh workflow)
-- and any market people have chosen. Loaded German rows stay in `foods`.
DROP INDEX IF EXISTS foods_ingredients_analysis_tags_gin;
ALTER TABLE foods DROP COLUMN IF EXISTS ingredients_analysis_tags;
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_nutrition_market_check;
ALTER TABLE profiles DROP COLUMN IF EXISTS nutrition_market;

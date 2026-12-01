-- Rollback for 20261130101500_mealprint_result_cache.sql (PER-157).
--
-- ⚠ Roll back the core deploy FIRST: meal-suggest, plan-generate and
-- GET /nutrition/ai/mealprint/recent read and write this table. Dropping it
-- only forgets recent Mealprint results; the next request makes a fresh AI
-- call, as before PER-157. No other table refers to it.
DROP TABLE IF EXISTS mealprint_result_cache;

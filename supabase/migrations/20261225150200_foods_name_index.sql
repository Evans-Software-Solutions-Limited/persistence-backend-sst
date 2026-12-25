-- Food search by name scanned every row of `foods` (145,668 in production, 2.8 s
-- at worst). This serves `name ILIKE '%text%'` in FoodRepository.search from
-- three letters up; shorter searches have no trigram and still scan.
--
-- One statement, on purpose. `supabase db push` sends a file as one pipeline,
-- and CREATE INDEX CONCURRENTLY is only accepted as the first statement of one.
-- Alone in its file it works, and `foods` stays writable while it builds.
--
-- If the build is cut off it leaves an unusable index, which IF NOT EXISTS
-- would accept on the next run. The next migration repairs that.
--
-- Rollback for this and the next three: supabase/rollbacks/20261225150200_foods_search_indexes.sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS foods_name_trgm_idx
  ON public.foods USING gin (name gin_trgm_ops);

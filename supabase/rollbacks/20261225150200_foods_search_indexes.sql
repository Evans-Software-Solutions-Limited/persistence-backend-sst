-- Rollback for 20261225150200, 20261225150300, 20261225150400 and 20261225150500.
--
-- Food search goes back to scanning the table; no data or result changes. Run
-- outside a transaction, one statement at a time. Safe to re-run.
--
-- The four stay recorded as applied. Before deploying a revert of the files:
--   supabase migration repair --status reverted 20261225150200 20261225150300 20261225150400 20261225150500 --linked
-- To bring the indexes back later without that, use new timestamps.
DROP INDEX CONCURRENTLY IF EXISTS public.foods_name_trgm_idx;
DROP INDEX CONCURRENTLY IF EXISTS public.foods_created_by_idx;
-- Left by an interrupted repair, if any.
DROP INDEX CONCURRENTLY IF EXISTS public.foods_name_trgm_idx_ccnew;
DROP INDEX CONCURRENTLY IF EXISTS public.foods_name_trgm_idx_ccold;
DROP INDEX CONCURRENTLY IF EXISTS public.foods_created_by_idx_ccnew;
DROP INDEX CONCURRENTLY IF EXISTS public.foods_created_by_idx_ccold;

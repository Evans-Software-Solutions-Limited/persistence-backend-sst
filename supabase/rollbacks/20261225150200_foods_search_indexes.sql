-- Rollback for 20261225150200, 20261225150300, 20261225150400 and 20261225150500.
--
-- Food search goes back to scanning the table; no data or result changes. Run
-- outside a transaction, one statement at a time. Safe to re-run.
DROP INDEX CONCURRENTLY IF EXISTS public.foods_name_trgm_idx;
DROP INDEX CONCURRENTLY IF EXISTS public.foods_created_by_idx;

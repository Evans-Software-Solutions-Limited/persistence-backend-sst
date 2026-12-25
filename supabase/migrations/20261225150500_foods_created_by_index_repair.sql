-- Repairs the index from 20261225150400 if its build was interrupted. See
-- 20261225150300. A leftover would be called foods_created_by_idx_ccnew.
REINDEX INDEX CONCURRENTLY public.foods_created_by_idx;

-- Repairs the index from 20261225150400 if its build was interrupted. See
-- 20261225150300. Leftovers: foods_created_by_idx_ccnew or foods_created_by_idx_ccold.
REINDEX INDEX CONCURRENTLY public.foods_created_by_idx;

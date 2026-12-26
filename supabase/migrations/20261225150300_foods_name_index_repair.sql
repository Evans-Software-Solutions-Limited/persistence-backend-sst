-- Rebuilds the index from 20261225150200, so one left unusable by an interrupted
-- build ends up usable. On a good index it only costs a second build (about 3 s
-- for 392,000 foods on a laptop). Doesn't block writes. One statement, for the
-- same reason.
--
-- If this one is interrupted, run it again, then DROP INDEX CONCURRENTLY any
-- leftover foods_name_trgm_idx_ccnew or foods_name_trgm_idx_ccold (sometimes
-- numbered). A leftover slows every write to `foods`.
REINDEX INDEX CONCURRENTLY public.foods_name_trgm_idx;

-- A person's own foods (Mealprint), and the delete by owner when an account is
-- purged, scanned all of `foods`. Catalogue rows have no owner, so they are left
-- out and the index stays tiny. One statement: see 20261225150200.
CREATE INDEX CONCURRENTLY IF NOT EXISTS foods_created_by_idx
  ON public.foods (created_by) WHERE created_by IS NOT NULL;

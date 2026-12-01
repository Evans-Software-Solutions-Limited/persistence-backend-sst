-- Rollback for 20261129231500_client_ai_summary_cache.sql (PER-156).
--
-- ⚠ Roll back the core deploy FIRST: the summary read writes evidence_key and
-- confirmed_covers_date and claims leases. Every row keeps `summary` and the
-- PER-115 columns, so the previous core build and 1.2.0 bundles read cached
-- summaries unchanged.
DROP TABLE IF EXISTS client_ai_summary_claims;
ALTER TABLE client_ai_summaries DROP COLUMN IF EXISTS confirmed_covers_date;
ALTER TABLE client_ai_summaries DROP COLUMN IF EXISTS evidence_key;

-- Rollback for 20261224200000_app_minimum_versions.sql (PER-164).
--
-- Any minimum set by hand is lost. Core treats a missing table as blank rows,
-- so the order against the core deploy doesn't matter.
DROP TABLE IF EXISTS app_minimum_versions;

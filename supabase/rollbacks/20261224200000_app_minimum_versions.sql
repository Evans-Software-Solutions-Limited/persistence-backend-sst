-- Rollback for 20261224200000_app_minimum_versions.sql (PER-164).
--
-- Any minimum set by hand is lost. Core answers 1.1.3 for both
-- platforms when the table is missing, so the order against the core deploy
-- doesn't matter. The App Store check on production iPhones is off until then.
DROP TABLE IF EXISTS app_minimum_versions;

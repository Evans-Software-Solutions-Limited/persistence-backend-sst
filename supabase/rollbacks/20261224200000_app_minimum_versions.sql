-- Rollback for 20261224200000_app_minimum_versions.sql (PER-164).
--
-- Any minimum set by hand is lost. The order against the core deploy doesn't
-- matter: while the table is missing, core answers 1.1.3 for both platforms and
-- doesn't use the App Store check on production iPhones.
DROP TABLE IF EXISTS app_minimum_versions;

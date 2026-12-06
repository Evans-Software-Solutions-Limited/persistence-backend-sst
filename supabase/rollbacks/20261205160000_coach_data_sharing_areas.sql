-- Rollback for 20261205160000_coach_data_sharing_areas.sql (PER-212).
--
-- ⚠ Roll back the core deploy FIRST: invite accept, code redeem, the Coach
-- tab's sharing endpoint and every coach read use this table. Dropping it
-- forgets each athlete's per-area choice; the older code then shows coaches
-- everything the single consent named, and photos only through the PER-121
-- photo grant (still in data_sharing_consents). The `areas` snapshots on
-- data_sharing_consents are dropped with the column.
DROP TABLE IF EXISTS coach_data_sharing_areas;
ALTER TABLE data_sharing_consents DROP COLUMN IF EXISTS areas;

-- Rollback for 20261206120000_coach_resource_open_count.sql (PER-191).
--
-- Roll back the core deploy FIRST: the resource reads select this column.
-- The previous core build never reads it, so dropping it loses only the
-- open counts.
ALTER TABLE coach_resource_assignments DROP COLUMN IF EXISTS open_count;

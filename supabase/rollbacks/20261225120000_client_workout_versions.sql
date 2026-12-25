-- Rollback for 20261225120000_client_workout_versions.sql (PER-262).
--
-- Deploy a core without this change first: the new one reads these tables.
-- Clients keep the workouts they have: open workouts still point at their
-- copies. What is lost: which workouts are copies (so they show in the coach's
-- full workout list again, and new workouts in an ongoing programme use the
-- Library copy), the plans of finished workouts from before a change, and any
-- push still being held (its in-app notification stays).
DROP INDEX IF EXISTS notifications_push_held_idx;
ALTER TABLE notifications DROP COLUMN IF EXISTS push_held_until;
DROP TABLE IF EXISTS workout_revisions;
DROP TABLE IF EXISTS client_workouts;

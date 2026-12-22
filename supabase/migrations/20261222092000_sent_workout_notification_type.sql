-- One-phone partner workouts (PER-253; specs/34-train-together/design.md D18).
--
--   sent_workout — a workout a training partner logged for you (arrival and
--                  reminders), and what became of one you sent. `data.action`
--                  says which.
--
-- Standalone file: Postgres forbids using a newly added enum value in the
-- transaction that adds it (same precedent as
-- 20261210120100_coach_message_notification_type.sql).
--
-- Deploy order: this migration BEFORE the core deploy that writes the type.
-- Idempotent: ADD VALUE IF NOT EXISTS is a no-op on re-run.

ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'sent_workout';

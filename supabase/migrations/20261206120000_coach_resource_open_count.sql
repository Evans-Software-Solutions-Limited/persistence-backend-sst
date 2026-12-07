-- PER-191 — how many times a client opened a coach's resource.
--
-- The coach's client Resources tab on iPhone (canvas C3.7b) reads
-- "Opened 3 times". Until now an assignment kept only its first open
-- (`opened_at`).
--
--   * coach_resource_assignments.open_count integer — how many times the
--     client opened it. Each `POST /users/me/resources/:id/opened` adds one.
--     Rows already opened start at 1 (their first open is all we know).
--   * coach_resource_assignments.last_open_key text — the `Idempotency-Key`
--     of the last open counted. The phone's sync queue resends an open
--     with the same key after an ambiguous failure (a timeout after the
--     server committed); a repeat of the last key is not counted again.
--
-- Additive and idempotent: two columns, plus a backfill that only touches
-- opened rows still at 0. Re-running is a no-op. RLS and policies on the
-- table are unchanged.
-- Rollback: supabase/rollbacks/20261206120000_coach_resource_open_count.sql

ALTER TABLE coach_resource_assignments
  ADD COLUMN IF NOT EXISTS open_count integer NOT NULL DEFAULT 0;

UPDATE coach_resource_assignments
  SET open_count = 1
  WHERE opened_at IS NOT NULL AND open_count = 0;

ALTER TABLE coach_resource_assignments
  ADD COLUMN IF NOT EXISTS last_open_key text;

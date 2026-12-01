-- PER-157 — reuse a recent Mealprint result when nothing has changed
-- (Brad, 29 Nov: "Cache Mealprint results").
--
-- Cancelling during generation closes Mealprint, but an AI call can't be
-- stopped once sent, so the server still finishes it. This table keeps each
-- finished One meal (meal-suggest) and Whole day (plan-generate) result per
-- user, keyed on a hash of every input the call used:
--
--   * input_hash  — sha256 of the call's kind, the target, the preferences,
--                   the day's logged food (One meal only) and the request
--                   options. A newer result for the same hash replaces the
--                   row.
--   * state_hash  — the same hash without the request options. Reopening
--                   Mealprint shows the newest result only while this still
--                   matches (GET /nutrition/ai/mealprint/recent), at no cost.
--   * local_date  — the phone's day the result is for. A result is shown
--                   only on that day and for 3 hours (MEALPRINT_CACHE_TTL_MS).
--   * request     — the request options, so the phone can restore its screen.
--   * result      — the response's `data` object, exactly as first returned.
--
-- Read only on reopen: an explicit Generate always makes a fresh AI call
-- (Brad, 30 Nov).
--
-- One row per (user, kind, input hash): a newer result for the same inputs
-- replaces the older one. Rows past the window are pruned on write.
--
-- Additive and idempotent: one new table, nothing existing changes. Re-running
-- is a no-op. Rollback: supabase/rollbacks/20261130101500_mealprint_result_cache.sql
-- Service-role only (RLS on, no policies): read and written through the core
-- API, which filters every query by the caller's user id.

CREATE TABLE IF NOT EXISTS mealprint_result_cache (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('meal_suggest', 'plan_generate')),
  input_hash  text NOT NULL CHECK (char_length(input_hash) = 64),
  state_hash  text NOT NULL CHECK (char_length(state_hash) = 64),
  local_date  date NOT NULL,
  request     jsonb NOT NULL,
  result      jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS mealprint_result_cache_input_uq
  ON mealprint_result_cache (user_id, kind, input_hash);
CREATE INDEX IF NOT EXISTS mealprint_result_cache_recent_idx
  ON mealprint_result_cache (user_id, kind, local_date, created_at DESC);

ALTER TABLE mealprint_result_cache ENABLE ROW LEVEL SECURITY;

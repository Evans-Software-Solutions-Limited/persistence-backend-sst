-- PER-104: record what each AI call really cost.
--
-- `ai_usage_log` counted calls, and the budget priced each one from a per-call
-- estimate. These columns hold the provider, model, tokens and USD cost the API
-- reported, so spend follows the model that served the call.
--
-- All nullable: older rows, and calls that failed before the provider reported
-- usage, stay null and keep being priced from the estimate. `input_tokens`
-- counts every prompt token, cached ones included. `cost_usd` has 8 decimal
-- places because one Haiku 5.5 input token costs $0.0000001.
--
-- Apply before the PER-104 backend: its usage writes and budget check use these
-- columns. Rollback is in `supabase/rollbacks/`. Idempotent.

ALTER TABLE ai_usage_log
  ADD COLUMN IF NOT EXISTS provider      text,
  ADD COLUMN IF NOT EXISTS model         text,
  ADD COLUMN IF NOT EXISTS input_tokens  integer,
  ADD COLUMN IF NOT EXISTS output_tokens integer,
  ADD COLUMN IF NOT EXISTS cost_usd      numeric(12, 8);

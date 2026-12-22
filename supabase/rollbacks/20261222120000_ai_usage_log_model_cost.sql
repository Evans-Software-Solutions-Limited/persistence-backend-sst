-- Rollback for 20261222120000_ai_usage_log_model_cost.sql.
--
-- Roll the PER-104 backend back FIRST: its usage writes and budget check use
-- these columns. Recorded costs are lost; the older backend prices every row
-- from the per-call estimate, as before. Safe to re-run.

ALTER TABLE ai_usage_log
  DROP COLUMN IF EXISTS provider,
  DROP COLUMN IF EXISTS model,
  DROP COLUMN IF EXISTS input_tokens,
  DROP COLUMN IF EXISTS output_tokens,
  DROP COLUMN IF EXISTS cost_usd;

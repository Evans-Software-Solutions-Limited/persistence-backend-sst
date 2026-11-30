-- PER-156 — the AI weekly summary as a shared server cache, generated on read.
--
-- Brad, 29 Nov: one cached summary per coach–client relationship, so every
-- device shows the same one and AI tokens aren't spent twice; several devices
-- reading at once must cause only one AI call.
--
--   * client_ai_summaries.evidence_key text — a hash of the evidence the
--     summary was made from. The read reuses the latest row while the current
--     evidence hashes the same. Null on older rows (always treated as stale).
--   * client_ai_summaries.confirmed_covers_date date — the concluded
--     client-local day on which a read last checked the evidence and kept the
--     row. The client-detail aggregate shows a cached summary only while the
--     read would serve it without new evidence; this lets it keep showing a
--     re-confirmed row for the rest of that day, so 1.2.0 phones (which POST
--     whenever the aggregate's summary is null) don't POST on every open.
--   * client_ai_summary_claims — one short lease per (trainer, client). A read
--     that has to generate claims it first; only the holder calls the AI.
--     Others serve the cached summary, or wait for the holder's row. A lease
--     that is never released (a frozen Lambda) simply expires.
--
-- The once-a-day cap stays the existing UNIQUE(trainer, client, covers_date):
-- a new generation is a new row for the concluded client-local day.
--
-- Additive and idempotent: two nullable columns, no default, no backfill, and
-- one new backend-only table. Re-running is a no-op.
-- Rollback: supabase/rollbacks/20261129231500_client_ai_summary_cache.sql

ALTER TABLE client_ai_summaries ADD COLUMN IF NOT EXISTS evidence_key text NULL;
ALTER TABLE client_ai_summaries ADD COLUMN IF NOT EXISTS confirmed_covers_date date NULL;

CREATE TABLE IF NOT EXISTS client_ai_summary_claims (
  trainer_id    uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  client_id     uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  claim_token   uuid NOT NULL,
  claimed_until timestamptz NOT NULL,
  PRIMARY KEY (trainer_id, client_id)
);

-- Backend-only, like client_ai_summaries: RLS on with no policies closes it to
-- PostgREST; the SST API reaches it through the RLS-bypassing pooler.
ALTER TABLE client_ai_summary_claims ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE client_ai_summary_claims IS 'PER-156: short per-(trainer,client) lease so only one request generates the coach AI weekly summary at a time. Backend-only: RLS on, no policies.';

-- PER-212 — the athlete chooses what each coach can see, per area (canvas
-- C11j; Brad's decisions, 5 Dec 2026).
--
-- Two pieces:
--
--   1. `coach_data_sharing_areas` — the CURRENT choice, one row per
--      coach–client relationship: workouts (Workouts and records), food (Food
--      and calories), body (Weight and body), habits (Habits and steps: goals,
--      habits and steps), photos (Progress photos) and sleep (Sleep and heart
--      data). Written on invite accept, code redeem and personal-code redeem,
--      changed by the athlete from their Coach tab, deleted when coaching
--      ends (so a new coaching cycle chooses again). Every coach read checks
--      it.
--   2. `data_sharing_consents.areas` — a jsonb snapshot of the choice on each
--      grant row, so the append-only log (spec 28) records which areas each
--      consent covered.
--
-- Backfill (Brad, 5 Dec: no active clients that matter, no prompt to ask them
-- again): every active or pending relationship gets workouts, food, body and
-- habits ON, sleep OFF, and photos ON only where the PER-121 photo grant is
-- in force for the current coaching cycle (a `photo_sharing_prompt` grant
-- since `activated_at` with no later withdrawal). AI coach relationships never
-- get photos (Brad, 20 Nov 2026).
--
-- Idempotent: CREATE TABLE/INDEX IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, a
-- guarded named CHECK, and the backfill inserts with ON CONFLICT DO NOTHING
-- (a re-run never overwrites a choice made since). Rollback:
-- supabase/rollbacks/20261205160000_coach_data_sharing_areas.sql
-- Service-role only (RLS on, no policies): read and written through the core
-- API, which scopes every query to the caller.

CREATE TABLE IF NOT EXISTS coach_data_sharing_areas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  relationship_id  uuid NOT NULL REFERENCES pt_client_relationships(id) ON DELETE CASCADE,
  trainer_id       uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  client_id        uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  workouts         boolean NOT NULL DEFAULT false,
  food             boolean NOT NULL DEFAULT false,
  body             boolean NOT NULL DEFAULT false,
  habits           boolean NOT NULL DEFAULT false,
  photos           boolean NOT NULL DEFAULT false,
  sleep            boolean NOT NULL DEFAULT false,
  source           text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coach_data_sharing_areas_source_check'
  ) THEN
    ALTER TABLE coach_data_sharing_areas
      ADD CONSTRAINT coach_data_sharing_areas_source_check
      CHECK (source IN ('invite', 'legacy', 'backfill', 'client_update'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS coach_data_sharing_areas_relationship_uq
  ON coach_data_sharing_areas (relationship_id);
CREATE INDEX IF NOT EXISTS coach_data_sharing_areas_client_idx
  ON coach_data_sharing_areas (client_id);
CREATE INDEX IF NOT EXISTS coach_data_sharing_areas_trainer_idx
  ON coach_data_sharing_areas (trainer_id);

ALTER TABLE coach_data_sharing_areas ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE coach_data_sharing_areas IS 'PER-212: what an athlete lets one coach see, per area (C11j). One row per relationship; deleted when coaching ends. Backend-only: RLS on, no policies.';

ALTER TABLE data_sharing_consents
  ADD COLUMN IF NOT EXISTS areas jsonb;

-- ── Backfill ────────────────────────────────────────────────────────────────

INSERT INTO coach_data_sharing_areas
  (relationship_id, trainer_id, client_id,
   workouts, food, body, habits, photos, sleep, source)
SELECT
  r.id, r.trainer_id, r.client_id,
  true, true, true, true,
  (
    NOT COALESCE(r.is_ai_trainer, false)
    AND EXISTS (
      SELECT 1
      FROM data_sharing_consents g
      WHERE g.trainer_id = r.trainer_id
        AND g.client_id = r.client_id
        AND g.action = 'grant'
        AND g.source = 'photo_sharing_prompt'
        AND (r.activated_at IS NULL OR g.created_at >= r.activated_at)
        AND NOT EXISTS (
          SELECT 1
          FROM data_sharing_consents w
          WHERE w.trainer_id = g.trainer_id
            AND w.client_id = g.client_id
            AND w.action = 'withdraw'
            AND w.created_at > g.created_at
        )
    )
  ),
  false,
  'backfill'
FROM pt_client_relationships r
WHERE r.status IN ('active', 'pending')
ON CONFLICT (relationship_id) DO NOTHING;

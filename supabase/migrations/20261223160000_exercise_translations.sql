-- PER-246 (localisation) — the exercise library in other languages.
--
-- English stays in `exercises`, and its name stays the identifier: seeds,
-- records and searches all rely on it. A missing row or field reads as English,
-- so an empty table changes nothing.
--
-- Filled by packages/seed from data/exercises.<language>.json. Only library
-- exercises have rows; a person's own exercises are never translated here.
-- Server-only: RLS on, no client grants.
--
-- Additive and idempotent. A new language needs the CHECK and its own CASE
-- branch in search_vector.
-- Rollback: supabase/rollbacks/20261223160000_exercise_translations.sql

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS exercise_translations (
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  language text NOT NULL,
  name text NOT NULL,
  description text,
  instructions text,
  accessibility_modifications text,
  -- Hash of the English this was made from (packages/seed/src/translate).
  source_hash text NOT NULL,
  status text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Same weights as exercises.search_vector.
  search_vector tsvector GENERATED ALWAYS AS (
    CASE language
      WHEN 'de' THEN
        setweight(to_tsvector('german', coalesce(name, '')), 'A') ||
        setweight(to_tsvector('german', coalesce(description, '')), 'B') ||
        setweight(to_tsvector('german', coalesce(instructions, '')), 'C')
    END
  ) STORED,
  PRIMARY KEY (exercise_id, language),
  CONSTRAINT exercise_translations_language_check CHECK (language IN ('de')),
  CONSTRAINT exercise_translations_status_check
    CHECK (status IN ('machine', 'reviewed'))
);

CREATE INDEX IF NOT EXISTS exercise_translations_search_vector_idx
  ON exercise_translations USING gin (search_vector);
CREATE INDEX IF NOT EXISTS exercise_translations_name_trgm_idx
  ON exercise_translations USING gin (name gin_trgm_ops);

ALTER TABLE exercise_translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE exercise_translations FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE exercise_translations IS 'PER-246: library exercises in other languages. A missing row or field reads as English.';

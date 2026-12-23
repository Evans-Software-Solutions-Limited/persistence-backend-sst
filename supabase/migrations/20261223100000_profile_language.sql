-- PER-246 (localisation) — the language a person uses Persistence in.
--
-- NOT NULL DEFAULT 'en', so everyone who already has an account stays in
-- English until they choose a language, and so does anyone on an installed app
-- version that doesn't know the setting. The server writes notifications and
-- emails in this language, so it always needs an answer.
--
-- Separate from nutrition_market: a German speaker in the UK shops in UK
-- supermarkets. Values must match SUPPORTED_LANGUAGES in
-- packages/i18n/src/languages.ts.
--
-- Additive and idempotent: a constant default doesn't rewrite the table, and a
-- second run leaves chosen languages alone.
-- Rollback: supabase/rollbacks/20261223100000_profile_language.sql

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_language_check'
      AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles
      ADD CONSTRAINT profiles_language_check
      CHECK (language IN ('en', 'de'));
  END IF;
END $$;

COMMENT ON COLUMN profiles.language IS 'PER-246: the language the person uses the product in (en, de). Not the food market.';

-- PER-246 (localisation) — the language a person uses Persistence in.
--
-- NULL means never set, as with nutrition_market: the app can default it from
-- the device once and save it (L1), and anything the server writes meanwhile
-- is in English. So every existing account is NULL and nothing changes for it.
--
-- Separate from nutrition_market: a German speaker in the UK shops in UK
-- supermarkets. Values must match SUPPORTED_LANGUAGES in
-- packages/i18n/src/languages.ts.
--
-- Additive and idempotent: a nullable column doesn't rewrite the table, and a
-- second run leaves saved languages alone.
-- Rollback: supabase/rollbacks/20261223100000_profile_language.sql

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS language text;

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

COMMENT ON COLUMN profiles.language IS 'PER-246: the language the person uses the product in (en, de). NULL = never set, read as English. Not the food market.';

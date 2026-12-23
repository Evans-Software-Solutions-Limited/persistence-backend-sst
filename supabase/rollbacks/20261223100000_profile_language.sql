-- Rollback for 20261223100000_profile_language.sql (PER-246).
--
-- Roll back the core deploy FIRST: profile reads name `language`. Dropping it
-- loses the languages people have chosen.
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_language_check;
ALTER TABLE profiles DROP COLUMN IF EXISTS language;

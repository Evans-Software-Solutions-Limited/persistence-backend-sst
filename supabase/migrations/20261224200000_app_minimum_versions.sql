-- PER-164: the oldest app version each platform may still run, set by hand in
-- Supabase's table editor. The server picks a change up within about a minute;
-- no deploy is needed.
--
-- A blank version (NULL, or the empty text the table editor can leave behind)
-- means the server decides: see the column comment. The format check matches
-- `isAppVersion` in core appPolicy/versions.ts, so a typo is refused on save.
--
-- Server-only: RLS on, no client grants. Additive and idempotent: running it
-- again keeps whatever has been set. Rollback:
-- supabase/rollbacks/20261224200000_app_minimum_versions.sql

CREATE TABLE IF NOT EXISTS app_minimum_versions (
  platform text PRIMARY KEY,
  minimum_version text,
  CONSTRAINT app_minimum_versions_platform_check
    CHECK (platform IN ('ios', 'android')),
  CONSTRAINT app_minimum_versions_format_check
    CHECK (
      minimum_version = ''
      OR minimum_version ~ '^(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})$'
    )
);

INSERT INTO app_minimum_versions (platform, minimum_version)
  VALUES ('ios', NULL), ('android', NULL)
  ON CONFLICT (platform) DO NOTHING;

ALTER TABLE app_minimum_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app_minimum_versions FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE app_minimum_versions IS 'PER-164: the oldest app version people may still use. Anyone on an older one is asked to update. Edit minimum_version here; it applies within about a minute.';
COMMENT ON COLUMN app_minimum_versions.platform IS 'ios or android. One row each.';
COMMENT ON COLUMN app_minimum_versions.minimum_version IS 'Like 1.4.1. Blank (NULL) = decided by the server: on production iPhones, the App Store version once it has been out for 24 hours; everywhere else, 1.1.3. A version here replaces that, even a lower one, until it is cleared.';

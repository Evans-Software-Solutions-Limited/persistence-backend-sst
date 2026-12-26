import { sql } from "drizzle-orm";
import { check, pgTable, text } from "drizzle-orm/pg-core";

/**
 * The oldest app version each platform may still run (PER-164), set by hand in
 * Supabase. Blank = the server decides. Read it through core
 * `appPolicy/setMinimums.ts`. Migration: 20261224200000_app_minimum_versions.sql.
 */
export const appMinimumVersions = pgTable(
  "app_minimum_versions",
  {
    platform: text("platform").$type<"ios" | "android">().primaryKey(),
    minimumVersion: text("minimum_version"),
  },
  (t) => [
    check(
      "app_minimum_versions_platform_check",
      sql`${t.platform} IN ('ios', 'android')`,
    ),
    check(
      "app_minimum_versions_format_check",
      sql`${t.minimumVersion} = '' OR ${t.minimumVersion} ~ '^(0|[1-9][0-9]{0,4})\\.(0|[1-9][0-9]{0,4})\\.(0|[1-9][0-9]{0,4})$'`,
    ),
  ],
);

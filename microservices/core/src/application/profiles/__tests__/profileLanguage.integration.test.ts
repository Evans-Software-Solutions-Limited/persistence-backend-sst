/**
 * PER-246 — profiles.language on a real Postgres (PGlite), running the shipped
 * migration and rollback files.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { SUPPORTED_LANGUAGES } from "@persistence/i18n";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const sql = (dir: "migrations" | "rollbacks") =>
  readFileSync(
    new URL(
      `../../../../../../supabase/${dir}/20261223100000_profile_language.sql`,
      import.meta.url,
    ),
    "utf8",
  );
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

let pg: PGlite;
const languages = async () =>
  (
    await pg.query<{ language: string }>(
      "SELECT language FROM profiles ORDER BY id",
    )
  ).rows.map((r) => r.language);
const choose = (id: string, language: string | null) =>
  pg.query("UPDATE profiles SET language = $1 WHERE id = $2", [language, id]);

beforeAll(async () => {
  pg = await PGlite.create();
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await pg.exec(`
    CREATE TABLE profiles (id uuid PRIMARY KEY, full_name text);
    INSERT INTO profiles (id) VALUES ('${A}'), ('${B}');
  `);
  await pg.exec(sql("migrations"));
});

describe("20261223100000_profile_language", () => {
  it("keeps existing accounts in English, and new ones that don't say", async () => {
    expect(await languages()).toEqual(["en", "en"]);
    await pg.query(
      "INSERT INTO profiles (id) VALUES ('00000000-0000-4000-8000-00000000000c')",
    );
    expect(await languages()).toEqual(["en", "en", "en"]);
  });

  it("leaves chosen languages alone when it runs again", async () => {
    await choose(B, "de");
    await pg.exec(sql("migrations"));
    expect(await languages()).toEqual(["en", "de"]);
  });

  it("accepts exactly the supported languages", async () => {
    for (const language of SUPPORTED_LANGUAGES) await choose(A, language);
    await expect(choose(A, "fr")).rejects.toThrow(/profiles_language_check/);
    await expect(choose(A, null)).rejects.toThrow(/not-null/);
  });

  it("rolls back, twice, and applies again", async () => {
    await pg.exec(sql("rollbacks"));
    await pg.exec(sql("rollbacks"));
    await expect(languages()).rejects.toThrow(/language/);
    await pg.exec(sql("migrations"));
    expect(await languages()).toEqual(["en", "en"]);
  });
});

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import type { Db } from "@persistence/db";
import * as schema from "@persistence/db/schema";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sourceHash, type CatalogueRow } from "../../translate/source";
import { SYSTEM_USER_ID } from "../ensureSystemUser";
import {
  loadTranslations,
  readTranslations,
  type TranslationEntry,
} from "../exerciseTranslations";

const row = (
  name: string,
  description: string | null = null,
): CatalogueRow => ({
  name,
  description,
  instructions: null,
  category: "strength",
  difficultyLevel: "beginner",
  primaryMuscles: [],
  secondaryMuscles: [],
  equipmentRequired: [],
});
const bench = row("Bench Press", "Press the bar.");
const squat = row("Back Squat");
const catalogue = [bench, squat];
const german = (
  english: CatalogueRow,
  name: string,
  more: Partial<TranslationEntry> = {},
): TranslationEntry => ({
  key: english.name,
  name,
  description: null,
  instructions: null,
  accessibility_modifications: null,
  source_hash: sourceHash(english),
  status: "machine",
  ...more,
});

const sqlFile = (dir: "migrations" | "rollbacks") =>
  readFileSync(
    new URL(
      `../../../../../supabase/${dir}/20261223160000_exercise_translations.sql`,
      import.meta.url,
    ),
    "utf8",
  );
const OWN = "11111111-1111-1111-1111-111111111111";
let pg: PGlite;
let db: Pick<Db, "transaction">;

beforeAll(async () => {
  pg = await PGlite.create({ extensions: { pg_trgm } });
  await pg.exec(`
    create role anon; create role authenticated;
    create table exercises (
      id uuid primary key default gen_random_uuid(), name text not null, created_by uuid
    );
    insert into exercises (name, created_by) values
      ('Bench Press', '${SYSTEM_USER_ID}'), ('Back Squat', '${SYSTEM_USER_ID}'),
      ('Bench Press', '${OWN}');`);
  // Twice, as a repeated deploy would.
  await pg.exec(sqlFile("migrations"));
  await pg.exec(sqlFile("migrations"));
  db = drizzle(pg, { schema }) as unknown as Pick<Db, "transaction">;
});
beforeEach(() => pg.exec("delete from exercise_translations"));
afterAll(() => pg.close());

const saved = async () =>
  (
    await pg.query<Record<string, string | null>>(
      `select e.name as key, e.created_by, t.name, t.description, t.status
       from exercise_translations t join exercises e on e.id = t.exercise_id
       order by e.name`,
    )
  ).rows;
const load = (entries: TranslationEntry[], english = catalogue) =>
  loadTranslations(db, "de", entries, english);

describe("loadTranslations", () => {
  it("saves German for library exercises only, and again without copies", async () => {
    const entries = [
      german(bench, "Bankdrücken", { description: "Drück die Stange." }),
    ];
    await load(entries);
    expect(await load(entries)).toEqual({
      saved: 1,
      removed: 0,
      stale: [],
      unknown: [],
    });
    expect(await saved()).toEqual([
      {
        key: "Bench Press",
        created_by: SYSTEM_USER_ID,
        name: "Bankdrücken",
        description: "Drück die Stange.",
        status: "machine",
      },
    ]);
  });

  it("updates wording and review status", async () => {
    await load([german(bench, "Bankdruck")]);
    await load([german(bench, "Bankdrücken", { status: "reviewed" })]);
    expect(await saved()).toMatchObject([
      { name: "Bankdrücken", status: "reviewed" },
    ]);
  });

  it("goes back to English when the English has changed", async () => {
    const entries = [german(bench, "Bankdrücken"), german(squat, "Kniebeuge")];
    await load(entries);
    const result = await load(entries, [
      row("Bench Press", "Press the bar slowly."),
      squat,
    ]);
    expect(result).toEqual({
      saved: 1,
      removed: 1,
      stale: ["Bench Press"],
      unknown: [],
    });
    expect((await saved()).map((r) => r.name)).toEqual(["Kniebeuge"]);
  });

  it("reports a name the library doesn't have", async () => {
    const result = await load([german(row("Moon Walk"), "Mondgang")]);
    expect(result).toMatchObject({ saved: 0, unknown: ["Moon Walk"] });
  });

  it("stores blank text as nothing, so it reads as English", async () => {
    await load([german(bench, " Bankdrücken ", { description: "  " })]);
    expect(await saved()).toMatchObject([
      { name: "Bankdrücken", description: null },
    ]);
  });

  it("leaves everything in English for an empty file", async () => {
    expect(await load([])).toMatchObject({ saved: 0, removed: 0 });
    expect(await saved()).toEqual([]);
  });
});

describe("readTranslations", () => {
  const file = (content: string) => {
    const path = join(mkdtempSync(join(tmpdir(), "de-")), "exercises.de.json");
    writeFileSync(path, content);
    return pathToFileURL(path);
  };

  it("is null when there is no file", () => {
    expect(
      readTranslations(new URL("./none.json", import.meta.url)),
    ).toBeNull();
  });
  it("reads the kit's rows", () => {
    const entries = [german(bench, "Bankdrücken")];
    expect(readTranslations(file(JSON.stringify(entries)))).toEqual(entries);
  });
  it.each([
    ["not a list", {}, /not a list/],
    ["no German name", [german(bench, " ")], /bad row/],
    [
      "an unknown status",
      [{ ...german(bench, "Bankdrücken"), status: "draft" }],
      /bad row/,
    ],
    [
      "a name twice",
      [german(bench, "Bankdrücken"), german(bench, "Drücken")],
      /twice/,
    ],
  ])("refuses %s", (_, content, message) => {
    expect(() => readTranslations(file(JSON.stringify(content)))).toThrow(
      message,
    );
  });
});

it("rolls back, twice, and comes back", async () => {
  await pg.exec(sqlFile("rollbacks"));
  await pg.exec(sqlFile("rollbacks"));
  const { rows } = await pg.query(
    "select to_regclass('exercise_translations') as t",
  );
  expect(rows).toEqual([{ t: null }]);
  await pg.exec(sqlFile("migrations"));
});

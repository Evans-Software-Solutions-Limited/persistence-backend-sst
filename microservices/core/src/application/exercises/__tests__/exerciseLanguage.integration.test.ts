import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import * as schema from "@persistence/db/schema";
import { is, SQL } from "drizzle-orm";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import Elysia from "elysia";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * PER-246: the exercise reads in German, on a real Postgres with the shipped
 * migrations. Only the sign-in is stubbed (the bearer token is the user id).
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import { SYSTEM_USER_ID } from "../../repositories/exerciseRepository";
import { exercisesGetHandler } from "../get/exercisesGetHandler";
import { exercisesListHandler } from "../list/exercisesListHandler";
import { exercisesSearchHandler } from "../search/exercisesSearchHandler";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const dialect = new PgDialect();
const ddl = (table: PgTable) => {
  const { name, columns } = getTableConfig(table);
  return `create table "${name}" (${columns
    .map((c) => {
      const type = c.enumValues?.length ? "text" : c.getSQLType();
      const initial =
        c.hasDefault && is(c.default, SQL)
          ? ` default ${dialect.sqlToQuery(c.default).sql}`
          : "";
      return `"${c.name}" ${type}${c.primary ? " primary key" : ""}${initial}`;
    })
    .join(",")});`;
};
const migration = (file: string) =>
  readFileSync(
    new URL(
      `../../../../../../supabase/migrations/${file}.sql`,
      import.meta.url,
    ),
    "utf8",
  );

const anna = randomUUID();
const ben = randomUUID();
const id = {
  bench: randomUUID(),
  squat: randomUUID(),
  plank: randomUUID(),
  annas: randomUUID(),
};
let pg: PGlite;
const app = new Elysia()
  .use(exercisesListHandler)
  .use(exercisesSearchHandler)
  .use(exercisesGetHandler);

type Row = Record<string, unknown> & { id: string; name: string };
async function get(path: string, user = anna) {
  const response = await app.handle(
    new Request(`http://localhost${path}`, {
      headers: { authorization: `Bearer ${user}` },
    }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { data: unknown },
  };
}
async function page(path: string, user = anna) {
  const { data: rows, meta } = (await get(path, user)).body.data as {
    data: Row[];
    meta: { total: number };
  };
  return { rows, total: meta.total };
}
const names = async (path: string, user = anna) =>
  (await page(path, user)).rows.map((row) => row.name).sort();

beforeAll(async () => {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  pg = await PGlite.create({ extensions: { pg_trgm } });
  await pg.exec("create role anon; create role authenticated;");
  for (const table of [
    schema.exercises,
    schema.workoutExercises,
    schema.programWorkouts,
    schema.programAssignments,
    schema.workoutAssignments,
    schema.workoutSessions,
    schema.sessionExercises,
    schema.ptClientRelationships,
  ])
    await pg.exec(ddl(table));
  await pg.exec(migration("20260514120000_exercise_fts"));
  await pg.exec(migration("20261223160000_exercise_translations"));
  await pg.exec(`
    insert into exercises (id, name, description, instructions, created_by) values
      ('${id.bench}', 'Bench Press', 'A chest exercise.', 'Lower the bar.', '${SYSTEM_USER_ID}'),
      ('${id.squat}', 'Back Squat', 'A leg exercise.', null, '${SYSTEM_USER_ID}'),
      ('${id.plank}', 'Plank', 'Hold still.', null, '${SYSTEM_USER_ID}'),
      ('${id.annas}', 'Annas Curl', null, null, '${anna}');
    insert into exercise_translations
      (exercise_id, language, name, description, source_hash, status) values
      ('${id.bench}', 'de', 'Bankdrücken', 'Eine Übung für die Brust.', 'x', 'machine'),
      ('${id.squat}', 'de', 'Kniebeuge mit Langhantel', null, 'x', 'reviewed');`);
  holder.db = drizzle(pg, { schema });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await pg.close();
});

describe("reading exercises", () => {
  it("gives German with the English name beside it, and English for the rest", async () => {
    expect(
      (await get(`/exercises/${id.bench}?lang=de`)).body.data,
    ).toMatchObject({
      id: id.bench,
      name: "Bankdrücken",
      nameEn: "Bench Press",
      description: "Eine Übung für die Brust.",
      instructions: "Lower the bar.",
    });
    expect(await names("/exercises?lang=de")).toEqual([
      "Annas Curl",
      "Bankdrücken",
      "Kniebeuge mit Langhantel",
      "Plank",
    ]);
  });

  it.each(["", undefined])(
    "answers in English while German is hidden (setting: %j)",
    async (setting) => {
      const read = (lang: string) =>
        Promise.all(
          [
            `/exercises/${id.bench}?`,
            "/exercises?",
            "/exercises/search?q=Bankdrücken&",
            "/exercises/search?q=bench&",
          ].map(async (path) => (await get(`${path}lang=${lang}`)).body),
        );
      vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", setting);
      try {
        const german = await read("de");
        expect(german).toEqual(await read("en"));
        expect(JSON.stringify(german)).not.toContain("Bankdrücken");
      } finally {
        vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
      }
    },
  );

  it("changes nothing for an app that sends no language", async () => {
    const plain = (await get(`/exercises/${id.bench}`)).body.data;
    expect(plain).toMatchObject({ name: "Bench Press" });
    expect(plain).not.toHaveProperty("nameEn");
    expect((await get(`/exercises/${id.bench}?lang=en`)).body.data).toEqual(
      plain,
    );
    expect(await names("/exercises")).toContain("Back Squat");
    expect((await page("/exercises?q=Kniebeuge")).total).toBe(0);
  });

  it("refuses a language it doesn't have", async () => {
    for (const path of [
      "/exercises?lang=fr",
      `/exercises/${id.bench}?lang=fr`,
      "/exercises/search?q=bench&lang=fr",
    ])
      expect((await get(path)).status).toBe(422);
  });

  it.each(["de", "en"])(
    "pages through every exercise once (%s)",
    async (lang) => {
      const seen: string[] = [];
      for (const offset of [0, 1, 2, 3])
        seen.push(
          ...(
            await page(`/exercises?lang=${lang}&limit=1&offset=${offset}`)
          ).rows.map((row) => row.id),
        );
      expect(seen.sort()).toEqual(Object.values(id).sort());
    },
  );
});

describe("searching", () => {
  it.each([
    ["/exercises/search?lang=de&q=Bankdr%C3%BCcken", "Bankdrücken"],
    ["/exercises/search?lang=de&q=bankdr", "Bankdrücken"],
    // Without the umlaut, and misspelt.
    ["/exercises/search?lang=de&q=Bankdrucken", "Bankdrücken"],
    ["/exercises/search?lang=de&q=Bankdr%C3%BCken", "Bankdrücken"],
    ["/exercises/search?lang=de&q=bench", "Bankdrücken"],
    ["/exercises/search?lang=de&q=Brust", "Bankdrücken"],
    ["/exercises/search?lang=de&q=back%20squat", "Kniebeuge mit Langhantel"],
    ["/exercises/search?lang=de&q=Plank", "Plank"],
    ["/exercises?lang=de&q=beuge", "Kniebeuge mit Langhantel"],
    ["/exercises?lang=de&q=squat", "Kniebeuge mit Langhantel"],
  ])("%s finds %s once", async (path, name) => {
    const { rows, total } = await page(path);
    expect(rows.map((row) => row.name)).toEqual([name]);
    expect(total).toBe(1);
  });

  it("puts the closest name first", async () => {
    const { rows } = await page("/exercises/search?lang=de&q=exercise");
    expect(rows.map((row) => row.nameEn).sort()).toEqual([
      "Back Squat",
      "Bench Press",
    ]);
    await pg.exec(
      `update exercise_translations set description = 'Wie Bankdrücken.' where exercise_id = '${id.squat}'`,
    );
    const ranked = await page("/exercises/search?lang=de&q=Bankdr%C3%BCcken");
    expect(ranked.rows.map((row) => row.name)).toEqual([
      "Bankdrücken",
      "Kniebeuge mit Langhantel",
    ]);
  });

  it("copes with punctuation only", async () => {
    expect((await page("/exercises/search?lang=de&q=%3F%3F")).total).toBe(0);
  });
});

it("never shows one person's own exercise to another", async () => {
  expect(await names("/exercises?lang=de", ben)).not.toContain("Annas Curl");
  expect(await names("/exercises/search?lang=de&q=Annas", ben)).toEqual([]);
  expect((await get(`/exercises/${id.annas}?lang=de`, ben)).status).toBe(404);
  expect((await get(`/exercises/${id.annas}?lang=de`)).status).toBe(200);
});

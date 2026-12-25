import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@persistence/db/schema";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The real food search, on the real `foods` table, with and without the
 * indexes: it uses them, and finds the same foods in the same order.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { FoodRepository } from "../foodRepository";

const sqlFile = (kind: "migrations" | "rollbacks", name: string) =>
  readFileSync(
    new URL(`../../../../../../supabase/${kind}/${name}.sql`, import.meta.url),
    "utf8",
  );
const TABLE = [
  "20260621120000_m9_nutrition_schema",
  "20260714120000_foods_serving_quantity",
  "20260803120000_foods_mealprint_tags",
  "20260807185359_off_energy_trust_boundary",
  "20261222150000_food_markets",
];
const NAME = "20261225150200_foods_name_index";
const NAME_REPAIR = "20261225150300_foods_name_index_repair";
const OWNER = "20261225150400_foods_created_by_index";
const OWNER_REPAIR = "20261225150500_foods_created_by_index_repair";
const INDEXES = [NAME, NAME_REPAIR, OWNER, OWNER_REPAIR];
const ANA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";

let pg: PGlite;
const ran: { query: string; params: unknown[] }[] = [];

const migrate = async (names: string[]) => {
  for (const name of names) await pg.exec(sqlFile("migrations", name));
};
/** One statement at a time, as the file asks. */
const rollBack = async () => {
  const text = sqlFile("rollbacks", "20261225150200_foods_search_indexes");
  for (const statement of text.replace(/^--.*$/gm, "").split(";"))
    if (statement.trim()) await pg.exec(statement);
};
const indexes = async () =>
  (
    await pg.query<{ name: string; usable: boolean }>(
      `select indexrelid::regclass::text as name, indisvalid as usable from pg_index
       where indexrelid::regclass::text in ('foods_name_trgm_idx', 'foods_created_by_idx') order by 1`,
    )
  ).rows;
const USABLE = [
  { name: "foods_created_by_idx", usable: true },
  { name: "foods_name_trgm_idx", usable: true },
];

async function planOf(query: string, params: unknown[]): Promise<string> {
  const { rows } = await pg.query<{ "QUERY PLAN": string }>(
    `explain ${query}`,
    params,
  );
  return rows.map((r) => r["QUERY PLAN"]).join("\n");
}

const search = (text: string, limit?: number) =>
  new FoodRepository().search(text, ANA, "en-GB", limit);

beforeAll(async () => {
  pg = await PGlite.create({ extensions: { pg_trgm } });
  await pg.exec(`create extension pg_trgm;
    create table profiles (id uuid primary key);
    insert into profiles values ('${ANA}'), ('${BEN}');`);
  await migrate(TABLE);
  // Each name differs in time, so there is one right order.
  await pg.exec(`
    insert into foods (name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source, locale_tags, created_at, nutrition_data_valid)
    select (array['Whole Milk', 'Rye Bread', 'Oat Bar', 'Apple Juice', 'Plain Rice', 'Tomato Soup', 'Tuna Tin', 'Green Tea'])[1 + i % 8] || ' ' || md5(i::text),
      50, 1, 1, 1, 100, 'g', 'openfoodfacts',
      array[case when i % 3 = 0 then 'en:germany' else 'en:united-kingdom' end],
      timestamptz '2026-01-01' + i * interval '1 second', i % 40 <> 0
    from generate_series(1, 20000) i;
    insert into foods (name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source, locale_tags, created_at)
    values ('Quarkspeise', 50, 1, 1, 1, 100, 'g', 'openfoodfacts', array['en:germany'], '2026-01-02');
    insert into foods (name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source, created_by, created_at)
    values ('My milk', 1, 1, 1, 1, 100, 'g', 'user', '${ANA}', '2025-01-01'),
           ('Ben''s milk', 1, 1, 1, 1, 100, 'g', 'user', '${BEN}', '2027-01-01');
    analyze foods;`);
  holder.db = drizzle(pg, {
    schema,
    logger: { logQuery: (query, params) => ran.push({ query, params }) },
  });
});

afterAll(async () => {
  await pg.close();
});

describe("food search indexes", () => {
  it("find the same foods in the same order, whatever is typed", async () => {
    const TYPED = [
      "milk", "MILK", "whole milk", "Quark", "nothing like it",
      "mil", "mi", "m", "", "%", "l_ M", "\\", "a5c",
    ]; // prettier-ignore
    const found = async () => {
      const names: Record<string, string[]> = {};
      for (const text of TYPED)
        names[text] = (await search(text)).map((f) => f.name);
      return names;
    };
    const before = await found();
    expect(before.milk![0]).toBe("My milk");
    expect(before.milk).toHaveLength(50);
    expect(before.milk).not.toContain("Ben's milk");
    // Sold in Germany only: the second search finds it.
    expect(before.Quark).toEqual(["Quarkspeise"]);

    await migrate(INDEXES);
    await pg.exec("analyze foods");
    expect(await indexes()).toEqual(USABLE);
    expect(await found()).toEqual(before);
  });

  it("are used by both searches, from three letters", async () => {
    ran.length = 0;
    await search("Quark");
    expect(ran).toHaveLength(2);
    for (const { query, params } of ran)
      expect(await planOf(query, params)).toContain("foods_name_trgm_idx");

    ran.length = 0;
    await search("mi");
    expect(await planOf(ran[0]!.query, ran[0]!.params)).not.toContain(
      "foods_name_trgm_idx",
    );
  });

  it("serve one person's own foods", async () => {
    expect(
      await planOf("select id from foods where created_by = $1", [ANA]),
    ).toContain("foods_created_by_idx");
  });

  it("can run again, back and forward", async () => {
    await migrate(INDEXES);
    expect(await indexes()).toEqual(USABLE);
    await rollBack();
    await rollBack();
    expect(await indexes()).toEqual([]);
    await migrate(INDEXES);
    expect(await indexes()).toEqual(USABLE);
  });

  it("come out usable when a build was cut off", async () => {
    // What an interrupted CREATE INDEX CONCURRENTLY leaves behind.
    await pg.exec(`update pg_index set indisvalid = false
      where indexrelid in ('foods_name_trgm_idx'::regclass, 'foods_created_by_idx'::regclass)`);
    await migrate([NAME, OWNER]);
    expect((await indexes()).map((i) => i.usable)).toEqual([false, false]);
    await migrate([NAME_REPAIR, OWNER_REPAIR]);
    expect(await indexes()).toEqual(USABLE);
  });

  it("are each alone in their file, or the deploy refuses them", () => {
    for (const name of INDEXES) {
      const code = sqlFile("migrations", name)
        .replace(/^--.*$/gm, "")
        .trim();
      expect(code.match(/;/g), name).toHaveLength(1);
      expect(code, name).toMatch(/^(CREATE INDEX|REINDEX INDEX) CONCURRENTLY/);
    }
  });
});

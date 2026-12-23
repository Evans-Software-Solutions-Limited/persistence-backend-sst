import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";

/**
 * PER-197 — `GET /meals` (`MealRepository.list`) sends each meal's
 * `itemCount`, from one grouped count over the caller's own meals. The real
 * nutrition migrations run on PGlite.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { MealRepository } from "../mealRepository";

const MIGRATIONS = "../../../../../../supabase/migrations/";
const NUTRITION_MIGRATIONS = [
  "20260621120000_m9_nutrition_schema.sql",
  "20260708120000_nutrition_entries_custom_name.sql",
  "20260714120000_foods_serving_quantity.sql",
  "20260803120000_foods_mealprint_tags.sql",
  "20260807185359_off_energy_trust_boundary.sql",
  // PER-246: ingredients_analysis_tags and the nutrition market.
  "20261222150000_food_markets.sql",
];

const ANA = randomUUID();
const BEN = randomUUID();
const OATS = randomUUID();
const MILK = randomUUID();
const ANA_BREAKFAST = randomUUID();
const ANA_SNACK = randomUUID();
const ANA_EMPTY = randomUUID();
const BEN_LUNCH = randomUUID();

let pg: PGlite;

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec(`create table profiles (id uuid primary key);`);
  for (const file of NUTRITION_MIGRATIONS)
    await pg.exec(
      await readFile(new URL(`${MIGRATIONS}${file}`, import.meta.url), "utf8"),
    );
  holder.db = drizzle(pg, { schema });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec(`
    truncate meal_items, meals, foods, profiles cascade;
    insert into profiles (id) values ('${ANA}'), ('${BEN}');
    insert into foods (id, name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source)
      values ('${OATS}', 'Oats', 380, 13, 60, 7, 100, 'g', 'user'),
             ('${MILK}', 'Milk', 64, 3, 5, 4, 100, 'ml', 'user');
    insert into meals (id, user_id, name, total_kcal, total_protein_g, total_carbs_g, total_fat_g, created_at)
      values ('${ANA_BREAKFAST}', '${ANA}', 'Porridge', 444, 16, 65, 11, now() - interval '3 minutes'),
             ('${ANA_SNACK}', '${ANA}', 'Milk', 64, 3, 5, 4, now() - interval '2 minutes'),
             ('${ANA_EMPTY}', '${ANA}', 'Nothing yet', 0, 0, 0, 0, now() - interval '1 minute'),
             ('${BEN_LUNCH}', '${BEN}', 'Big lunch', 900, 30, 120, 20, now());
    insert into meal_items (meal_id, food_id, servings, sort_order) values
      ('${ANA_BREAKFAST}', '${OATS}', 1, 0),
      ('${ANA_BREAKFAST}', '${MILK}', 1, 1),
      ('${ANA_SNACK}', '${MILK}', 1, 0),
      ('${BEN_LUNCH}', '${OATS}', 2, 0),
      ('${BEN_LUNCH}', '${MILK}', 1, 1),
      ('${BEN_LUNCH}', '${OATS}', 1, 2);
  `);
});

describe("MealRepository.list itemCount (PER-197)", () => {
  it("counts each of the caller's meals' items, and no one else's", async () => {
    const ana = await new MealRepository().list(ANA);
    expect(ana.map((m) => [m.name, m.itemCount, m.items])).toEqual([
      ["Nothing yet", 0, []],
      ["Milk", 1, []],
      ["Porridge", 2, []],
    ]);
    const ben = await new MealRepository().list(BEN);
    expect(ben.map((m) => [m.id, m.itemCount])).toEqual([[BEN_LUNCH, 3]]);
  });

  it("more items on another user's meal never change the caller's counts", async () => {
    await pg.exec(
      `insert into meal_items (meal_id, food_id, servings, sort_order) values ('${BEN_LUNCH}', '${MILK}', 1, 3)`,
    );
    const ana = await new MealRepository().list(ANA);
    expect(ana.find((m) => m.id === ANA_BREAKFAST)?.itemCount).toBe(2);
    expect(ana.some((m) => m.id === BEN_LUNCH)).toBe(false);
    const ben = await new MealRepository().list(BEN);
    expect(ben[0].itemCount).toBe(4);
  });

  it("a user with no meals gets an empty list", async () => {
    expect(await new MealRepository().list(randomUUID())).toEqual([]);
  });

  it("the detail read carries the same count as its items", async () => {
    const meal = await new MealRepository().getById(ANA_BREAKFAST, ANA);
    expect(meal?.itemCount).toBe(2);
    expect(meal?.items).toHaveLength(2);
  });
});

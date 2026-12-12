/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import Elysia from "elysia";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@persistence/db/schema";
import { USER_A, USER_B, resetNutritionSchema } from "./nutritionTestDb";

/**
 * PER-245 follow-up: day reads name and size referenced entries server-side,
 * so a phone without the food cached (entries logged before the fix, on
 * another device, or from a coach plan) no longer shows "Logged food" and
 * "0.4 servings". Real handlers + repositories on a real Postgres carrying
 * the shipped migrations; only the JWT check is stubbed.
 */

vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", () => {
  const users: Record<string, string> = {
    "Bearer A": "00000000-0000-4000-8000-00000000000a",
    "Bearer B": "00000000-0000-4000-8000-00000000000b",
  };
  return {
    getAuthUser: vi.fn(async (h: string | undefined) =>
      h && users[h]
        ? { sub: users[h], email: "t@e.com", iat: 0, exp: 9999999999 }
        : null,
    ),
    requireAuth: vi.fn((ctx: any) => {
      if (!ctx.user) {
        ctx.set.status = 401;
        return { message: "Unauthorized" };
      }
    }),
    getUser: vi.fn((ctx: any) => ctx.user),
  };
});

import { getDb } from "@persistence/db/client";
import { nutritionEntriesListHandler } from "../entries/list/nutritionEntriesListHandler";
import { nutritionTodayHandler } from "../today/nutritionTodayHandler";
import { NutritionEntryRepository } from "../../repositories/nutritionEntryRepository";

const app = new Elysia()
  .use(nutritionTodayHandler)
  .use(nutritionEntriesListHandler);

const DAY = "2026-12-11";

async function get(who: "A" | "B", path: string): Promise<any> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      headers: { authorization: `Bearer ${who}` },
    }),
  );
  expect(res.status).toBe(200);
  return res.json();
}

let pg: PGlite;

async function insertId(sql: string, params: unknown[]): Promise<string> {
  const res = await pg.query<{ id: string }>(sql, params);
  return res.rows[0]!.id;
}

const food = (name: string, size: number, unit: string, owner: string | null) =>
  insertId(
    `INSERT INTO foods (name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source, created_by)
     VALUES ($1, 100, 1, 1, 1, $2, $3, $4, $5) RETURNING id`,
    [name, size, unit, owner ? "user" : "curated", owner],
  );

const recipe = (name: string, owner: string) =>
  insertId(
    `INSERT INTO recipes (user_id, name, servings, total_kcal, total_protein_g, total_carbs_g, total_fat_g)
     VALUES ($1, $2, 1, 100, 1, 1, 1) RETURNING id`,
    [owner, name],
  );

const meal = (name: string, owner: string) =>
  insertId(
    `INSERT INTO meals (user_id, name, total_kcal, total_protein_g, total_carbs_g, total_fat_g)
     VALUES ($1, $2, 100, 1, 1, 1) RETURNING id`,
    [owner, name],
  );

/** An entry as older bundles stored it: a bare reference, no `custom_name`. */
const entry = (
  owner: string,
  ref: { foodId?: string; recipeId?: string; mealId?: string },
  servings: number,
  customName: string | null = null,
  hour = 12,
) =>
  insertId(
    `INSERT INTO nutrition_entries (user_id, food_id, recipe_id, meal_id, meal_slot, servings, kcal, protein_g, carbs_g, fat_g, logged_at, custom_name)
     VALUES ($1, $2, $3, $4, 'lunch', $5, 40, 1, 1, 1, $6, $7) RETURNING id`,
    [
      owner,
      ref.foodId ?? null,
      ref.recipeId ?? null,
      ref.mealId ?? null,
      servings,
      `${DAY}T${String(hour).padStart(2, "0")}:00:00.000Z`,
      customName,
    ],
  );

beforeAll(async () => {
  pg = await PGlite.create();
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  await resetNutritionSchema(pg);
  vi.mocked(getDb).mockReturnValue(drizzle(pg, { schema }) as never);
});

function byId(entries: any[]): Map<string, any> {
  return new Map(entries.map((e) => [e.id, e]));
}

describe("day reads carry the referenced item's name and serving", () => {
  it("GET /nutrition/today names food, recipe and meal entries and sizes the food; one-offs get nothing", async () => {
    const rice = await food("Basmati rice", 100, "g", null);
    const milk = await food("Oat milk", 250, "ml", USER_A);
    const chilli = await recipe("Chilli con carne", USER_A);
    const bowl = await meal("Protein bowl", USER_A);
    const riceEntry = await entry(USER_A, { foodId: rice }, 0.4, null, 8);
    const milkEntry = await entry(USER_A, { foodId: milk }, 1, null, 9);
    const recipeEntry = await entry(USER_A, { recipeId: chilli }, 2, null, 10);
    const mealEntry = await entry(USER_A, { mealId: bowl }, 1, null, 11);
    const oneOff = await entry(USER_A, {}, 1, "Chicken wrap", 12);

    const body = await get("A", `/nutrition/today?date=${DAY}`);
    const rows = byId(body.data.entriesBySlot.lunch);

    expect(rows.size).toBe(5);
    expect(rows.get(riceEntry)).toMatchObject({
      foodId: rice,
      servings: 0.4,
      refName: "Basmati rice",
      refServingSize: 100,
      refServingUnit: "g",
    });
    expect(rows.get(milkEntry)).toMatchObject({
      refName: "Oat milk",
      refServingSize: 250,
      refServingUnit: "ml",
    });
    expect(rows.get(recipeEntry)).toMatchObject({
      recipeId: chilli,
      refName: "Chilli con carne",
    });
    expect(rows.get(recipeEntry)).not.toHaveProperty("refServingSize");
    expect(rows.get(mealEntry)).toMatchObject({
      mealId: bowl,
      refName: "Protein bowl",
    });
    expect(rows.get(mealEntry)).not.toHaveProperty("refServingUnit");
    const one = rows.get(oneOff);
    expect(one.customName).toBe("Chicken wrap");
    expect(one).not.toHaveProperty("refName");
    expect(one).not.toHaveProperty("refServingSize");
    expect(one).not.toHaveProperty("refServingUnit");
    // Totals are unaffected by the extra fields.
    expect(body.data.consumed.kcal).toBe(200);
  });

  it("GET /nutrition/entries carries the same fields", async () => {
    const rice = await food("Basmati rice", 100, "g", null);
    const id = await entry(USER_A, { foodId: rice }, 2.98);

    const body = await get("A", `/nutrition/entries?date=${DAY}`);

    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      id,
      servings: 2.98,
      refName: "Basmati rice",
      refServingSize: 100,
      refServingUnit: "g",
    });
  });

  it("a food without a usable serving basis is named but not sized", async () => {
    const noSize = await food("Mystery bar", 0, "g", USER_A);
    const noUnit = await food("Loose fruit", 100, "  ", USER_A);
    const a = await entry(USER_A, { foodId: noSize }, 1, null, 8);
    const b = await entry(USER_A, { foodId: noUnit }, 1, null, 9);

    const rows = byId((await get("A", `/nutrition/entries?date=${DAY}`)).data);

    for (const [id, name] of [
      [a, "Mystery bar"],
      [b, "Loose fruit"],
    ] as const) {
      expect(rows.get(id).refName).toBe(name);
      expect(rows.get(id)).not.toHaveProperty("refServingSize");
      expect(rows.get(id)).not.toHaveProperty("refServingUnit");
    }
  });

  it("an entry whose food was deleted reads as before (no ref fields)", async () => {
    const gone = await food("Gone", 100, "g", USER_A);
    const id = await entry(USER_A, { foodId: gone }, 1);
    // `food_id` is ON DELETE SET NULL; drop the FK to simulate a dangling id.
    await pg.exec(
      `ALTER TABLE nutrition_entries DROP CONSTRAINT IF EXISTS nutrition_entries_food_id_fkey`,
    );
    await pg.query(`DELETE FROM foods WHERE id = $1`, [gone]);

    const body = await get("A", `/nutrition/entries?date=${DAY}`);

    const row = byId(body.data).get(id);
    expect(row.foodId).toBe(gone);
    expect(row).not.toHaveProperty("refName");
  });

  it("each user sees only their own entries and their names", async () => {
    const aFood = await food("A private food", 100, "g", USER_A);
    const bFood = await food("B private food", 100, "g", USER_B);
    const bRecipe = await recipe("B secret recipe", USER_B);
    const bMeal = await meal("B secret meal", USER_B);
    const aEntry = await entry(USER_A, { foodId: aFood }, 1);
    await entry(USER_B, { foodId: bFood }, 1);
    await entry(USER_B, { recipeId: bRecipe }, 1);
    await entry(USER_B, { mealId: bMeal }, 1);

    const aBody = await get("A", `/nutrition/today?date=${DAY}`);
    const aRows = aBody.data.entriesBySlot.lunch;
    expect(aRows.map((e: any) => e.id)).toEqual([aEntry]);
    expect(JSON.stringify(aBody)).not.toMatch(/B private|B secret/);

    const bBody = await get("B", `/nutrition/entries?date=${DAY}`);
    expect(bBody.data.map((e: any) => e.refName).sort()).toEqual([
      "B private food",
      "B secret meal",
      "B secret recipe",
    ]);
    expect(JSON.stringify(bBody)).not.toContain("A private food");
  });
});

describe("NutritionEntryRepository.attachRefs", () => {
  it("never resolves references on entries that aren't the caller's", async () => {
    const bFood = await food("B private food", 100, "g", USER_B);
    await entry(USER_B, { foodId: bFood }, 1);
    const repo = new NutritionEntryRepository();
    const bEntries = await repo.listByDate(USER_B, DAY);

    // Handed another user's rows, the caller gets them back untouched.
    const out = await repo.attachRefs(USER_A, bEntries);

    expect(out).toEqual(bEntries);
    expect(out[0]).not.toHaveProperty("refName");
  });

  it("makes no query when nothing is referenced", async () => {
    await entry(USER_A, {}, 1, "Toast");
    const repo = new NutritionEntryRepository();
    const entries = await repo.listByDate(USER_A, DAY);
    const db = vi.mocked(getDb);
    db.mockClear();

    const out = await repo.attachRefs(USER_A, entries);

    expect(out).toEqual(entries);
    expect(db).not.toHaveBeenCalled();
  });
});

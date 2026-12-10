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
 * Full editing of recipes and saved meals (`PUT /recipes/:id` ingredients,
 * `PUT /meals/:id` items), end to end: the real handlers and repositories on
 * a real Postgres with the shipped migrations. Only the JWT check is stubbed
 * ("Bearer A" is user A, "Bearer B" user B).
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
import { recipesCreateHandler } from "../../recipes/create/recipesCreateHandler";
import { recipesUpdateHandler } from "../../recipes/update/recipesUpdateHandler";
import { recipesGetHandler } from "../../recipes/get/recipesGetHandler";
import { mealsCreateHandler } from "../../meals/create/mealsCreateHandler";
import { mealsUpdateHandler } from "../../meals/update/mealsUpdateHandler";
import { mealsGetHandler } from "../../meals/get/mealsGetHandler";
import { nutritionEntriesCreateHandler } from "../entries/create/nutritionEntriesCreateHandler";

const app = new Elysia()
  .use(recipesCreateHandler)
  .use(recipesUpdateHandler)
  .use(recipesGetHandler)
  .use(mealsCreateHandler)
  .use(mealsUpdateHandler)
  .use(mealsGetHandler)
  .use(nutritionEntriesCreateHandler);

async function call(
  who: "A" | "B",
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: any }> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        authorization: `Bearer ${who}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

let pg: PGlite;
let oats: string;
let milk: string;
let bFood: string;

async function food(
  name: string,
  kcal: number,
  macros: [number, number, number],
  size: number,
  unit: string,
  owner: string,
): Promise<string> {
  const res = await pg.query<{ id: string }>(
    `INSERT INTO foods (name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'user', $8) RETURNING id`,
    [name, kcal, ...macros, size, unit, owner],
  );
  return res.rows[0]!.id;
}

beforeAll(async () => {
  pg = await PGlite.create();
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  await resetNutritionSchema(pg);
  vi.mocked(getDb).mockReturnValue(drizzle(pg, { schema }) as never);
  oats = await food("Oats", 380, [13, 60, 7], 100, "g", USER_A);
  milk = await food("Milk", 64, [3, 5, 4], 100, "ml", USER_A);
  bFood = await food("B's secret", 100, [1, 1, 1], 100, "g", USER_B);
});

async function makeRecipe(over: Record<string, unknown> = {}) {
  const res = await call("A", "POST", "/recipes", {
    name: "Porridge",
    servings: 2,
    instructions: "Simmer",
    ingredients: [
      { foodId: oats, quantity: 100, unit: "g", sortOrder: 0 },
      { foodId: milk, quantity: 200, unit: "ml", sortOrder: 1 },
    ],
    ...over,
  });
  expect(res.status).toBe(201);
  return res.json.data;
}

describe("PUT /recipes/:id — ingredients", () => {
  it("replaces the ingredients, keeps the id and recomputes totals", async () => {
    const recipe = await makeRecipe();
    expect(recipe.totalKcal).toBe(508);

    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {
      name: "Big porridge",
      servings: 3,
      instructions: "Simmer longer",
      ingredients: [
        { foodId: oats, quantity: 150, unit: "g", sortOrder: 0 },
        { customName: "Pinch of salt", quantity: 1, unit: "", sortOrder: 1 },
      ],
    });
    expect(res.status).toBe(200);
    const data = res.json.data;
    expect(data.id).toBe(recipe.id);
    expect(data.name).toBe("Big porridge");
    expect(data.servings).toBe(3);
    expect(data.instructions).toBe("Simmer longer");
    expect(data.totalKcal).toBe(570);
    expect(data.totalProteinG).toBe(19.5);
    expect(
      data.ingredients.map((i: any) => [i.foodId, i.customName, i.quantity]),
    ).toEqual([
      [oats, null, 150],
      [null, "Pinch of salt", 1],
    ]);

    const read = await call("A", "GET", `/recipes/${recipe.id}`);
    expect(read.json.data.ingredients).toHaveLength(2);
    expect(read.json.data.totalKcal).toBe(570);
    // The detail read carries each linked food, so an editor can re-total.
    expect(
      read.json.data.ingredients.map((i: any) => i.food?.name ?? null),
    ).toEqual(["Oats", null]);
    const rows = await pg.query(
      `SELECT count(*)::int AS n FROM recipe_ingredients WHERE recipe_id = $1`,
      [recipe.id],
    );
    expect((rows.rows[0] as any).n).toBe(2);
  });

  it("an old client's name-only body keeps the ingredients, their ids and totals", async () => {
    const recipe = await makeRecipe();
    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {
      name: "Renamed",
    });
    expect(res.status).toBe(200);
    expect(res.json.data.name).toBe("Renamed");
    expect(res.json.data.totalKcal).toBe(508);
    expect(res.json.data.ingredients.map((i: any) => i.id)).toEqual(
      recipe.ingredients.map((i: any) => i.id),
    );
  });

  it("re-sending the same list keeps rows and an imported total", async () => {
    const recipe = await makeRecipe({
      providedTotals: { kcal: 999, proteinG: 1, carbsG: 2, fatG: 3 },
    });
    expect(recipe.totalKcal).toBe(999);
    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {
      name: "Same foods",
      ingredients: recipe.ingredients.map((i: any) => ({
        foodId: i.foodId,
        quantity: i.quantity,
        unit: i.unit,
        sortOrder: i.sortOrder,
      })),
    });
    expect(res.status).toBe(200);
    expect(res.json.data.totalKcal).toBe(999);
    expect(res.json.data.ingredients.map((i: any) => i.id)).toEqual(
      recipe.ingredients.map((i: any) => i.id),
    );
  });

  it("providedTotals on edit is stored verbatim", async () => {
    const recipe = await makeRecipe();
    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {
      ingredients: [
        { customName: "Mystery stew", quantity: 1, unit: "pot", sortOrder: 0 },
      ],
      providedTotals: { kcal: 700, proteinG: 30, carbsG: 80, fatG: 20 },
    });
    expect(res.json.data.totalKcal).toBe(700);
    expect(res.json.data.totalFatG).toBe(20);
  });

  it("another person's recipe is a 404 and is left as it was", async () => {
    const recipe = await makeRecipe();
    const res = await call("B", "PUT", `/recipes/${recipe.id}`, {
      name: "Hijack",
      ingredients: [],
    });
    expect(res.status).toBe(404);
    expect(res.json).toEqual({ error: "recipe_not_found" });
    const read = await call("A", "GET", `/recipes/${recipe.id}`);
    expect(read.json.data.name).toBe("Porridge");
    expect(read.json.data.ingredients).toHaveLength(2);
  });

  it("a food the caller can't use is 400 unresolvable_items; nothing changes", async () => {
    const recipe = await makeRecipe();
    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {
      name: "Changed",
      ingredients: [{ foodId: bFood, quantity: 1, unit: "g", sortOrder: 0 }],
    });
    expect(res.status).toBe(400);
    expect(res.json).toEqual({
      error: "unresolvable_items",
      items: [`food:${bFood}`],
    });
    const read = await call("A", "GET", `/recipes/${recipe.id}`);
    expect(read.json.data.name).toBe("Porridge");
    expect(read.json.data.ingredients).toHaveLength(2);
  });

  it("two edits in a row: the last one wins in full (no mixed list)", async () => {
    const recipe = await makeRecipe();
    const first = call("A", "PUT", `/recipes/${recipe.id}`, {
      ingredients: [{ foodId: oats, quantity: 50, unit: "g", sortOrder: 0 }],
    });
    const second = call("A", "PUT", `/recipes/${recipe.id}`, {
      ingredients: [{ foodId: milk, quantity: 100, unit: "ml", sortOrder: 0 }],
    });
    const results = await Promise.all([first, second]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const read = await call("A", "GET", `/recipes/${recipe.id}`);
    expect(read.json.data.ingredients).toHaveLength(1);
    expect([oats, milk]).toContain(read.json.data.ingredients[0].foodId);
  });

  it("re-totals the owner's saved meals with the recipe; logged entries keep their macros", async () => {
    const recipe = await makeRecipe(); // 508 kcal over 2 portions
    const meal = await call("A", "POST", "/meals", {
      name: "Breakfast",
      items: [
        { recipeId: recipe.id, servings: 1, sortOrder: 0 },
        { foodId: milk, servings: 1, sortOrder: 1 },
      ],
    });
    expect(meal.json.data.totalKcal).toBe(318);
    const logged = await call("A", "POST", "/nutrition/entries", {
      recipeId: recipe.id,
      mealSlot: "breakfast",
      servings: 1,
      loggedAt: "2026-12-01T08:00:00.000Z",
    });
    expect(logged.status).toBe(201);
    const loggedKcal = logged.json.data.kcal;

    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {
      servings: 4,
      ingredients: [{ foodId: oats, quantity: 400, unit: "g", sortOrder: 0 }],
    });
    expect(res.json.data.totalKcal).toBe(1520);

    const mealRead = await call("A", "GET", `/meals/${meal.json.data.id}`);
    expect(mealRead.json.data.totalKcal).toBe(444); // 1520/4 + 64
    const entry = await pg.query<{ kcal: string }>(
      `SELECT kcal FROM nutrition_entries WHERE id = $1`,
      [logged.json.data.id],
    );
    expect(Number(entry.rows[0]!.kcal)).toBe(Number(loggedKcal));
  });

  it("an empty body changes nothing; the recipe comes back as stored", async () => {
    const recipe = await makeRecipe();
    const res = await call("A", "PUT", `/recipes/${recipe.id}`, {});
    expect(res.status).toBe(200);
    expect(res.json.data.name).toBe("Porridge");
    expect(res.json.data.totalKcal).toBe(508);
  });
});

describe("PUT /meals/:id — items", () => {
  async function makeMeal() {
    const res = await call("A", "POST", "/meals", {
      name: "Snack",
      items: [{ foodId: milk, servings: 1, sortOrder: 0 }],
    });
    expect(res.status).toBe(201);
    return res.json.data;
  }

  it("replaces items (foods and own recipes) and recomputes totals", async () => {
    const meal = await makeMeal();
    const recipe = await makeRecipe();
    const res = await call("A", "PUT", `/meals/${meal.id}`, {
      name: "Big snack",
      items: [
        { foodId: oats, servings: 0.5, sortOrder: 0 },
        { recipeId: recipe.id, servings: 2, sortOrder: 1 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.json.data.id).toBe(meal.id);
    expect(res.json.data.name).toBe("Big snack");
    expect(res.json.data.totalKcal).toBe(698); // 190 + 508
    expect(res.json.data.items.map((i: any) => i.servings)).toEqual([0.5, 2]);
    const read = await call("A", "GET", `/meals/${meal.id}`);
    expect(read.json.data.items).toHaveLength(2);
    expect(read.json.data.totalKcal).toBe(698);
  });

  it("re-sending the same items keeps their rows", async () => {
    const meal = await makeMeal();
    const res = await call("A", "PUT", `/meals/${meal.id}`, {
      name: "Snack",
      items: [{ foodId: milk, servings: 1, sortOrder: 0 }],
    });
    expect(res.status).toBe(200);
    expect(res.json.data.totalKcal).toBe(64);
    expect(res.json.data.items.map((i: any) => i.id)).toEqual(
      meal.items.map((i: any) => i.id),
    );
    const empty = await call("A", "PUT", `/meals/${meal.id}`, {});
    expect(empty.status).toBe(200);
    expect(empty.json.data.name).toBe("Snack");
  });

  it("an old client's name-only body keeps the items and totals", async () => {
    const meal = await makeMeal();
    const res = await call("A", "PUT", `/meals/${meal.id}`, { name: "Milk" });
    expect(res.status).toBe(200);
    expect(res.json.data.totalKcal).toBe(64);
    expect(res.json.data.items.map((i: any) => i.id)).toEqual(
      meal.items.map((i: any) => i.id),
    );
  });

  it("another person's recipe in the list is 400 unresolvable_items", async () => {
    const meal = await makeMeal();
    const bRecipe = await call("B", "POST", "/recipes", {
      name: "B's",
      servings: 1,
      ingredients: [],
    });
    const res = await call("A", "PUT", `/meals/${meal.id}`, {
      items: [{ recipeId: bRecipe.json.data.id, servings: 1, sortOrder: 0 }],
    });
    expect(res.status).toBe(400);
    expect(res.json.items).toEqual([`recipe:${bRecipe.json.data.id}`]);
  });

  it("another person's meal is a 404 and is left as it was", async () => {
    const meal = await makeMeal();
    const res = await call("B", "PUT", `/meals/${meal.id}`, {
      name: "Hijack",
      items: [],
    });
    expect(res.status).toBe(404);
    expect(res.json).toEqual({ error: "meal_not_found" });
    const read = await call("A", "GET", `/meals/${meal.id}`);
    expect(read.json.data.name).toBe("Snack");
    expect(read.json.data.items).toHaveLength(1);
  });

  it("a food withdrawn before the write is 409 and rolls back", async () => {
    const meal = await makeMeal();
    // The route's lookup sees the food; the transaction's lock no longer does.
    const { FoodRepository } =
      await import("../../repositories/foodRepository");
    const spy = vi
      .spyOn(FoodRepository.prototype, "getByIds")
      .mockImplementationOnce(async (ids: string[]) => {
        const rows = await pg.query(`SELECT * FROM foods WHERE id = $1`, [
          ids[0],
        ]);
        await pg.query(
          `UPDATE foods SET source = 'openfoodfacts', nutrition_data_valid = false WHERE id = $1`,
          [ids[0]],
        );
        const r = rows.rows[0] as any;
        return [
          {
            id: r.id,
            kcal: 1,
            proteinG: 1,
            carbsG: 1,
            fatG: 1,
            servingSize: 1,
            servingUnit: "g",
          } as any,
        ];
      });
    const res = await call("A", "PUT", `/meals/${meal.id}`, {
      name: "Never",
      items: [{ foodId: oats, servings: 1, sortOrder: 0 }],
    });
    spy.mockRestore();
    expect(res.status).toBe(409);
    expect(res.json).toEqual({
      error: "nutrition_source_changed",
      items: [`food:${oats}`],
    });
    const read = await call("A", "GET", `/meals/${meal.id}`);
    expect(read.json.data.name).toBe("Snack");
    expect(read.json.data.items.map((i: any) => i.foodId)).toEqual([milk]);
  });
});

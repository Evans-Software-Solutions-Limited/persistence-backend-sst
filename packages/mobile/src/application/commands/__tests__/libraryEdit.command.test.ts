import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Food, Meal, Recipe } from "@/domain/models/nutrition";
import {
  editedRecipeTotals,
  mealItemsTotals,
  sameMealItems,
  sameRecipeIngredients,
} from "@/domain/services/libraryEdit";
import {
  applyLibraryEditSynced,
  updateMealCommand,
  updateRecipeCommand,
} from "../nutrition.command";

/**
 * Editing a recipe / saved meal on the phone: an optimistic cache write plus a
 * queued `PUT` carrying the whole form (the same body the coach web sends),
 * with the server's rules mirrored so the optimistic copy matches what the
 * server stores.
 */

const USER = "u1";

const oats: Food = {
  id: "f-oats",
  name: "Oats",
  brand: null,
  barcode: null,
  kcal: 380,
  proteinG: 13,
  carbsG: 60,
  fatG: 7,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "user",
  createdBy: USER,
};

const recipe: Recipe = {
  id: "r1",
  userId: USER,
  name: "Porridge",
  photoUrl: null,
  servings: 2,
  instructions: "Simmer",
  source: "manual",
  sourceUrl: null,
  totalKcal: 999,
  totalProteinG: 1,
  totalCarbsG: 2,
  totalFatG: 3,
  ingredients: [
    {
      id: "i1",
      foodId: "f-oats",
      customName: null,
      quantity: 100,
      unit: "g",
      sortOrder: 0,
    },
  ],
};

const meal: Meal = {
  id: "m1",
  userId: USER,
  name: "Breakfast",
  photoUrl: null,
  totalKcal: 380,
  totalProteinG: 13,
  totalCarbsG: 60,
  totalFatG: 7,
  items: [
    { id: "mi1", foodId: "f-oats", recipeId: null, servings: 1, sortOrder: 0 },
  ],
};

const sameList = [{ foodId: "f-oats", quantity: 100, unit: "g", sortOrder: 0 }];
const derived = { kcal: 760, proteinG: 26, carbsG: 120, fatG: 14 };

describe("libraryEdit rules", () => {
  it("sameRecipeIngredients compares the list in order, field for field", () => {
    expect(sameRecipeIngredients(recipe.ingredients, sameList)).toBe(true);
    expect(
      sameRecipeIngredients(recipe.ingredients, [
        { ...sameList[0], quantity: 150 },
      ]),
    ).toBe(false);
    expect(
      sameRecipeIngredients(recipe.ingredients, [
        { customName: "Oats", quantity: 100, unit: "g", sortOrder: 0 },
      ]),
    ).toBe(false);
    expect(sameRecipeIngredients(recipe.ingredients, [])).toBe(false);
  });

  it("sameMealItems compares foods, recipes, servings and order", () => {
    const next = [{ foodId: "f-oats", servings: 1, sortOrder: 0 }];
    expect(sameMealItems(meal.items, next)).toBe(true);
    expect(sameMealItems(meal.items, [{ ...next[0], servings: 2 }])).toBe(
      false,
    );
    expect(
      sameMealItems(meal.items, [
        { recipeId: "r1", servings: 1, sortOrder: 0 },
      ]),
    ).toBe(false);
    expect(sameMealItems(meal.items, [])).toBe(false);
  });

  it("editedRecipeTotals: provided wins, a changed list derives, else stored", () => {
    const provided = { kcal: 500, proteinG: 5, carbsG: 50, fatG: 5 };
    expect(editedRecipeTotals(recipe, sameList, provided, derived)).toBe(
      provided,
    );
    expect(editedRecipeTotals(recipe, [], undefined, derived)).toBe(derived);
    expect(editedRecipeTotals(recipe, sameList, undefined, derived)).toEqual({
      kcal: 999,
      proteinG: 1,
      carbsG: 2,
      fatG: 3,
    });
  });

  it("mealItemsTotals: food × servings, recipe per portion × servings, unknown 0", () => {
    const t = mealItemsTotals(
      [
        { foodId: "f-oats", servings: 2, sortOrder: 0 },
        { recipeId: "r1", servings: 1, sortOrder: 1 },
        { foodId: "gone", servings: 3, sortOrder: 2 },
      ],
      (id) => (id === "f-oats" ? oats : null),
      (id) => (id === "r1" ? recipe : null),
    );
    // 760 + 999/2 (rounded per item: 500) + 0.
    expect(t.kcal).toBe(1260);
  });
});

describe("updateRecipeCommand", () => {
  it("writes the edit to the cache and queues PUT /recipes/:id with the whole form", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheRecipe(USER, recipe);
    const input = {
      name: "Big porridge",
      servings: 3,
      instructions: "",
      ingredients: [
        { foodId: "f-oats", quantity: 200, unit: "g", sortOrder: 0 },
        { customName: "Salt", quantity: 1, unit: "", sortOrder: 1 },
      ],
    };
    const next = updateRecipeCommand(
      { storage, userId: USER },
      recipe,
      input,
      derived,
    );
    expect(next.id).toBe("r1");
    expect(next.instructions).toBeNull();
    expect(next.totalKcal).toBe(760);
    expect(next.ingredients.map((i) => i.customName)).toEqual([null, "Salt"]);
    expect(storage.getCachedRecipe(USER, "r1")).toEqual(next);
    const [put] = storage.getPendingMutations();
    expect(put).toMatchObject({
      entityType: "recipe",
      entityId: "r1",
      operation: "update",
      endpoint: "/recipes/r1",
      method: "PUT",
    });
    expect(JSON.parse(put.payload)).toEqual(input);
  });

  it("an unchanged list keeps the rows (and their ids) and the stored totals", () => {
    const storage = new InMemoryStorageAdapter();
    const next = updateRecipeCommand(
      { storage, userId: USER },
      recipe,
      {
        name: "Oats",
        servings: 2,
        instructions: "Simmer",
        ingredients: sameList,
      },
      derived,
    );
    expect(next.ingredients).toBe(recipe.ingredients);
    expect(next.totalKcal).toBe(999);
    expect(next.instructions).toBe("Simmer");
  });
});

describe("updateMealCommand", () => {
  it("writes the edit to the cache and queues PUT /meals/:id", () => {
    const storage = new InMemoryStorageAdapter();
    const input = {
      name: "Second breakfast",
      items: [
        { foodId: "f-oats", servings: 0.5, sortOrder: 0 },
        { recipeId: "r1", servings: 2, sortOrder: 1 },
      ],
    };
    const totals = { kcal: 1189, proteinG: 7, carbsG: 32, fatG: 7 };
    const next = updateMealCommand(
      { storage, userId: USER },
      meal,
      input,
      totals,
    );
    expect(next.id).toBe("m1");
    expect(next.name).toBe("Second breakfast");
    expect(next.totalKcal).toBe(1189);
    expect(next.itemCount).toBe(2);
    expect(next.items.map((i) => [i.foodId, i.recipeId, i.servings])).toEqual([
      ["f-oats", null, 0.5],
      [null, "r1", 2],
    ]);
    expect(storage.getCachedMeals(USER)[0]).toEqual(next);
    const [put] = storage.getPendingMutations();
    expect(put).toMatchObject({
      entityType: "meal",
      entityId: "m1",
      operation: "update",
      endpoint: "/meals/m1",
      method: "PUT",
    });
    expect(JSON.parse(put.payload)).toEqual(input);
  });

  it("an unchanged list keeps the item rows", () => {
    const storage = new InMemoryStorageAdapter();
    const next = updateMealCommand(
      { storage, userId: USER },
      meal,
      {
        name: "Renamed",
        items: [{ foodId: "f-oats", servings: 1, sortOrder: 0 }],
      },
      { kcal: 380, proteinG: 13, carbsG: 60, fatG: 7 },
    );
    expect(next.items).toBe(meal.items);
  });
});

describe("applyLibraryEditSynced", () => {
  const entry = (over: Record<string, unknown> = {}) =>
    ({
      id: 1,
      entityType: "recipe",
      entityId: "r1",
      operation: "update",
      ...over,
    }) as never;

  it("adopts the server's re-totalled recipe", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheRecipe(USER, recipe);
    applyLibraryEditSynced(storage, entry(), {
      data: { ...recipe, totalKcal: 760 },
    });
    expect(storage.getCachedRecipe(USER, "r1")?.totalKcal).toBe(760);
  });

  it("adopts the server's saved meal", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheMeal(USER, meal);
    applyLibraryEditSynced(
      storage,
      entry({ entityType: "meal", entityId: "m1" }),
      { data: { ...meal, totalKcal: 444 } },
    );
    expect(storage.getCachedMeals(USER)[0]?.totalKcal).toBe(444);
  });

  it("keeps a newer queued edit's optimistic copy", () => {
    const storage = new InMemoryStorageAdapter();
    const optimistic = updateRecipeCommand(
      { storage, userId: USER },
      recipe,
      { name: "Newer", servings: 2, instructions: "", ingredients: sameList },
      derived,
    );
    const queuedId = storage.getPendingMutations()[0]!.id;
    applyLibraryEditSynced(storage, entry({ id: queuedId - 1 }), {
      data: { ...recipe, name: "Older" },
    });
    expect(storage.getCachedRecipe(USER, "r1")).toEqual(optimistic);
  });

  it("ignores creates, other entities and bodies that aren't this row", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheRecipe(USER, recipe);
    const other = { data: { ...recipe, name: "X" } };
    applyLibraryEditSynced(storage, entry({ operation: "create" }), other);
    applyLibraryEditSynced(storage, entry({ entityType: "food" }), other);
    applyLibraryEditSynced(storage, entry({ entityId: null }), other);
    applyLibraryEditSynced(storage, entry(), { data: { id: "r2" } });
    applyLibraryEditSynced(storage, entry(), { data: {} });
    applyLibraryEditSynced(storage, entry(), null);
    expect(storage.getCachedRecipe(USER, "r1")?.name).toBe("Porridge");
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));
import { sameIngredients } from "../recipeRepository";
import { sameItems } from "../mealRepository";

/**
 * `PUT /recipes/:id` and `PUT /meals/:id` leave a list untouched (rows, ids,
 * totals) when the client re-sends what is stored. These decide "the same".
 */

const ing = (over: Record<string, unknown> = {}) =>
  ({
    id: "i1",
    recipeId: "r1",
    foodId: "f1",
    customName: null,
    quantity: "100",
    unit: "g",
    sortOrder: 0,
    ...over,
  }) as never;

const item = (over: Record<string, unknown> = {}) =>
  ({
    id: "m-i1",
    mealId: "m1",
    foodId: "f1",
    recipeId: null,
    servings: "1.5",
    sortOrder: 0,
    ...over,
  }) as never;

describe("sameIngredients", () => {
  const next = { foodId: "f1", quantity: 100, unit: "g", sortOrder: 0 };

  it("is true for the stored list in any order, numeric strings included", () => {
    expect(
      sameIngredients(
        [
          ing({
            id: "i2",
            sortOrder: 1,
            foodId: null,
            customName: "Salt",
            quantity: "1",
            unit: "",
          }),
          ing(),
        ],
        [next, { customName: "Salt", quantity: 1, unit: "", sortOrder: 1 }],
      ),
    ).toBe(true);
  });

  it.each([
    ["a different count", [next, { ...next, sortOrder: 1 }]],
    ["another food", [{ ...next, foodId: "f2" }]],
    ["another amount", [{ ...next, quantity: 120 }]],
    ["another unit", [{ ...next, unit: "oz" }]],
    ["a free-text name", [{ ...next, customName: "Oats" }]],
    ["another position", [{ ...next, sortOrder: 3 }]],
  ])("is false for %s", (_label, list) => {
    expect(sameIngredients([ing()], list)).toBe(false);
  });
});

describe("sameItems", () => {
  const next = { foodId: "f1", servings: 1.5, sortOrder: 0 };

  it("is true for the stored list", () => {
    expect(sameItems([item()], [next])).toBe(true);
  });

  it.each([
    ["a different count", []],
    ["another food", [{ ...next, foodId: "f2" }]],
    ["a recipe instead", [{ recipeId: "r1", servings: 1.5, sortOrder: 0 }]],
    ["other servings", [{ ...next, servings: 2 }]],
    ["another position", [{ ...next, sortOrder: 1 }]],
  ])("is false for %s", (_label, list) => {
    expect(sameItems([item()], list)).toBe(false);
  });
});

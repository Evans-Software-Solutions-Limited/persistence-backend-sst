import type { Food, Meal, Recipe } from "@/domain/models/nutrition";
import {
  formatAmount,
  formatMacrosLine,
  formatQuantity,
  mealIngredientRows,
  recipeIngredientRows,
  toMealItemRecipe,
} from "../mealIngredients";

const food = (over: Partial<Food> = {}): Food => ({
  id: "f1",
  name: "Avocado",
  brand: null,
  barcode: null,
  kcal: 170,
  proteinG: 1.8,
  carbsG: 1.8,
  fatG: 17.4,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
  ...over,
});

const meal = (items: Meal["items"]): Meal => ({
  id: "m1",
  userId: "u1",
  name: "Bagel breakfast",
  photoUrl: null,
  totalKcal: 526,
  totalProteinG: 34,
  totalCarbsG: 48,
  totalFatG: 21,
  items,
});

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: "r1",
  userId: "u1",
  name: "Granola",
  photoUrl: null,
  servings: 4,
  instructions: null,
  source: "manual",
  sourceUrl: null,
  totalKcal: 1600,
  totalProteinG: 40,
  totalCarbsG: 200,
  totalFatG: 60,
  ingredients: [],
  ...over,
});

const noLookups = { food: () => null, recipe: () => null };

describe("formatQuantity / formatMacrosLine", () => {
  it("keeps one decimal and drops a trailing .0", () => {
    expect(formatQuantity(46)).toBe("46");
    expect(formatQuantity(1.24)).toBe("1.2");
    expect(formatQuantity(0.05)).toBe("0.1");
  });

  it("writes carbs, fat, protein in that order", () => {
    expect(
      formatMacrosLine({ kcal: 230, carbsG: 46, fatG: 1.2, proteinG: 8.9 }),
    ).toBe("46g C · 1.2g F · 8.9g P");
  });
});

describe("formatAmount", () => {
  it("keeps measured units as written", () => {
    expect(formatAmount(36, "g")).toBe("36 g");
    expect(formatAmount(2, "tbsp")).toBe("2 tbsp");
    expect(formatAmount(0.5, "kg")).toBe("0.5 kg");
    expect(formatAmount(2, "grams")).toBe("2 grams");
  });

  it("pluralises count words other than one", () => {
    expect(formatAmount(1, "bagel")).toBe("1 bagel");
    expect(formatAmount(2, "egg")).toBe("2 eggs");
    expect(formatAmount(2, "serving")).toBe("2 servings");
    expect(formatAmount(3, "pinch")).toBe("3 pinches");
    expect(formatAmount(2, "slices")).toBe("2 slices");
    expect(formatAmount(2, "1/2 cup")).toBe("2 1/2 cup");
  });

  it("shows the bare number when there is no unit", () => {
    expect(formatAmount(3, "  ")).toBe("3");
  });
});

describe("mealIngredientRows", () => {
  it("scales a food item's per-serving macros by its servings, in sort order", () => {
    const rows = mealIngredientRows(
      meal([
        {
          id: "b",
          foodId: "f1",
          recipeId: null,
          servings: 0.5,
          sortOrder: 1,
          food: food(),
        },
        {
          id: "a",
          foodId: "egg",
          recipeId: null,
          servings: 2,
          sortOrder: 0,
        },
      ]),
      {
        food: (id) =>
          id === "egg"
            ? food({
                id: "egg",
                name: "Large egg",
                kcal: 71.5,
                carbsG: 0.4,
                fatG: 4.8,
                proteinG: 6.3,
                servingSize: 1,
                servingUnit: "egg",
              })
            : null,
        recipe: () => null,
      },
    );
    expect(rows).toEqual([
      {
        id: "a",
        name: "Large egg",
        kcal: 143,
        macros: "0.8g C · 9.6g F · 12.6g P",
        amount: "2 eggs",
      },
      {
        id: "b",
        name: "Avocado",
        kcal: 85,
        macros: "0.9g C · 8.7g F · 0.9g P",
        amount: "50 g",
      },
    ]);
  });

  it("uses a recipe's per-serving macros × servings, from the item or the recipe cache", () => {
    const rows = mealIngredientRows(
      meal([
        { id: "a", foodId: null, recipeId: "r1", servings: 1, sortOrder: 0 },
      ]),
      { food: () => null, recipe: (id) => toMealItemRecipe(recipe({ id })) },
    );
    expect(rows).toEqual([
      {
        id: "a",
        name: "Granola",
        kcal: 400,
        macros: "50g C · 15g F · 10g P",
        amount: "1 serving",
      },
    ]);
  });

  it("treats a recipe with no servings as one and partial totals as zero", () => {
    const [row] = mealIngredientRows(
      meal([
        {
          id: "a",
          foodId: null,
          recipeId: "r1",
          servings: 1,
          sortOrder: 0,
          recipe: {
            ...toMealItemRecipe(recipe()),
            servings: 0,
            totalCarbsG: null,
            totalFatG: null,
            totalProteinG: null,
          },
        },
      ]),
      noLookups,
    );
    expect(row?.kcal).toBe(1600);
    expect(row?.macros).toBe("0g C · 0g F · 0g P");
  });

  it("shows a recipe without totals by name and amount only", () => {
    const [row] = mealIngredientRows(
      meal([
        {
          id: "a",
          foodId: null,
          recipeId: "r1",
          servings: 2,
          sortOrder: 0,
          recipe: { ...toMealItemRecipe(recipe()), totalKcal: null },
        },
      ]),
      noLookups,
    );
    expect(row).toEqual({
      id: "a",
      name: "Granola",
      kcal: null,
      macros: null,
      amount: "2 servings",
    });
  });

  it("leaves out an item whose food or recipe can't be found", () => {
    expect(
      mealIngredientRows(
        meal([
          {
            id: "a",
            foodId: "gone",
            recipeId: null,
            servings: 1,
            sortOrder: 0,
          },
          {
            id: "b",
            foodId: null,
            recipeId: "gone",
            servings: 1,
            sortOrder: 1,
          },
          { id: "c", foodId: null, recipeId: null, servings: 1, sortOrder: 2 },
        ]),
        noLookups,
      ),
    ).toEqual([]);
  });
});

describe("recipeIngredientRows", () => {
  it("scales a cached food by the ingredient's amount and falls back to the custom name", () => {
    const rows = recipeIngredientRows(
      recipe({
        ingredients: [
          {
            id: "i2",
            foodId: null,
            customName: "Salt",
            quantity: 1,
            unit: "pinch",
            sortOrder: 1,
          },
          {
            id: "i1",
            foodId: "f1",
            customName: null,
            quantity: 0.2,
            unit: "kg",
            sortOrder: 0,
          },
          {
            id: "i3",
            foodId: "missing",
            customName: null,
            quantity: 2,
            unit: "egg",
            sortOrder: 2,
          },
        ],
      }),
      (id) => (id === "f1" ? food() : null),
    );
    expect(rows).toEqual([
      {
        id: "i1",
        name: "Avocado",
        kcal: 340,
        macros: "3.6g C · 34.8g F · 3.6g P",
        amount: "0.2 kg",
      },
      { id: "i2", name: "Salt", kcal: null, macros: null, amount: "1 pinch" },
      {
        id: "i3",
        name: "Ingredient",
        kcal: null,
        macros: null,
        amount: "2 eggs",
      },
    ]);
  });
});

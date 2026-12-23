import { setCurrentLanguage } from "@persistence/i18n";
import type { NutritionEntry } from "@/domain/models/nutrition";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { formatAmount, formatMacrosLine } from "../mealIngredients";
import {
  copyYesterdayLabel,
  displayDefaultName,
  entryPortionLabel,
  nameToStore,
  quickLogFromLabel,
  shownEntryName,
  syntheticDefaultUserMeals,
} from "../userMeals.service";

const entry = (extra: Partial<NutritionEntry>) =>
  ({
    foodId: null,
    recipeId: null,
    mealId: null,
    servings: 1,
    aiEstimated: false,
    ...extra,
  }) as NutritionEntry;

describe("meals services in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("translates only an exact default name, and stores English", () => {
    setCurrentLanguage("de");
    expect(syntheticDefaultUserMeals().map((m) => m.name)).toEqual([
      "Breakfast",
      "Lunch",
      "Snack",
      "Dinner",
    ]);
    expect(displayDefaultName("Breakfast")).toBe("Frühstück");
    expect(displayDefaultName("Quick log")).toBe("Schnelleintrag");
    expect(displayDefaultName("breakfast")).toBe("breakfast");
    expect(displayDefaultName("Lunch box")).toBe("Lunch box");
    expect(displayDefaultName("toString")).toBe("toString");
    expect(copyYesterdayLabel("Lunch")).toBe("Mittagessen wie gestern");
    expect(copyYesterdayLabel("Meal 4")).toBe("Meal 4 wie gestern");
  });

  it("stores a default name again when it is typed back", () => {
    setCurrentLanguage("de");
    expect(nameToStore(null, "Breakfast")).toBe("Breakfast");
    expect(nameToStore("Frühstück ", "Breakfast")).toBe("Breakfast");
    expect(nameToStore("Müsli", "Breakfast")).toBe("Müsli");
    expect(nameToStore("Frühstück", "Porridge")).toBe("Frühstück");
  });

  it.each([
    [{ foodId: "f" }, "Logged food", "Erfasstes Essen"],
    [{ foodId: "f" }, "Lunch", "Lunch"],
    [{ recipeId: "r" }, "Recipe", "Rezept"],
    [{ recipeId: "r" }, "Dinner", "Dinner"],
    [{ mealId: "m" }, "Meal", "Mahlzeit"],
    [{ mealId: "m" }, "Breakfast", "Frühstück"],
    [{}, "Quick entry", "Schnelleintrag"],
    [{}, "Quick log", "Schnelleintrag"],
    [{}, "My shake", "My shake"],
  ])("shows %j stored as %s as %s", (ids, stored, shown) => {
    const e = entry(ids);
    expect(shownEntryName(e, stored)).toBe(stored);
    setCurrentLanguage("de");
    expect(shownEntryName(e, stored)).toBe(shown);
  });

  it("writes portions with plurals and decimal commas", () => {
    setCurrentLanguage("de");
    const recipe = (servings: number) =>
      entryPortionLabel(entry({ recipeId: "r", servings }), null);
    expect(recipe(1)).toBe("Rezept · 1 Portion");
    expect(recipe(2)).toBe("Rezept · 2 Portionen");
    expect(recipe(1.5)).toBe("Rezept · 1,5 Portionen");
    expect(formatAmount(0.5, "kg")).toBe("0,5 kg");
    expect(formatAmount(2, "serving")).toBe("2 Portionen");
    // A unit someone typed gets no English "s".
    expect(formatAmount(2, "Zehe")).toBe("2 Zehe");
    expect(
      formatMacrosLine({ kcal: 1, carbsG: 46, fatG: 1.2, proteinG: 8.9 }),
    ).toBe("46 g KH · 1,2 g F · 8,9 g E");
  });

  it("fills Quick log's number fields so they read back the same", () => {
    setCurrentLanguage("de");
    const filled = quickLogFromLabel({
      foods: [
        {
          name: "Bar",
          quantity: 1,
          unit: "pack",
          estimatedGrams: 240,
          kcal: 1200,
          proteinG: 2.25,
          carbsG: 69,
          fatG: 0,
        },
      ],
      overallConfidence: 1,
    })!;
    expect(filled.values.protein).toBe("2,3");
    expect(parseTypedNumber(filled.values.protein)).toBe(2.3);
    expect(parseTypedNumber(filled.values.kcal)).toBe(1200);
  });
});

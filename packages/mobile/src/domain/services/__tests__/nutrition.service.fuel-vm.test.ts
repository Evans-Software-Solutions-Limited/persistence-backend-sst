import {
  MEAL_SLOTS,
  entryDisplayLabel,
  heroRingPct,
  macroPct,
  portionToServings,
  type EntryNameLookups,
} from "@/domain/services/nutrition.service";
import type {
  NutritionEntry,
  NutritionTarget,
} from "@/domain/models/nutrition";

const target: NutritionTarget = {
  userId: "u1",
  dailyKcal: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 60,
  waterCups: 8,
  preset: "custom",
  setByUserId: null,
  setByName: null,
  updatedAt: null,
};

function entry(over: Partial<NutritionEntry>): NutritionEntry {
  return {
    id: "e1",
    userId: "u1",
    foodId: null,
    recipeId: null,
    mealId: null,
    mealSlot: "breakfast",
    servings: 1,
    kcal: 100,
    proteinG: 10,
    carbsG: 10,
    fatG: 5,
    loggedAt: "2026-03-25T08:00:00.000Z",
    loggedByUserId: null,
    aiEstimated: false,
    aiConfidence: null,
    customName: null,
    ...over,
  };
}

describe("nutrition.service Fuel view-model helpers", () => {
  describe("MEAL_SLOTS", () => {
    it("lists the four slots in render order with labels", () => {
      expect(MEAL_SLOTS.map((s) => s.slot)).toEqual([
        "breakfast",
        "lunch",
        "snack",
        "dinner",
      ]);
      expect(MEAL_SLOTS.map((s) => s.label)).toEqual([
        "Breakfast",
        "Lunch",
        "Snack",
        "Dinner",
      ]);
    });
  });

  describe("heroRingPct", () => {
    it("fills as consumed approaches target", () => {
      expect(heroRingPct(target, { kcal: 1000 })).toBeCloseTo(0.5, 5);
    });
    it("clamps to 1 when over target", () => {
      expect(heroRingPct(target, { kcal: 3000 })).toBe(1);
    });
    it("is 0 with no target or non-positive target", () => {
      expect(heroRingPct(null, { kcal: 500 })).toBe(0);
      expect(heroRingPct({ ...target, dailyKcal: 0 }, { kcal: 500 })).toBe(0);
    });
  });

  describe("macroPct", () => {
    it("is consumed/target clamped 0..1", () => {
      expect(macroPct(75, 150)).toBeCloseTo(0.5, 5);
      expect(macroPct(200, 150)).toBe(1);
      expect(macroPct(10, 0)).toBe(0);
    });
  });

  describe("entryDisplayLabel", () => {
    const lookups: EntryNameLookups = {
      food: (id) => (id === "f1" ? "Oatmeal" : undefined),
      recipe: (id) => (id === "r1" ? "Chili" : undefined),
      meal: (id) => (id === "m1" ? "Lunch combo" : undefined),
    };

    it("resolves a food name", () => {
      expect(entryDisplayLabel(entry({ foodId: "f1" }), lookups)).toBe(
        "Oatmeal",
      );
    });
    it("resolves a recipe name", () => {
      expect(entryDisplayLabel(entry({ recipeId: "r1" }), lookups)).toBe(
        "Chili",
      );
    });
    it("resolves a meal name", () => {
      expect(entryDisplayLabel(entry({ mealId: "m1" }), lookups)).toBe(
        "Lunch combo",
      );
    });
    it("falls back to a typed label when the ref isn't cached and there is no name", () => {
      expect(entryDisplayLabel(entry({ foodId: "x" }), lookups)).toBe(
        "Logged food",
      );
      expect(entryDisplayLabel(entry({ recipeId: "x" }), lookups)).toBe(
        "Recipe",
      );
      expect(entryDisplayLabel(entry({ mealId: "x" }), lookups)).toBe("Meal");
    });

    it("⚠ uses customName on a REF path when the lookup misses (spec-26 T-1.5)", () => {
      // Mealprint logs a suggestion against the CURATED catalogue row it composed
      // from, and `cached_foods` only holds foods this device searched for or
      // scanned — so the miss is the normal case there, and before this every
      // Mealprint row in the meal log read the literal "Logged food".
      expect(
        entryDisplayLabel(
          entry({ foodId: "x", customName: "Greek yoghurt 0%" }),
          lookups,
        ),
      ).toBe("Greek yoghurt 0%");
      expect(
        entryDisplayLabel(
          entry({ recipeId: "x", customName: "Berry compote" }),
          lookups,
        ),
      ).toBe("Berry compote");
      expect(
        entryDisplayLabel(
          entry({ mealId: "x", customName: "Post-gym plate" }),
          lookups,
        ),
      ).toBe("Post-gym plate");
    });

    it("names an uncached ref from the server's refName (old plan logs read 'Logged food')", () => {
      // An entry logged from a meal plan before PER-245, on another device or
      // from a coach plan: the food isn't in this phone's cache and no
      // customName was stored. The day read now carries the food's name.
      expect(
        entryDisplayLabel(
          entry({ foodId: "x", refName: "Basmati rice" }),
          lookups,
        ),
      ).toBe("Basmati rice");
      expect(
        entryDisplayLabel(
          entry({ recipeId: "x", refName: "Chilli con carne" }),
          lookups,
        ),
      ).toBe("Chilli con carne");
      expect(
        entryDisplayLabel(
          entry({ mealId: "x", refName: "Protein bowl" }),
          lookups,
        ),
      ).toBe("Protein bowl");
    });

    it("orders names: cached → refName → customName → typed fallback", () => {
      expect(
        entryDisplayLabel(
          entry({ foodId: "f1", refName: "Server oats", customName: "Mine" }),
          lookups,
        ),
      ).toBe("Oatmeal");
      expect(
        entryDisplayLabel(
          entry({ foodId: "x", refName: "Server oats", customName: "Mine" }),
          lookups,
        ),
      ).toBe("Server oats");
      // A blank or null refName steps aside for the customName.
      expect(
        entryDisplayLabel(
          entry({ foodId: "x", refName: "  ", customName: "Mine" }),
          lookups,
        ),
      ).toBe("Mine");
      expect(
        entryDisplayLabel(
          entry({ foodId: "x", refName: null, customName: null }),
          lookups,
        ),
      ).toBe("Logged food");
    });

    it("still prefers the typed label over a BLANK customName on a ref miss", () => {
      expect(
        entryDisplayLabel(entry({ foodId: "x", customName: "   " }), lookups),
      ).toBe("Logged food");
    });
    it("uses the persisted customName for a one-off / AI entry", () => {
      expect(entryDisplayLabel(entry({ customName: "Banana" }), lookups)).toBe(
        "Banana",
      );
    });
    it("prefers a resolved food name over a stray customName", () => {
      expect(
        entryDisplayLabel(
          entry({ foodId: "f1", customName: "ignore me" }),
          lookups,
        ),
      ).toBe("Oatmeal");
    });
    it("labels a macro-only one-off as Quick entry", () => {
      expect(entryDisplayLabel(entry({}), lookups)).toBe("Quick entry");
      // A blank/whitespace customName must not win over the fallback.
      expect(entryDisplayLabel(entry({ customName: "  " }), lookups)).toBe(
        "Quick entry",
      );
    });
  });
});

describe("portionToServings", () => {
  it("serving mode returns the value directly", () => {
    expect(
      portionToServings(
        { servingSize: 40, servingQuantity: null },
        "serving",
        2,
      ),
    ).toBe(2);
  });

  it("grams mode divides by serving size", () => {
    expect(
      portionToServings(
        { servingSize: 100, servingQuantity: null },
        "grams",
        150,
      ),
    ).toBeCloseTo(1.5, 5);
  });

  it("cups mode converts via 245 g/cup", () => {
    expect(
      portionToServings({ servingSize: 100, servingQuantity: null }, "cups", 1),
    ).toBeCloseTo(2.45, 5);
  });

  it("falls back to a 100 g basis when serving size is missing (no ~100x over-count)", () => {
    // servingSize 0 → grams treated as per-100g, NOT per-1g.
    expect(
      portionToServings(
        { servingSize: 0, servingQuantity: null },
        "grams",
        150,
      ),
    ).toBeCloseTo(1.5, 5);
    expect(
      portionToServings({ servingSize: 0, servingQuantity: null }, "cups", 1),
    ).toBeCloseTo(2.45, 5);
  });
});

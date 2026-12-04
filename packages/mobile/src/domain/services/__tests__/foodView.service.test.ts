import {
  entryBasis,
  foodBasis,
  foodPortion,
  foodSourceLine,
  formatAmount,
  formatGrams,
  formatWeight,
  initialPortion,
  parseAmount,
  resolveLoggedEntry,
  servingOption,
} from "../foodView.service";
import type { NutritionEntry } from "@/domain/models/nutrition";

const logged = (over: Partial<NutritionEntry> = {}): NutritionEntry => ({
  id: "local-1",
  userId: "u",
  foodId: "f",
  recipeId: null,
  mealId: null,
  mealSlot: "breakfast",
  servings: 1.25,
  kcal: 230,
  proteinG: 9,
  carbsG: 46,
  fatG: 1,
  loggedAt: "2026-10-23T12:00:00.000Z",
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: null,
  ...over,
});

describe("resolveLoggedEntry (Inspector Brad, #625)", () => {
  it("keeps the same id while it's still there", () => {
    const live = [logged({ id: "srv-x" }), logged()];
    expect(resolveLoggedEntry(logged(), live)?.id).toBe("local-1");
  });

  it("follows a local id to its synced row, preferring a server id", () => {
    const live = [
      logged({ id: "local-2" }),
      logged({ id: "srv-1" }),
      logged({ id: "srv-other", servings: 2 }),
    ];
    expect(resolveLoggedEntry(logged(), live)?.id).toBe("srv-1");
    expect(resolveLoggedEntry(logged(), [logged({ id: "local-2" })])?.id).toBe(
      "local-2",
    );
  });

  it("doesn't match a different food, meal, time or name", () => {
    const opened = logged({ customName: "Toast" });
    const live = [
      logged({ id: "a", foodId: "g", customName: "Toast" }),
      logged({ id: "b", mealSlot: "lunch", customName: "Toast" }),
      logged({
        id: "c",
        loggedAt: "2026-10-24T12:00:00.000Z",
        customName: "Toast",
      }),
      logged({ id: "d" }),
    ];
    expect(resolveLoggedEntry(opened, live)).toBeNull();
  });

  it("is null for a synced entry that has gone", () => {
    expect(resolveLoggedEntry(logged({ id: "srv-1" }), [logged()])).toBeNull();
  });
});

const tikka = {
  kcal: 139,
  proteinG: 28.75,
  carbsG: 0.83,
  fatG: 2.08,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: 240,
};

const bagel = {
  kcal: 184,
  proteinG: 7.1,
  carbsG: 36.8,
  fatG: 1,
  servingSize: 85,
  servingUnit: "g",
  servingQuantity: null,
};

const slice = {
  kcal: 80,
  proteinG: 3,
  carbsG: 15,
  fatG: 1,
  servingSize: 1,
  servingUnit: "slice",
  servingQuantity: null,
};

describe("foodBasis", () => {
  it("offers the pack serving, 100 g and 1 g for a per-100 g food", () => {
    const b = foodBasis(tikka);
    expect(b.unit).toBe("g");
    expect(b.options.map((o) => [o.key, o.label, o.chipLabel])).toEqual([
      ["own", "1 serving (240 g)", "1 serving"],
      ["100", "100 g", "100 g"],
      ["1", "1 g", "1 g"],
    ]);
    expect(b.options[0]!.servings).toBeCloseTo(2.4);
    expect(b.options[0]!.grams).toBe(240);
    expect(b.per100!.kcal).toBe(139);
  });

  it("doesn't repeat 100 g when the food has no serving of its own", () => {
    const b = foodBasis({ ...tikka, servingQuantity: null });
    expect(b.options.map((o) => o.label)).toEqual(["100 g", "1 g"]);
    expect(b.options[0]!.chipLabel).toBe("100 g");
  });

  it("works out per-100 g for a food with its own gram serving", () => {
    const b = foodBasis(bagel);
    expect(b.options[0]!.label).toBe("1 serving (85 g)");
    expect(b.per100!.kcal).toBeCloseTo(216.5, 1);
  });

  it("keeps a counted food to its own serving, unweighed", () => {
    const b = foodBasis(slice);
    expect(b.unit).toBeNull();
    expect(b.per100).toBeNull();
    expect(b.options).toEqual([
      {
        key: "own",
        label: "1 slice",
        chipLabel: "1 slice",
        servings: 1,
        grams: null,
      },
    ]);
  });

  it("reads ml foods in ml", () => {
    const b = foodBasis({ ...tikka, servingUnit: "ml", servingQuantity: 330 });
    expect(b.options.map((o) => o.label)).toEqual([
      "1 serving (330 ml)",
      "100 ml",
      "1 ml",
    ]);
  });
});

describe("entryBasis", () => {
  it("makes one portion of the entry's totals over its servings", () => {
    const b = entryBasis({
      servings: 2,
      kcal: 900,
      proteinG: 60,
      carbsG: 80,
      fatG: 30,
    });
    expect(b.perServing).toEqual({
      kcal: 450,
      proteinG: 30,
      carbsG: 40,
      fatG: 15,
    });
    expect(b.options[0]!.label).toBe("1 portion");
    expect(b.unit).toBeNull();
  });

  it("treats no servings as one", () => {
    const b = entryBasis({
      servings: 0,
      kcal: 450,
      proteinG: 35,
      carbsG: 40,
      fatG: 15,
    });
    expect(b.perServing.kcal).toBe(450);
  });
});

describe("foodPortion", () => {
  const b = foodBasis(tikka);

  it("scales the macros and weight to the amount", () => {
    const p = foodPortion(b, "own", 1);
    expect(p.servings).toBeCloseTo(2.4);
    expect(Math.round(p.macros.kcal)).toBe(334);
    expect(p.grams).toBe(240);
    expect(foodPortion(b, "1", 106).grams).toBe(106);
  });

  it("comes to nothing for no amount", () => {
    expect(foodPortion(b, "own", null)).toEqual({
      servings: 0,
      macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      grams: 0,
    });
    expect(foodPortion(foodBasis(slice), "own", 0).grams).toBeNull();
  });

  it("falls back to the own serving for an unknown key", () => {
    expect(servingOption(b, "nope").key).toBe("own");
  });
});

describe("initialPortion", () => {
  it("opens on the own serving for quarter steps", () => {
    expect(initialPortion(foodBasis(bagel), 1.25)).toEqual({
      key: "own",
      amount: 1.25,
    });
    expect(initialPortion(foodBasis(tikka), 2.4)).toEqual({
      key: "own",
      amount: 1,
    });
  });

  it("opens on grams when the own serving would be a fraction", () => {
    expect(initialPortion(foodBasis(tikka), 1.5)).toEqual({
      key: "1",
      amount: 150,
    });
  });

  it("stays on the own serving when there are no grams", () => {
    expect(initialPortion(foodBasis(slice), 1.3)).toEqual({
      key: "own",
      amount: 1.3,
    });
  });
});

describe("amount text", () => {
  it.each([
    ["1.25", 1.25],
    ["1,5", 1.5],
    [" 2 ", 2],
    [".5", 0.5],
    ["", null],
    [".", null],
    ["abc", null],
    ["1.2.3", null],
    ["-1", null],
  ])("parses %p as %p", (text, n) => {
    expect(parseAmount(text)).toBe(n);
  });

  it("formats amounts, grams and weights", () => {
    expect(formatAmount(1)).toBe("1");
    expect(formatAmount(1.256)).toBe("1.26");
    expect(formatGrams(46.2)).toBe("46");
    expect(formatGrams(1.24)).toBe("1.2");
    expect(formatGrams(5)).toBe("5.0");
    expect(formatWeight(1234.4)).toBe("1,234");
  });
});

describe("foodSourceLine", () => {
  it("says a scan came from where the barcode was found", () => {
    expect(
      foodSourceLine({ scanned: true, food: { source: "openfoodfacts" } }),
    ).toEqual({ kind: "scanned", text: "Scanned · Open Food Facts" });
    expect(
      foodSourceLine({ scanned: true, food: { source: "usda" } }).text,
    ).toBe("Scanned · USDA");
    expect(
      foodSourceLine({ scanned: true, food: { source: "user" } }).text,
    ).toBe("Scanned · your foods");
    expect(foodSourceLine({ scanned: true, food: null }).text).toBe(
      "Scanned · the food database",
    );
  });

  it("says where a logged food's numbers came from", () => {
    expect(
      foodSourceLine({ scanned: false, food: { source: "openfoodfacts" } }),
    ).toEqual({ kind: "database", text: "From Open Food Facts" });
    expect(
      foodSourceLine({ scanned: false, food: { source: "user" } }),
    ).toEqual({ kind: "custom", text: "Added by you" });
  });

  it("names an entry with no food behind it", () => {
    const e: {
      recipeId: string | null;
      mealId: string | null;
      aiEstimated: boolean;
      foodId: string | null;
    } = { recipeId: null, mealId: null, aiEstimated: false, foodId: null };
    const line = (over: Partial<typeof e>) =>
      foodSourceLine({ scanned: false, food: null, entry: { ...e, ...over } })
        .text;
    expect(line({ recipeId: "r" })).toBe("Your recipe");
    expect(line({ mealId: "m" })).toBe("Saved meal");
    expect(line({ aiEstimated: true })).toBe("AI estimate");
    expect(line({ foodId: "f" })).toBe("From the food database");
    expect(line({})).toBe("Quick log");
  });
});

import type {
  MealprintPreferences,
  PlanDraft,
  PlanGeneratedMeal,
} from "@/domain/models/mealprint";
import type { NutritionEntry } from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import {
  applyPlanPortions,
  canScalePlanMeal,
  joinNames,
  kcalDeltaLabel,
  macroMissLine,
  mealIngredients,
  mealItemsLine,
  mealMacroGrams,
  mealsForGenerate,
  notWantedFrom,
  planItemAmount,
  planLogAll,
  preferencesLine,
  resolveLoggedEntryIds,
  scalePlanMeal,
  swapSteer,
  userMealForGeneratedMeal,
  userMealNames,
} from "../mealprintDay.service";

const um = (
  id: string,
  name: string,
  logSlot: UserMeal["logSlot"],
  sortOrder: number,
  defaultKey: UserMeal["defaultKey"] = null,
  archivedAt: string | null = null,
): UserMeal => ({
  id,
  name,
  logSlot,
  sortOrder,
  defaultKey,
  clientRequestId: null,
  archivedAt,
  updatedAt: "2026-11-20T00:00:00.000Z",
});

const MEALS: UserMeal[] = [
  um("um-b", "Breakfast", "breakfast", 0, "breakfast"),
  um("um-pre", "Pre-workout", "snack", 1),
  um("um-l", "Lunch", "lunch", 2, "lunch"),
  um("um-d", "Dinner", "dinner", 3, "dinner"),
  um("um-s", "Snacks", "snack", 4, "snack"),
];

function meal(over: Partial<PlanGeneratedMeal> = {}): PlanGeneratedMeal {
  return {
    name: "Protein oats",
    reason: "fits",
    logSlot: "breakfast",
    items: [
      {
        candidateId: "food-oats",
        kind: "food",
        servings: 1,
        name: "Oats",
        kcal: 300,
        proteinG: 10,
        carbsG: 50,
        fatG: 6,
      },
      {
        candidateId: "recipe-1",
        kind: "recipe",
        servings: 0.5,
        name: "Berry compote",
        kcal: 100,
        proteinG: 1,
        carbsG: 20,
        fatG: 0,
      },
    ],
    kcal: 350,
    proteinG: 10.5,
    carbsG: 60,
    fatG: 6,
    containsUnverified: false,
    flaggedUnsafe: false,
    ...over,
  };
}

const draftOf = (...meals: [string, PlanGeneratedMeal][]): PlanDraft => ({
  planDate: "2026-11-26",
  target: { kcal: 2500, proteinG: 180, carbsG: 300, fatG: 60 },
  mealsPerDay: meals.length,
  meals: meals.map(([localId, m]) => ({ localId, meal: m })),
});

const entry = (
  id: string,
  over: Partial<NutritionEntry> = {},
): NutritionEntry => ({
  id,
  userId: "u1",
  foodId: "food-x",
  recipeId: null,
  mealId: null,
  mealSlot: "breakfast",
  servings: 1,
  kcal: 100,
  proteinG: 1,
  carbsG: 1,
  fatG: 1,
  loggedAt: "2026-11-26T12:00:00.000Z",
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: null,
  userMealId: null,
  ...over,
});

describe("portions (N19)", () => {
  it("scales every item and recomputes the totals", () => {
    const scaled = scalePlanMeal(meal(), 1.5);
    expect(scaled.items.map((i) => i.servings)).toEqual([1.5, 0.75]);
    expect(scaled.kcal).toBe(525);
    expect(scalePlanMeal(meal(), 1)).toEqual(meal());
  });

  it("stops where an item would leave the server's 0.25–2 band", () => {
    expect(canScalePlanMeal(meal(), 2)).toBe(true);
    expect(canScalePlanMeal(meal(), 0.25)).toBe(false); // 0.5 × 0.25 = 0.125
    expect(canScalePlanMeal(meal(), 0.5)).toBe(true);
    expect(canScalePlanMeal(meal(), 2.25)).toBe(false);
    expect(
      canScalePlanMeal(
        meal({ items: [{ ...meal().items[0]!, servings: 1.5 }] }),
        1.5,
      ),
    ).toBe(false);
  });

  it("applies portions to the draft by localId only", () => {
    const d = draftOf(["a", meal()], ["b", meal()]);
    const out = applyPlanPortions(d, { a: 2 });
    expect(out.meals[0]!.meal.kcal).toBe(700);
    expect(out.meals[1]!.meal).toBe(d.meals[1]!.meal);
  });
});

describe("Your meals in generation", () => {
  it("sends the first six active meals in order", () => {
    const many = [
      ...MEALS,
      um("um-x", "Late snack", "snack", 5),
      um("um-y", "Supper", "dinner", 6),
      um("um-gone", "Old", "snack", 7, null, "2026-11-01T00:00:00Z"),
    ];
    expect(mealsForGenerate(many)).toEqual([
      { name: "Breakfast", logSlot: "breakfast" },
      { name: "Pre-workout", logSlot: "snack" },
      { name: "Lunch", logSlot: "lunch" },
      { name: "Dinner", logSlot: "dinner" },
      { name: "Snacks", logSlot: "snack" },
      { name: "Late snack", logSlot: "snack" },
    ]);
  });

  it("falls back (null) with fewer than two meals", () => {
    expect(mealsForGenerate([MEALS[0]!])).toBeNull();
    expect(mealsForGenerate([])).toBeNull();
  });

  it("lists the meal names for the N15 row", () => {
    expect(userMealNames(MEALS)).toBe(
      "Breakfast, Pre-workout, Lunch, Dinner, Snacks",
    );
  });
});

describe("swap panel (N20)", () => {
  it("turns typed feedback into steer, trimmed, max 200", () => {
    expect(swapSteer("  ")).toBeUndefined();
    expect(swapSteer(" no rice ")).toBe("no rice");
    expect(swapSteer("x".repeat(300))).toHaveLength(200);
  });

  it("turns shown meals into notWantedMeals", () => {
    expect(notWantedFrom([meal()])).toEqual([
      { name: "Protein oats", ingredients: ["Oats", "Berry compote"] },
    ]);
  });

  it("labels the kcal difference", () => {
    expect(kcalDeltaLabel(12.4)).toBe("+12 kcal");
    expect(kcalDeltaLabel(-40)).toBe("−40 kcal");
    expect(kcalDeltaLabel(0)).toBe("±0 kcal");
  });

  it("writes a meal's items on one line", () => {
    expect(mealItemsLine(meal())).toBe("Oats · Berry compote ×0.5");
  });
});

describe("amounts per ingredient (staging review, 11 Dec)", () => {
  const item = (
    servings: number,
    servingQuantity?: number,
    servingUnit?: string,
  ) => ({ servings, servingQuantity, servingUnit });

  it("multiplies the server's serving by the item's servings", () => {
    expect(planItemAmount(item(1.5, 80, "g"))).toBe("120 g");
    expect(planItemAmount(item(0.75, 110, "g"))).toBe("83 g"); // whole grams
    expect(planItemAmount(item(2, 250, "ml"))).toBe("500 ml");
    expect(planItemAmount(item(1.25, 0.5, "kg"))).toBe("0.63 kg");
    expect(planItemAmount(item(10, 150, "g"))).toBe("1,500 g");
  });

  it("counts servings and portions, plural past one", () => {
    expect(planItemAmount(item(1, 1, "serving"))).toBe("1 serving");
    expect(planItemAmount(item(1.5, 1, "serving"))).toBe("1.5 servings");
    expect(planItemAmount(item(0.5, 1, "portion"))).toBe("0.5 portions");
    expect(planItemAmount(item(2, 1, "slice"))).toBe("2 slice");
  });

  it("has no amount without a usable serving from the server", () => {
    expect(planItemAmount(item(1))).toBeNull();
    expect(planItemAmount(item(1, 0, "g"))).toBeNull();
    expect(planItemAmount(item(1, 80, " "))).toBeNull();
  });

  it("lists each item with its amount, falling back to ×servings", () => {
    const m = meal();
    expect(
      mealIngredients({
        items: [
          {
            ...m.items[0]!,
            servings: 1.5,
            servingQuantity: 40,
            servingUnit: "g",
          },
          m.items[1]!,
        ],
      }),
    ).toEqual([
      { name: "Oats", amount: "60 g" },
      { name: "Berry compote", amount: "×0.5" },
    ]);
    expect(mealIngredients({ items: [m.items[0]!] })).toEqual([
      { name: "Oats", amount: null },
    ]);
    expect(
      mealItemsLine({
        items: [{ ...m.items[0]!, servingQuantity: 40, servingUnit: "g" }],
      }),
    ).toBe("Oats 40 g");
  });

  it("calls out the macros a day misses by more than 10%", () => {
    const target = { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 };
    expect(
      macroMissLine(
        { kcal: 2000, proteinG: 128, carbsG: 205, fatG: 69 },
        target,
      ),
    ).toBe("Protein 22 g under · Fat 9 g over");
    expect(
      macroMissLine(
        { kcal: 2000, proteinG: 140, carbsG: 215, fatG: 55 },
        target,
      ),
    ).toBeNull();
    // A macro with no target is never a miss.
    expect(
      macroMissLine(
        { kcal: 2000, proteinG: 0, carbsG: 0, fatG: 0 },
        { kcal: 2000, proteinG: 0, carbsG: 0, fatG: 0 },
      ),
    ).toBeNull();
  });
});

describe("per-meal macros (Brad, 15 Dec)", () => {
  it("uses the meal's own totals, rounded to whole grams", () => {
    expect(
      mealMacroGrams(meal({ proteinG: 31.6, carbsG: 45.4, fatG: 12.5 })),
    ).toEqual({ proteinG: 32, carbsG: 45, fatG: 13 });
  });

  it("sums the items (per serving x servings) when the meal has no totals", () => {
    const m = meal();
    const { proteinG, carbsG, fatG, ...rest } = m;
    void proteinG;
    void carbsG;
    void fatG;
    // Oats 1 x (10/50/6) + compote 0.5 x (1/20/0).
    expect(mealMacroGrams(rest)).toEqual({
      proteinG: 11,
      carbsG: 60,
      fatG: 6,
    });
  });

  it("is null when neither the meal nor every item knows its macros", () => {
    const m = meal();
    const partial = {
      items: [
        m.items[0]!,
        { ...m.items[1]!, fatG: undefined as unknown as number },
      ],
    };
    expect(mealMacroGrams(partial)).toBeNull();
    expect(mealMacroGrams({ items: [] })).toBeNull();
    expect(
      mealMacroGrams({ ...meal({ proteinG: Number.NaN }), items: [] }),
    ).toBeNull();
  });
});

describe("Log all today (N22)", () => {
  it("finds the meal by label, else the slot's default", () => {
    expect(
      userMealForGeneratedMeal(
        meal({ label: "pre-workout", logSlot: "snack" }),
        MEALS,
      )?.id,
    ).toBe("um-pre");
    expect(
      userMealForGeneratedMeal(meal({ logSlot: "snack" }), MEALS)?.id,
    ).toBe("um-s");
    expect(userMealForGeneratedMeal(meal({ logSlot: "lunch" }), [])).toBeNull();
  });

  it("logs each meal into its meal and skips meals that already have food", () => {
    const d = draftOf(
      ["a", meal({ label: "Breakfast" })],
      ["b", meal({ name: "Bowl", label: "Lunch", logSlot: "lunch" })],
    );
    const plan = planLogAll(
      d,
      MEALS,
      [entry("e1", { userMealId: "um-b" })],
      "2026-11-26T12:00:00.000Z",
    );
    expect(plan.rows).toEqual([
      {
        localId: "a",
        mealName: "Breakfast",
        dish: "Protein oats",
        kcal: 350,
        skipped: true,
      },
      {
        localId: "b",
        mealName: "Lunch",
        dish: "Bowl",
        kcal: 350,
        skipped: false,
      },
    ]);
    expect(plan.inputs).toEqual([
      {
        foodId: "food-oats",
        mealSlot: "lunch",
        userMealId: "um-l",
        servings: 1,
        kcal: 300,
        proteinG: 10,
        carbsG: 50,
        fatG: 6,
        customName: "Oats",
        loggedAt: "2026-11-26T12:00:00.000Z",
      },
      {
        recipeId: "recipe-1",
        mealSlot: "lunch",
        userMealId: "um-l",
        servings: 0.5,
        kcal: 50,
        proteinG: 0.5,
        carbsG: 10,
        fatG: 0,
        customName: "Berry compote",
        loggedAt: "2026-11-26T12:00:00.000Z",
      },
    ]);
  });

  it("logs saved-meal items by mealId, and slot-only without a meal", () => {
    const d = draftOf([
      "a",
      meal({
        label: "Brunch",
        logSlot: "dinner",
        items: [{ ...meal().items[0]!, kind: "meal", candidateId: "meal-9" }],
      }),
    ]);
    const plan = planLogAll(d, [], [], "t");
    expect(plan.rows[0]!.mealName).toBe("Brunch");
    expect(plan.inputs[0]).toMatchObject({
      mealId: "meal-9",
      mealSlot: "dinner",
    });
    expect(plan.inputs[0]!.userMealId).toBeUndefined();
  });

  it("joins names in plain English", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["Breakfast"])).toBe("Breakfast");
    expect(joinNames(["Breakfast", "Snacks"])).toBe("Breakfast and Snacks");
    expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("Undo (N22)", () => {
  it("finds entries by id, or by content after they took the server id", () => {
    const logged = [
      entry("local-1", { foodId: "f1" }),
      entry("local-2", { foodId: "f2" }),
      entry("local-3", { foodId: "f3" }),
    ];
    const current = [
      entry("old", { foodId: "f1" }), // was there before: never touched
      entry("local-1", { foodId: "f1" }),
      entry("srv-2", { foodId: "f2" }), // synced: server id
    ];
    expect(resolveLoggedEntryIds(new Set(["old"]), logged, current)).toEqual([
      "local-1",
      "srv-2",
    ]);
  });
});

describe("preferences line (N15)", () => {
  const prefs = (over: Partial<MealprintPreferences>): MealprintPreferences =>
    ({
      dietaryPatterns: [],
      avoidAllergens: [],
      avoidFoods: [],
      likedFoods: [],
      mealsPerDay: 4,
      effortLevel: "balanced",
      isDefault: false,
      ...over,
    }) as MealprintPreferences;

  it("names the diet, then counts allergens and dislikes", () => {
    expect(
      preferencesLine(
        prefs({
          dietaryPatterns: ["vegetarian"],
          avoidAllergens: ["peanuts", "sesame"],
          avoidFoods: ["mushrooms", "olives", "blue cheese"],
        }),
      ),
    ).toBe("Vegetarian · 2 allergens avoided · 3 disliked");
    expect(preferencesLine(prefs({ avoidAllergens: ["milk"] }))).toBe(
      "1 allergen avoided",
    );
  });

  it("is null with nothing set", () => {
    expect(preferencesLine(null)).toBeNull();
    expect(preferencesLine(prefs({}))).toBeNull();
  });
});

import type { FuelToday, NutritionEntry } from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import {
  FIRST_DAY_NOTE,
  activeUserMeals,
  addUserMeal,
  canRemoveUserMeal,
  cleanUserMealName,
  copyYesterdayLabel,
  defaultUserMealIdForSlot,
  earlierDayGroups,
  entryPortionLabel,
  findUserMeal,
  groupEntriesByUserMeal,
  isNewAccount,
  mealIdsWithEntries,
  isLocalUserMealId,
  isSyntheticUserMealId,
  logTargetForUserMeal,
  mealMacroLine,
  quickLogDraft,
  quickLogFromLabel,
  QUICK_LOG_NAME_MAX,
  recentEntries,
  relogInput,
  removeUserMeal,
  renameUserMeal,
  reorderUserMeals,
  sumEntryMacros,
  syntheticDefaultUserMeals,
  toUserMealsPutBody,
  userMealIdForEntry,
  weekDayState,
  weekDaysFor,
} from "../userMeals.service";

const meal = (
  id: string,
  name: string,
  logSlot: UserMeal["logSlot"],
  sortOrder: number,
  defaultKey: UserMeal["defaultKey"] = null,
  extra: Partial<UserMeal> = {},
): UserMeal => ({
  id,
  name,
  logSlot,
  sortOrder,
  defaultKey,
  clientRequestId: null,
  archivedAt: null,
  updatedAt: "2026-11-20T00:00:00.000Z",
  ...extra,
});

const MEALS: UserMeal[] = [
  meal("b", "Breakfast", "breakfast", 0, "breakfast"),
  meal("pre", "Pre-workout", "snack", 1),
  meal("l", "Lunch", "lunch", 2, "lunch"),
  meal("s", "Snack", "snack", 3, "snack"),
  meal("d", "Dinner", "dinner", 4, "dinner"),
  meal("gone", "Old meal", "dinner", 5, null, {
    archivedAt: "2026-11-21T00:00:00.000Z",
  }),
];

const entry = (
  id: string,
  mealSlot: NutritionEntry["mealSlot"],
  extra: Partial<NutritionEntry> = {},
): NutritionEntry => ({
  id,
  userId: "u1",
  foodId: null,
  recipeId: null,
  mealId: null,
  mealSlot,
  servings: 1,
  kcal: 100,
  proteinG: 10,
  carbsG: 5,
  fatG: 4,
  loggedAt: "2026-11-23T12:00:00.000Z",
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: null,
  ...extra,
});

describe("findUserMeal", () => {
  it("finds by id, and follows a local id to its synced meal by key", () => {
    const list = [
      meal("srv-9", "Supper", "snack", 0, null, { clientRequestId: "k9" }),
      meal("local-k2", "Brunch", "lunch", 1, null, { clientRequestId: "k2" }),
    ];
    expect(findUserMeal(list, "srv-9")?.name).toBe("Supper");
    expect(findUserMeal(list, "local-k9")?.id).toBe("srv-9");
    expect(findUserMeal(list, "local-k2")?.id).toBe("local-k2");
    expect(findUserMeal(list, "local-zz")).toBeUndefined();
    expect(findUserMeal(list, "srv-x")).toBeUndefined();
    // A placeholder from before the list loaded → that slot's default meal.
    expect(findUserMeal(MEALS, "slot:snack")?.id).toBe("s");
    expect(findUserMeal(MEALS, "slot:dinner")?.id).toBe("d");
    expect(findUserMeal(list, "slot:dinner")).toBeUndefined();
  });
});

describe("ids", () => {
  it("tells synthetic and local ids apart", () => {
    expect(isSyntheticUserMealId("slot:lunch")).toBe(true);
    expect(isSyntheticUserMealId("local-1")).toBe(false);
    expect(isLocalUserMealId("local-1")).toBe(true);
    expect(isLocalUserMealId("abc")).toBe(false);
  });

  it("synthetic defaults are the server's four, in its order", () => {
    const d = syntheticDefaultUserMeals();
    expect(d.map((m) => m.name)).toEqual([
      "Breakfast",
      "Lunch",
      "Snack",
      "Dinner",
    ]);
    expect(d.every((m) => isSyntheticUserMealId(m.id))).toBe(true);
  });
});

describe("grouping (Design D rule)", () => {
  it("drops archived meals and sorts by sortOrder", () => {
    expect(
      activeUserMeals([MEALS[2]!, MEALS[0]!, MEALS[5]!]).map((m) => m.id),
    ).toEqual(["b", "l"]);
  });

  it("the slot default is the seeded one, else the first active on that slot, else null", () => {
    expect(defaultUserMealIdForSlot(MEALS, "snack")).toBe("s");
    const noSeed = MEALS.filter((m) => m.id !== "s");
    expect(defaultUserMealIdForSlot(noSeed, "snack")).toBe("pre");
    expect(
      defaultUserMealIdForSlot(
        MEALS.filter((m) => m.logSlot !== "lunch"),
        "lunch",
      ),
    ).toBeNull();
  });

  it("1.2.0 entries (no userMealId) group under their slot's default meal", () => {
    const groups = groupEntriesByUserMeal(
      [
        entry("new", "snack", { userMealId: "pre" }),
        entry("old", "snack"),
        entry("oldNull", "lunch", { userMealId: null }),
      ],
      MEALS,
    );
    const byId = Object.fromEntries(
      groups.map((g) => [g.meal.id, g.entries.map((e) => e.id)]),
    );
    expect(byId).toEqual({
      b: [],
      pre: ["new"],
      l: ["oldNull"],
      s: ["old"],
      d: [],
    });
  });

  it("an entry in an archived or unknown meal shows under its slot's default", () => {
    expect(
      userMealIdForEntry({ userMealId: "gone", mealSlot: "dinner" }, MEALS),
    ).toBe("d");
    expect(
      userMealIdForEntry({ userMealId: "nope", mealSlot: "lunch" }, MEALS),
    ).toBe("l");
  });

  it("an entry whose slot has no meal gets its own section, never hidden", () => {
    const meals = MEALS.filter((m) => m.logSlot !== "dinner");
    const groups = groupEntriesByUserMeal(
      [entry("x", "dinner"), entry("y", "dinner")],
      meals,
    );
    const orphan = groups[groups.length - 1]!;
    expect(orphan.meal.id).toBe("slot:dinner");
    expect(orphan.meal.name).toBe("Dinner");
    expect(orphan.entries.map((e) => e.id)).toEqual(["x", "y"]);
  });
});

describe("summaries", () => {
  it("sums macros and writes the canvas summary line", () => {
    const totals = sumEntryMacros([
      entry("a", "lunch"),
      entry("b", "lunch", { carbsG: 31.6 }),
    ]);
    expect(totals).toEqual({
      kcal: 200,
      proteinG: 20,
      carbsG: 36.6,
      fatG: 8,
    });
    expect(mealMacroLine(totals)).toBe("37g C · 8g F · 20g P");
    expect(mealMacroLine(sumEntryMacros([]))).toBe("");
  });
});

describe("Your meals edits", () => {
  it("cleans names (trim, 1–40)", () => {
    expect(cleanUserMealName("  Lunch ")).toBe("Lunch");
    expect(cleanUserMealName("   ")).toBeNull();
    expect(cleanUserMealName("x".repeat(41))).toBeNull();
  });

  it("renames one meal, ignoring an unusable name", () => {
    expect(renameUserMeal(MEALS, "l", "Midday")[2]!.name).toBe("Midday");
    expect(renameUserMeal(MEALS, "l", " ")[2]!.name).toBe("Lunch");
  });

  it("reorders by the committed order and renumbers", () => {
    const next = reorderUserMeals(MEALS, ["d", "b"]);
    expect(next.map((m) => [m.id, m.sortOrder])).toEqual([
      ["d", 0],
      ["b", 1],
      ["pre", 2],
      ["l", 3],
      ["s", 4],
    ]);
  });

  it("adds a local meal on the snack slot with its key, at the end", () => {
    const next = addUserMeal(MEALS, " Supper ", "k1", "2026-11-23T00:00:00Z");
    const added = next[next.length - 1]!;
    expect(added).toMatchObject({
      id: "local-k1",
      name: "Supper",
      logSlot: "snack",
      sortOrder: 5,
      clientRequestId: "k1",
      defaultKey: null,
    });
    expect(addUserMeal(MEALS, "", "k2", "x")).toHaveLength(5);
  });

  it("refuses to add past the server's cap", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      meal(`m${i}`, `Meal ${i}`, "snack", i),
    );
    expect(addUserMeal(many, "One more", "k", "x")).toHaveLength(30);
  });

  it("removes a meal the person added and renumbers the rest", () => {
    const next = removeUserMeal(MEALS, "pre");
    expect(next.map((m) => [m.id, m.sortOrder])).toEqual([
      ["b", 0],
      ["l", 1],
      ["s", 2],
      ["d", 3],
    ]);
    // The PUT then leaves it out, which is how the server archives it.
    expect(toUserMealsPutBody(next).meals.map((m) => m.id)).toEqual([
      "b",
      "l",
      "s",
      "d",
    ]);
  });

  it("removes a default meal too", () => {
    expect(canRemoveUserMeal(MEALS, "b")).toBe(true);
    expect(removeUserMeal(MEALS, "b").map((m) => m.id)).toEqual([
      "pre",
      "l",
      "s",
      "d",
    ]);
  });

  it("always keeps at least one meal", () => {
    const one = [meal("d", "Dinner", "dinner", 0, "dinner")];
    expect(canRemoveUserMeal(one, "d")).toBe(false);
    expect(removeUserMeal(one, "d")).toEqual(one);
    // An archived meal doesn't count towards the one that must stay.
    const withArchived = [...one, MEALS[5]!];
    expect(canRemoveUserMeal(withArchived, "d")).toBe(false);
  });

  it("won't remove an unsynced, placeholder, archived or unknown meal", () => {
    const list = [
      ...MEALS,
      meal("local-k1", "Supper", "snack", 6, null, { clientRequestId: "k1" }),
    ];
    expect(canRemoveUserMeal(list, "local-k1")).toBe(false);
    expect(removeUserMeal(list, "local-k1")).toHaveLength(6);
    expect(
      canRemoveUserMeal(syntheticDefaultUserMeals(), "slot:breakfast"),
    ).toBe(false);
    expect(canRemoveUserMeal(MEALS, "gone")).toBe(false);
    expect(canRemoveUserMeal(MEALS, "nope")).toBe(false);
  });

  it("builds the PUT body: server ids kept, local/synthetic ids left out, keys sent", () => {
    const list = [
      ...activeUserMeals(MEALS).slice(0, 2),
      meal("local-k1", "Supper", "snack", 9, null, { clientRequestId: "k1" }),
      meal("slot:dinner", "Dinner", "dinner", 10, "dinner"),
    ];
    expect(toUserMealsPutBody(list)).toEqual({
      meals: [
        { id: "b", name: "Breakfast", logSlot: "breakfast", sortOrder: 0 },
        { id: "pre", name: "Pre-workout", logSlot: "snack", sortOrder: 1 },
        {
          clientRequestId: "k1",
          name: "Supper",
          logSlot: "snack",
          sortOrder: 2,
        },
        { name: "Dinner", logSlot: "dinner", sortOrder: 3 },
      ],
    });
  });

  it("aims a log at a meal: slot-only for a placeholder", () => {
    expect(logTargetForUserMeal(MEALS[1]!)).toEqual({
      mealSlot: "snack",
      userMealId: "pre",
    });
    expect(
      logTargetForUserMeal({ id: "slot:lunch", logSlot: "lunch" }),
    ).toEqual({ mealSlot: "lunch" });
  });
});

describe("week strip", () => {
  it("is Monday to Sunday around any day", () => {
    expect(weekDaysFor("2026-11-23")).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
    expect(weekDaysFor("2026-11-29")[0]).toBe("2026-11-23");
  });

  const fuel = (kcal: number, target: number | null): FuelToday => ({
    date: "2026-11-20",
    targets:
      target === null
        ? null
        : {
            userId: "u1",
            dailyKcal: target,
            proteinG: 0,
            carbsG: 0,
            fatG: 0,
            waterCups: 8,
            preset: null,
            setByUserId: null,
            setByName: null,
            updatedAt: null,
          },
    consumed: { kcal, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
    remainingKcal: 0,
    entriesBySlot: { breakfast: [], lunch: [], snack: [], dinner: [] },
  });

  it("marks future, today, empty, logged and over", () => {
    const today = "2026-11-23";
    expect(weekDayState("2026-11-24", today, null)).toBe("future");
    expect(weekDayState(today, today, fuel(5000, 2000))).toBe("today");
    expect(weekDayState("2026-11-20", today, null)).toBe("empty");
    expect(weekDayState("2026-11-20", today, fuel(0, 2000))).toBe("empty");
    expect(weekDayState("2026-11-20", today, fuel(2100, 2000))).toBe("logged");
    expect(weekDayState("2026-11-20", today, fuel(2300, 2000))).toBe("over");
    expect(weekDayState("2026-11-20", today, fuel(9000, null))).toBe("logged");
  });
});

describe("recents and copy", () => {
  it("lists distinct foods newest first, up to the limit", () => {
    const list = recentEntries(
      [
        entry("1", "lunch", { foodId: "f1", loggedAt: "2026-11-20T10:00:00Z" }),
        entry("2", "lunch", { foodId: "f1", loggedAt: "2026-11-22T10:00:00Z" }),
        entry("3", "lunch", {
          recipeId: "r1",
          loggedAt: "2026-11-21T10:00:00Z",
        }),
        entry("4", "lunch", { mealId: "m1", loggedAt: "2026-11-19T10:00:00Z" }),
        entry("5", "lunch", { customName: "Burrito" }),
        entry("6", "lunch", { customName: "burrito" }),
      ],
      4,
    );
    // 6 repeats 5's custom food (case-insensitive), 1 repeats 2's food.
    expect(list.map((r) => r.entry.id)).toEqual(["5", "2", "3", "4"]);
    expect(
      recentEntries([entry("1", "lunch"), entry("2", "lunch", { kcal: 5 })], 1),
    ).toHaveLength(1);
  });

  it("re-logs each kind of entry into another meal", () => {
    const target = { mealSlot: "snack" as const, userMealId: "pre" };
    expect(
      relogInput(entry("a", "lunch", { foodId: "f" }), target, "T"),
    ).toEqual({
      ...target,
      foodId: "f",
      servings: 1,
      loggedAt: "T",
    });
    expect(
      relogInput(
        entry("a", "lunch", { recipeId: "r", servings: 2 }),
        target,
        "T",
      ),
    ).toMatchObject({ recipeId: "r", servings: 2 });
    expect(
      relogInput(entry("a", "lunch", { mealId: "m" }), target, "T"),
    ).toMatchObject({ mealId: "m" });
    expect(
      relogInput(entry("a", "lunch", { customName: "Burrito" }), target, "T"),
    ).toMatchObject({
      kcal: 100,
      proteinG: 10,
      carbsG: 5,
      fatG: 4,
      customName: "Burrito",
    });
    expect(relogInput(entry("a", "lunch"), target, "T")).not.toHaveProperty(
      "customName",
    );
  });

  it("groups earlier days by day and meal, skipping empty ones", () => {
    const day = (iso: string, entries: NutritionEntry[]): FuelToday => ({
      date: iso,
      targets: null,
      consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
      remainingKcal: 0,
      entriesBySlot: {
        breakfast: entries.filter((e) => e.mealSlot === "breakfast"),
        lunch: entries.filter((e) => e.mealSlot === "lunch"),
        snack: entries.filter((e) => e.mealSlot === "snack"),
        dinner: entries.filter((e) => e.mealSlot === "dinner"),
      },
    });
    const groups = earlierDayGroups(
      [
        {
          iso: "2026-11-22",
          label: "Yesterday",
          fuel: day("2026-11-22", [
            entry("a", "snack", { userMealId: "pre" }),
            entry("b", "lunch"),
          ]),
        },
        { iso: "2026-11-21", label: "Sat 21", fuel: null },
      ],
      MEALS,
    );
    expect(groups.map((g) => g.heading)).toEqual([
      "Yesterday · Pre-workout",
      "Yesterday · Lunch",
    ]);
    expect(groups[0]!.key).toBe("2026-11-22:pre");
  });
});

describe("quick log draft (N2e)", () => {
  const v = (kcal: string, p = "", c = "", f = "", name = "") => ({
    name,
    kcal,
    protein: p,
    carbs: c,
    fat: f,
  });

  it("parses calories; name and macros are optional", () => {
    // Whether it can be logged is the form's schema (fuelForms.test.ts).
    expect(quickLogDraft(v("")).kcal).toBeNull();
    expect(quickLogDraft(v("0")).kcal).toBe(0);
    expect(quickLogDraft(v("1,000")).kcal).toBe(1000);
    expect(quickLogDraft(v("99,5")).kcal).toBe(99.5);
    expect(quickLogDraft(v("abc")).kcal).toBeNull();
    const d = quickLogDraft(v("450", "", "", "", "  "));
    expect(d).toMatchObject({
      kcal: 450,
      name: null,
      macroKcal: null,
      mismatch: false,
    });
  });

  it("flags macros that add up to a different total (> 20 kcal)", () => {
    const d = quickLogDraft(v("450", "35", "40", "15", "Takeaway burrito"));
    expect(d.macroKcal).toBe(435);
    expect(d.mismatch).toBe(false);
    const off = quickLogDraft(v("450", "35", "60", "15"));
    expect(off.macroKcal).toBe(515);
    expect(off.mismatch).toBe(true);
    expect(quickLogDraft(v("4,5", "1,5")).kcal).toBe(4.5);
    expect(quickLogDraft(v("100", "-3")).proteinG).toBe(0);
  });
});

describe("Log rows and empty meals (PER-172, N1 / N5)", () => {
  const day = (entries: NutritionEntry[]): FuelToday => ({
    date: "2026-11-22",
    targets: null,
    consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
    remainingKcal: 0,
    entriesBySlot: {
      breakfast: entries.filter((e) => e.mealSlot === "breakfast"),
      lunch: entries.filter((e) => e.mealSlot === "lunch"),
      snack: entries.filter((e) => e.mealSlot === "snack"),
      dinner: entries.filter((e) => e.mealSlot === "dinner"),
    },
  });

  it("states a food's real amount from its cached serving", () => {
    const per100g = { servingSize: 100, servingUnit: "g" };
    expect(
      entryPortionLabel(
        entry("a", "lunch", { foodId: "f", servings: 0.36 }),
        per100g,
      ),
    ).toBe("36 g");
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 2.5 }), {
        servingSize: 100,
        servingUnit: "ml",
      }),
    ).toBe("250 ml");
    // Count units are pluralised: "2 eggs", "1 bar", "1.5 slices".
    const egg = { servingSize: 1, servingUnit: "egg" };
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 2 }), egg),
    ).toBe("2 eggs");
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 1 }), {
        servingSize: 1,
        servingUnit: "bar",
      }),
    ).toBe("1 bar");
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 0.75 }), {
        servingSize: 2,
        servingUnit: "slice",
      }),
    ).toBe("1.5 slices");
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 2 }), {
        servingSize: 1,
        servingUnit: "squares",
      }),
    ).toBe("2 squares");
  });

  it("sizes an uncached food from the serving basis the server sent", () => {
    // Brad's 11 Dec screenshot: "0.1 servings", "0.6 servings", "2.98
    // servings" for plan foods this phone never cached. `servings` is a
    // multiple of the food's 100 g basis, so they are 10 g, 60 g and 298 g.
    const at = (servings: number, over: Partial<NutritionEntry> = {}) =>
      entry("a", "lunch", {
        foodId: "f",
        servings,
        refServingSize: 100,
        refServingUnit: "g",
        ...over,
      });
    expect(entryPortionLabel(at(0.1), null)).toBe("10 g");
    expect(entryPortionLabel(at(0.6), undefined)).toBe("60 g");
    expect(entryPortionLabel(at(2.98), null)).toBe("298 g");
    expect(entryPortionLabel(at(0.4), null)).toBe("40 g");
    expect(
      entryPortionLabel(
        at(2, { refServingSize: 1, refServingUnit: "egg" }),
        null,
      ),
    ).toBe("2 eggs");
    // The cached food still wins over the server's basis.
    expect(
      entryPortionLabel(at(2), { servingSize: 250, servingUnit: "ml" }),
    ).toBe("500 ml");
    // Without a usable basis it is "N servings", as before.
    expect(entryPortionLabel(at(0.4, { refServingUnit: null }), null)).toBe(
      "0.4 servings",
    );
    expect(entryPortionLabel(at(0.4, { refServingSize: null }), null)).toBe(
      "0.4 servings",
    );
    expect(entryPortionLabel(at(0.4, { refServingSize: 0 }), null)).toBe(
      "0.4 servings",
    );
    // Only food entries are sized from it.
    expect(
      entryPortionLabel(
        entry("a", "lunch", {
          recipeId: "r",
          servings: 2,
          refServingSize: 100,
          refServingUnit: "g",
        }),
        null,
      ),
    ).toBe("Recipe · 2 portions");
  });

  it("keeps decimals for large measures and rounds small ones to whole numbers", () => {
    const food = (servingSize: number, servingUnit: string) => ({
      servingSize,
      servingUnit,
    });
    const at = (servings: number) =>
      entry("a", "lunch", { foodId: "f", servings });
    // 330 ml from a 1 l serving: "0.33 l", never "0 l".
    expect(entryPortionLabel(at(0.33), food(1, "l"))).toBe("0.33 l");
    expect(entryPortionLabel(at(1.5), food(1, "kg"))).toBe("1.5 kg");
    expect(entryPortionLabel(at(0.25), food(1, "oz"))).toBe("0.25 oz");
    expect(entryPortionLabel(at(0.5), food(1, "lb"))).toBe("0.5 lb");
    // Measures are never pluralised.
    expect(entryPortionLabel(at(2), food(1, "kg"))).toBe("2 kg");
    // Small measures round to whole numbers.
    expect(entryPortionLabel(at(0.3333), food(100, "g"))).toBe("33 g");
    expect(entryPortionLabel(at(0.004), food(100, "mg"))).toBe("0 mg");
    expect(entryPortionLabel(at(3.3), food(100, "ml"))).toBe("330 ml");
    // Unit case doesn't matter.
    expect(entryPortionLabel(at(0.5), food(1, "L"))).toBe("0.5 L");
  });

  it("pluralises on the amount as shown, after rounding", () => {
    const egg = { servingSize: 1, servingUnit: "egg" };
    const at = (servings: number) =>
      entry("a", "lunch", { foodId: "f", servings });
    // 1.001 shows as "1", so it reads "1 egg", not "1 eggs".
    expect(entryPortionLabel(at(1.001), egg)).toBe("1 egg");
    expect(entryPortionLabel(at(0.999), egg)).toBe("1 egg");
    expect(entryPortionLabel(at(1.01), egg)).toBe("1.01 eggs");
    expect(
      entryPortionLabel(
        entry("a", "lunch", { foodId: "f", servings: 1.002 }),
        null,
      ),
    ).toBe("1 serving");
    expect(
      entryPortionLabel(
        entry("a", "lunch", { recipeId: "r", servings: 0.999 }),
        null,
      ),
    ).toBe("Recipe · 1 portion");
    expect(
      entryPortionLabel(
        entry("a", "lunch", { mealId: "m", servings: 1.004 }),
        null,
      ),
    ).toBe("Saved meal");
  });

  it("falls back to servings for a food the device hasn't cached, or one without a usable serving", () => {
    expect(
      entryPortionLabel(
        entry("a", "lunch", { foodId: "f", servings: 1 }),
        null,
      ),
    ).toBe("1 serving");
    expect(
      entryPortionLabel(
        entry("a", "lunch", { foodId: "f", servings: 1.333 }),
        undefined,
      ),
    ).toBe("1.33 servings");
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 2 }), {
        servingSize: 0,
        servingUnit: "g",
      }),
    ).toBe("2 servings");
    expect(
      entryPortionLabel(entry("a", "lunch", { foodId: "f", servings: 2 }), {
        servingSize: 100,
        servingUnit: "  ",
      }),
    ).toBe("2 servings");
  });

  it("names the source for recipes, saved meals and one-off entries", () => {
    expect(
      entryPortionLabel(entry("a", "lunch", { recipeId: "r" }), null),
    ).toBe("Recipe · 1 portion");
    expect(
      entryPortionLabel(
        entry("a", "lunch", { recipeId: "r", servings: 2 }),
        null,
      ),
    ).toBe("Recipe · 2 portions");
    expect(entryPortionLabel(entry("a", "lunch", { mealId: "m" }), null)).toBe(
      "Saved meal",
    );
    expect(
      entryPortionLabel(
        entry("a", "lunch", { mealId: "m", servings: 2 }),
        null,
      ),
    ).toBe("Saved meal · 2 portions");
    expect(
      entryPortionLabel(entry("a", "lunch", { aiEstimated: true }), null),
    ).toBe("AI estimate");
    expect(entryPortionLabel(entry("a", "lunch"), null)).toBe("Quick log");
  });

  it("labels the Copy chip after the meal", () => {
    expect(copyYesterdayLabel("Pre-workout")).toBe(
      "Copy yesterday's pre-workout",
    );
    expect(copyYesterdayLabel("Lunch")).toBe("Copy yesterday's lunch");
  });

  it("finds the meals that held food on a cached day", () => {
    expect(mealIdsWithEntries(null, MEALS).size).toBe(0);
    const ids = mealIdsWithEntries(
      day([entry("a", "snack", { userMealId: "pre" }), entry("b", "lunch")]),
      MEALS,
    );
    expect([...ids].sort()).toEqual(["l", "pre"]);
  });

  it("treats an account created within the last day as new", () => {
    const now = new Date("2026-12-04T15:00:00.000Z");
    expect(isNewAccount("2026-12-04T09:00:00.000Z", now)).toBe(true);
    expect(isNewAccount("2026-12-03T15:00:01.000Z", now)).toBe(true);
    // Clock skew: a creation time a little ahead of the device still counts.
    expect(isNewAccount("2026-12-04T15:02:00.000Z", now)).toBe(true);
    // A day or more ago is an existing account.
    expect(isNewAccount("2026-12-03T15:00:00.000Z", now)).toBe(false);
    expect(isNewAccount("2026-01-01T00:00:00.000Z", now)).toBe(false);
    // Missing or unreadable: not new.
    expect(isNewAccount(null, now)).toBe(false);
    expect(isNewAccount(undefined, now)).toBe(false);
    expect(isNewAccount("", now)).toBe(false);
    expect(isNewAccount("not a date", now)).toBe(false);
  });

  it("carries the canvas first-day copy", () => {
    expect(FIRST_DAY_NOTE).toBe(
      "Scan, snap or search to log your first food. Tomorrow you can copy from today.",
    );
  });
});

describe("quickLogFromLabel (PER-176, canvas N2d)", () => {
  const food = (over: Record<string, unknown> = {}) => ({
    name: "Chicken tikka pieces",
    quantity: 1,
    unit: "pack",
    estimatedGrams: 240,
    kcal: 334.4,
    proteinG: 69,
    carbsG: 2,
    fatG: 5.04,
    ...over,
  });

  it("fills one item's name, amount and numbers", () => {
    expect(
      quickLogFromLabel({ foods: [food()], overallConfidence: 0.9 }),
    ).toEqual({
      values: {
        name: "Chicken tikka pieces",
        kcal: "334",
        protein: "69",
        carbs: "2",
        fat: "5",
      },
      amountLabel: "1 pack (240 g)",
      confidence: 0.9,
    });
  });

  it("writes a weighed amount as grams or ml, and a count without grams on its own", () => {
    const amount = (over: Record<string, unknown>) =>
      quickLogFromLabel({ foods: [food(over)], overallConfidence: 1 })!
        .amountLabel;
    expect(amount({ quantity: 330, unit: "ML", estimatedGrams: 330 })).toBe(
      "330 ml",
    );
    expect(amount({ quantity: 100, unit: "g" })).toBe("100 g");
    expect(amount({ quantity: 0, unit: " ", estimatedGrams: 52.6 })).toBe(
      "53 g",
    );
    expect(amount({ quantity: 1.25, unit: "bar", estimatedGrams: 0 })).toBe(
      "1.3 bar",
    );
  });

  it("adds several items together under their joined names, with the total weight", () => {
    const out = quickLogFromLabel({
      foods: [
        food({ name: "Rice", kcal: 200, proteinG: 4, carbsG: 44, fatG: 0.4 }),
        food({ name: " ", kcal: 100, proteinG: 1, carbsG: 1, fatG: -3 }),
        food({ name: "Curry", estimatedGrams: 160, kcal: 250.6 }),
      ],
      overallConfidence: 1.4,
    })!;
    expect(out.values).toEqual({
      name: "Rice, Curry",
      kcal: "551",
      protein: "74",
      carbs: "47",
      fat: "5.4",
    });
    expect(out.amountLabel).toBe("640 g");
    expect(out.confidence).toBe(1);
  });

  it("has no amount when several items have no weight, and caps the name", () => {
    const long = "x".repeat(60);
    const out = quickLogFromLabel({
      foods: [
        food({ name: long, estimatedGrams: 0 }),
        food({ name: long, estimatedGrams: 0 }),
      ],
      overallConfidence: -1,
    })!;
    expect(out.amountLabel).toBeNull();
    expect(out.values.name).toHaveLength(QUICK_LOG_NAME_MAX);
    expect(out.confidence).toBe(0);
  });

  it("is null when nothing was found", () => {
    expect(quickLogFromLabel({ foods: [], overallConfidence: 0.5 })).toBeNull();
  });
});

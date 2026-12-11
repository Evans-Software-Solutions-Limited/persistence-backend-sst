import { describe, expect, it } from "vitest";
import type { MealprintCandidate } from "../../../../repositories/mealprintCandidateRepository";
import {
  DAY_KCAL_TOLERANCE,
  fitPlanToTarget,
  isWithinDayTolerance,
  mealKcalBudgets,
} from "../fitPlanToTarget";
import { assessCompositionPortion, maxMealKcal } from "../portionPolicy";

function food(
  id: string,
  macros: { kcal: number; proteinG: number; carbsG: number; fatG: number },
  maxServings = 2,
): MealprintCandidate {
  return {
    kind: "food",
    id,
    name: id,
    ...macros,
    servingLabel: "1 serving",
    servingBasis: "declared",
    maxServings,
    allergenTags: [],
    categoryTags: [],
    isOwn: false,
  };
}

const sum = (
  meals: { candidateId: string; servings: number }[][],
  byId: ReadonlyMap<string, MealprintCandidate>,
) =>
  meals.flat().reduce(
    (acc, item) => {
      const c = byId.get(item.candidateId)!;
      return {
        kcal: acc.kcal + c.kcal * item.servings,
        proteinG: acc.proteinG + c.proteinG * item.servings,
        carbsG: acc.carbsG + c.carbsG * item.servings,
        fatG: acc.fatG + c.fatG * item.servings,
      };
    },
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

const mealKcal = (
  items: { candidateId: string; servings: number }[],
  byId: ReadonlyMap<string, MealprintCandidate>,
) =>
  items.reduce(
    (acc, item) => acc + byId.get(item.candidateId)!.kcal * item.servings,
    0,
  );

/**
 * Brad's staging day (10 Dec): 1,500 kcal / P150 C113 F50 across Breakfast,
 * Lunch, Snack, Pre-workout (an added meal → snack slot) and Dinner. The model
 * sized it at 2,417 kcal (P186 C183 F98) — 436 / 498 / 327 / 566 / 591 — and
 * four of five meals were over their one-plate ceiling.
 */
const BRAD = {
  target: { kcal: 1500, proteinG: 150, carbsG: 113, fatG: 50 },
  candidates: [
    food("porridge", { kcal: 106, proteinG: 3, carbsG: 18, fatG: 2 }),
    food("whey", { kcal: 120, proteinG: 24, carbsG: 3, fatG: 1.5 }),
    food("raspberry", { kcal: 29, proteinG: 1, carbsG: 6, fatG: 0.3 }),
    food("milk", { kcal: 74, proteinG: 7, carbsG: 7, fatG: 2.5 }),
    food("tikka", { kcal: 420, proteinG: 38, carbsG: 45, fatG: 10 }),
    food("kefir", { kcal: 156, proteinG: 8, carbsG: 20, fatG: 4.6 }),
    food("tuna", { kcal: 105, proteinG: 25, carbsG: 0, fatG: 1 }),
    food("bread", { kcal: 90, proteinG: 3, carbsG: 16, fatG: 1.5 }),
    food("babybel", { kcal: 42, proteinG: 5, carbsG: 0, fatG: 2.4 }),
    food("wings", { kcal: 460, proteinG: 30, carbsG: 20, fatG: 29 }),
    food("corn", { kcal: 212, proteinG: 4, carbsG: 26, fatG: 10 }),
    food("lamb", { kcal: 440, proteinG: 42, carbsG: 0, fatG: 30 }),
    food("salad", { kcal: 151, proteinG: 3, carbsG: 6, fatG: 13 }),
  ],
  meals: [
    {
      logSlot: "breakfast",
      items: [
        { candidateId: "porridge", servings: 2 },
        { candidateId: "whey", servings: 1 },
        { candidateId: "raspberry", servings: 1 },
        { candidateId: "milk", servings: 1 },
      ],
    },
    {
      logSlot: "lunch",
      items: [
        { candidateId: "tikka", servings: 1 },
        { candidateId: "kefir", servings: 0.5 },
      ],
    },
    {
      logSlot: "snack",
      items: [
        { candidateId: "tuna", servings: 1 },
        { candidateId: "bread", servings: 2 },
        { candidateId: "babybel", servings: 1 },
      ],
    },
    {
      logSlot: "snack",
      items: [
        { candidateId: "wings", servings: 1 },
        { candidateId: "corn", servings: 0.5 },
      ],
    },
    {
      logSlot: "dinner",
      items: [
        { candidateId: "lamb", servings: 1 },
        { candidateId: "salad", servings: 1 },
      ],
    },
  ],
};

describe("mealKcalBudgets", () => {
  it("gives a snack half a meal's share and sums to the day", () => {
    const budgets = mealKcalBudgets(
      ["breakfast", "lunch", "snack", "snack", "dinner"],
      1500,
      [450, 450, 250, 250, 450],
    );
    expect(budgets).toEqual([375, 375, 187.5, 187.5, 375]);
  });

  it("caps a share at its meal's ceiling and spreads the rest", () => {
    // 3,000 over 2 meals + 4 snacks: an even split gives meals 750, over the
    // 675 ceiling, so meals cap at 675 and the snacks share the other 1,650.
    const budgets = mealKcalBudgets(
      ["breakfast", "snack", "snack", "lunch", "snack", "snack"],
      3000,
      [675, 375, 375, 675, 375, 375],
    );
    expect(budgets).toEqual([675, 375, 375, 675, 375, 375]);
    expect(budgets.reduce((a, b) => a + b, 0)).toBe(2850);
  });
});

describe("fitPlanToTarget", () => {
  it("brings Brad's 2,417 kcal day onto the 1,500 kcal target with no meal over its ceiling", () => {
    const byId = new Map(BRAD.candidates.map((c) => [c.id, c]));
    const ceilings = BRAD.meals.map((meal) =>
      maxMealKcal({
        dailyKcal: 1500,
        mealsPerDay: 5,
        shape: meal.logSlot === "snack" ? "snack" : undefined,
      }),
    );
    // The reported day, before the fit: 2,417 kcal, four meals over ceiling.
    const before = sum(
      BRAD.meals.map((m) => [...m.items]),
      byId,
    );
    expect(Math.round(before.kcal)).toBe(2417);
    expect(
      BRAD.meals.filter(
        (meal, m) =>
          assessCompositionPortion({
            items: meal.items,
            candidates: byId,
            kcalCeiling: ceilings[m]!,
          }) !== null,
      ),
    ).toHaveLength(4);

    const fit = fitPlanToTarget({
      meals: BRAD.meals,
      candidates: byId,
      target: BRAD.target,
      ceilings,
    });

    expect(fit.adjusted).toBe(true);
    const after = sum(fit.meals, byId);
    expect(Math.abs(after.kcal - 1500)).toBeLessThanOrEqual(
      1500 * DAY_KCAL_TOLERANCE,
    );
    // Every meal is now acceptable as-is: no portion flag.
    fit.meals.forEach((items, m) => {
      expect(
        assessCompositionPortion({
          items,
          candidates: byId,
          kcalCeiling: ceilings[m]!,
        }),
      ).toBeNull();
    });
    // Each meal keeps its foods; only the amounts change, on the 0.25 grid.
    fit.meals.forEach((items, m) => {
      expect(items.map((i) => i.candidateId)).toEqual(
        BRAD.meals[m]!.items.map((i) => i.candidateId),
      );
      for (const item of items) {
        expect(item.servings * 4).toBe(Math.round(item.servings * 4));
        expect(item.servings).toBeGreaterThanOrEqual(0.25);
        expect(item.servings).toBeLessThanOrEqual(2);
      }
    });
    // Macros move towards the targets rather than just scaling down: a plain
    // ×0.62 scale would leave protein at ~115 g; the fit does better.
    expect(after.proteinG).toBeGreaterThan(before.proteinG * (1500 / 2417));
    // With these foods every total lands inside the day tolerance
    // (±7% kcal, ±10% per macro).
    expect(isWithinDayTolerance(after, BRAD.target)).toBe(true);
    expect(Math.abs(after.fatG - 50)).toBeLessThan(Math.abs(before.fatG - 50));
    expect(Math.abs(after.carbsG - 113)).toBeLessThan(
      Math.abs(before.carbsG - 113),
    );
  });

  it("scales an undersized day up to the target", () => {
    const c = food("chicken", { kcal: 300, proteinG: 30, carbsG: 25, fatG: 9 });
    const byId = new Map([[c.id, c]]);
    const meals = ["breakfast", "lunch", "dinner"].map((logSlot) => ({
      logSlot,
      items: [{ candidateId: "chicken", servings: 1 }],
    }));
    const fit = fitPlanToTarget({
      meals,
      candidates: byId,
      target: { kcal: 1800, proteinG: 180, carbsG: 150, fatG: 54 },
      ceilings: [810, 810, 810],
    });
    const after = sum(fit.meals, byId);
    expect(after.kcal).toBe(1800);
    expect(
      isWithinDayTolerance(after, {
        kcal: 1800,
        proteinG: 180,
        carbsG: 150,
        fatG: 54,
      }),
    ).toBe(true);
  });

  it("leaves a day already on target untouched (same item objects)", () => {
    const c = food("bowl", { kcal: 600, proteinG: 45, carbsG: 60, fatG: 18 });
    const byId = new Map([[c.id, c]]);
    const meals = ["breakfast", "lunch", "dinner"].map((logSlot) => ({
      logSlot,
      items: [{ candidateId: "bowl", servings: 1, extra: logSlot }],
    }));
    const fit = fitPlanToTarget({
      meals,
      candidates: byId,
      target: { kcal: 1850, proteinG: 135, carbsG: 180, fatG: 54 },
      ceilings: [900, 900, 900],
    });
    expect(fit.adjusted).toBe(false);
    fit.meals.forEach((items, m) => expect(items[0]).toBe(meals[m]!.items[0]));
  });

  it("keeps extra item fields when it re-sizes", () => {
    const c = food("bowl", { kcal: 600, proteinG: 45, carbsG: 60, fatG: 18 });
    const fit = fitPlanToTarget({
      meals: [
        {
          logSlot: "dinner",
          items: [{ candidateId: "bowl", servings: 2, kind: "food" }],
        },
      ],
      candidates: new Map([[c.id, c]]),
      target: { kcal: 600, proteinG: 45, carbsG: 60, fatG: 18 },
      ceilings: [700],
    });
    expect(fit.meals[0]).toEqual([
      { candidateId: "bowl", servings: 1, kind: "food" },
    ]);
  });

  it("pulls an item over its own servings maximum back into band, even counted twice in one meal", () => {
    const c = food("rice", { kcal: 200, proteinG: 4, carbsG: 44, fatG: 1 }, 2);
    const byId = new Map([[c.id, c]]);
    const fit = fitPlanToTarget({
      meals: [
        {
          logSlot: "lunch",
          items: [
            { candidateId: "rice", servings: 2 },
            { candidateId: "rice", servings: 2 },
          ],
        },
      ],
      candidates: byId,
      target: { kcal: 800, proteinG: 16, carbsG: 176, fatG: 4 },
      ceilings: [2000],
    });
    const servings = fit.meals[0]!.reduce((a, i) => a + i.servings, 0);
    expect(servings).toBeLessThanOrEqual(2);
    expect(
      assessCompositionPortion({
        items: fit.meals[0]!,
        candidates: byId,
        kcalCeiling: 2000,
      }),
    ).toBeNull();
  });

  it("never grows a meal past its ceiling to chase the day target", () => {
    const c = food("pasta", { kcal: 400, proteinG: 15, carbsG: 70, fatG: 6 });
    const byId = new Map([[c.id, c]]);
    const fit = fitPlanToTarget({
      meals: [
        { logSlot: "lunch", items: [{ candidateId: "pasta", servings: 1 }] },
        { logSlot: "snack", items: [{ candidateId: "pasta", servings: 1 }] },
      ],
      candidates: byId,
      target: { kcal: 3000, proteinG: 110, carbsG: 520, fatG: 45 },
      ceilings: [700, 300],
    });
    expect(mealKcal(fit.meals[0]!, byId)).toBeLessThanOrEqual(700);
    expect(mealKcal(fit.meals[1]!, byId)).toBeLessThanOrEqual(300);
  });

  it("leaves a meal over its ceiling only when its smallest portion is already over it", () => {
    const c = food("feast", {
      kcal: 2000,
      proteinG: 100,
      carbsG: 200,
      fatG: 80,
    });
    const byId = new Map([[c.id, c]]);
    const fit = fitPlanToTarget({
      meals: [
        { logSlot: "snack", items: [{ candidateId: "feast", servings: 1 }] },
      ],
      candidates: byId,
      target: { kcal: 375, proteinG: 30, carbsG: 40, fatG: 12 },
      ceilings: [375],
    });
    // 0.25 × 2,000 = 500 > 375: the best it can do, and still flagged.
    expect(fit.meals[0]).toEqual([{ candidateId: "feast", servings: 0.25 }]);
  });

  it("ignores an id it does not know rather than guessing its macros", () => {
    const c = food("oats", { kcal: 300, proteinG: 10, carbsG: 50, fatG: 6 });
    const fit = fitPlanToTarget({
      meals: [
        {
          logSlot: "breakfast",
          items: [
            { candidateId: "oats", servings: 2 },
            { candidateId: "ghost", servings: 3 },
          ],
        },
      ],
      candidates: new Map([[c.id, c]]),
      target: { kcal: 300, proteinG: 10, carbsG: 50, fatG: 6 },
      ceilings: [600],
    });
    expect(fit.meals[0]![0]!.servings).toBe(1);
    expect(fit.meals[0]![1]!.servings).toBe(3);
  });

  it("leaves a meal of unknown ids alone while fitting the rest", () => {
    const c = food("soup", { kcal: 300, proteinG: 15, carbsG: 30, fatG: 10 });
    const fit = fitPlanToTarget({
      meals: [
        { logSlot: "lunch", items: [{ candidateId: "ghost", servings: 1 }] },
        {
          logSlot: "dinner",
          items: [
            { candidateId: "ghost", servings: 1 },
            { candidateId: "soup", servings: 2 },
          ],
        },
      ],
      candidates: new Map([[c.id, c]]),
      target: { kcal: 300, proteinG: 15, carbsG: 30, fatG: 10 },
      ceilings: [400, 400],
    });
    expect(fit.meals[0]).toEqual([{ candidateId: "ghost", servings: 1 }]);
    expect(fit.meals[1]).toEqual([
      { candidateId: "ghost", servings: 1 },
      { candidateId: "soup", servings: 1 },
    ]);
  });

  it("stops trimming a repeated item once every copy is at the smallest portion", () => {
    const c = food(
      "bar",
      { kcal: 200, proteinG: 20, carbsG: 20, fatG: 6 },
      0.25,
    );
    const byId = new Map([[c.id, c]]);
    const fit = fitPlanToTarget({
      meals: [
        {
          logSlot: "snack",
          items: [
            { candidateId: "bar", servings: 1 },
            { candidateId: "bar", servings: 1 },
          ],
        },
      ],
      candidates: byId,
      target: { kcal: 100, proteinG: 10, carbsG: 10, fatG: 3 },
      ceilings: [250],
    });
    expect(fit.meals[0]!.map((i) => i.servings)).toEqual([0.25, 0.25]);
    // Two copies at 0.25 still sum past the 0.25 maximum: the portion check
    // keeps flagging it.
    expect(
      assessCompositionPortion({
        items: fit.meals[0]!,
        candidates: byId,
        kcalCeiling: 250,
      }),
    ).not.toBeNull();
  });

  it("trims the most energy-dense item first when a meal is over its ceiling", () => {
    const steak = food("steak", {
      kcal: 500,
      proteinG: 50,
      carbsG: 0,
      fatG: 30,
    });
    const greens = food("greens", {
      kcal: 50,
      proteinG: 3,
      carbsG: 8,
      fatG: 1,
    });
    const byId = new Map([
      [steak.id, steak],
      [greens.id, greens],
    ]);
    const fit = fitPlanToTarget({
      meals: [
        {
          logSlot: "dinner",
          items: [
            { candidateId: "greens", servings: 1 },
            { candidateId: "steak", servings: 1 },
            { candidateId: "ghost", servings: 1 },
          ],
        },
      ],
      candidates: byId,
      target: { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 },
      // Scaling 550 → 344 is ×0.625, which the 0.25 grid rounds UP to 0.75
      // (412 kcal, over the ceiling); the steak is the item that gives.
      ceilings: [344],
    });
    expect(mealKcal(fit.meals[0]!.slice(0, 2), byId)).toBeLessThanOrEqual(344);
    // The steak was cut to 0.5; the greedy step may then add greens under the ceiling.
    expect(fit.meals[0]![1]!.servings).toBe(0.5);
    expect(fit.meals[0]![2]!.servings).toBe(1);
  });

  it("treats a zero target as met and a missing ceiling as no ceiling", () => {
    expect(
      isWithinDayTolerance(
        { kcal: 1000, proteinG: 50, carbsG: 100, fatG: 30 },
        { kcal: 1000, proteinG: 0, carbsG: 0, fatG: 0 },
      ),
    ).toBe(true);
    expect(mealKcalBudgets(["lunch", "dinner"], 1000, [])).toEqual([500, 500]);
    const c = food("rice", { kcal: 200, proteinG: 4, carbsG: 44, fatG: 1 });
    const fit = fitPlanToTarget({
      meals: [
        { logSlot: "lunch", items: [{ candidateId: "rice", servings: 1 }] },
      ],
      candidates: new Map([[c.id, c]]),
      target: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      ceilings: [],
    });
    expect(fit.meals[0]![0]!.servings).toBe(1);
  });

  it("trades a step between foods to hit the macros once the calories are on target", () => {
    // Staging review, 11 Dec: "stuck to calories better, not quite on the
    // macros". Moving one item one step at a time stalls here — every single
    // step costs more in calories than it gains in macros — leaving a macro
    // more than 10% out. Trading a step (one food up, another down) keeps the
    // calories and closes the macros.
    const pool = [
      food("chicken", { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 }),
      food("rice", { kcal: 260, proteinG: 5, carbsG: 57, fatG: 0.6 }),
      food("salmon", { kcal: 280, proteinG: 25, carbsG: 0, fatG: 20 }),
      food("pasta", { kcal: 350, proteinG: 12, carbsG: 70, fatG: 2 }),
      food("yog", { kcal: 150, proteinG: 15, carbsG: 8, fatG: 6 }),
      food("oats", { kcal: 300, proteinG: 10, carbsG: 54, fatG: 6 }),
      food("banana", { kcal: 105, proteinG: 1, carbsG: 27, fatG: 0.4 }),
      food("whey", { kcal: 120, proteinG: 24, carbsG: 3, fatG: 1.5 }),
    ];
    const byId = new Map(pool.map((c) => [c.id, c]));
    const meals = [
      {
        logSlot: "breakfast",
        items: [
          { candidateId: "banana", servings: 1.75 },
          { candidateId: "whey", servings: 0.5 },
        ],
      },
      {
        logSlot: "lunch",
        items: [
          { candidateId: "rice", servings: 1.25 },
          { candidateId: "salmon", servings: 1.5 },
          { candidateId: "chicken", servings: 1.25 },
        ],
      },
      {
        logSlot: "dinner",
        items: [
          { candidateId: "pasta", servings: 1.25 },
          { candidateId: "yog", servings: 1.25 },
          { candidateId: "oats", servings: 0.25 },
        ],
      },
    ];
    const target = { kcal: 2080, proteinG: 158, carbsG: 198, fatG: 73 };
    const fit = fitPlanToTarget({
      meals,
      candidates: byId,
      target,
      ceilings: [936, 936, 936],
    });
    const after = sum(fit.meals, byId);
    expect(isWithinDayTolerance(after, target)).toBe(true);
    // Some meal both gained and lost an item step: a trade, not a rescale.
    const moved = fit.meals.flatMap((items, m) =>
      items.map((item, i) => item.servings - meals[m]!.items[i]!.servings),
    );
    expect(moved.some((d) => d > 0)).toBe(true);
    expect(moved.some((d) => d < 0)).toBe(true);
  });

  it("is deterministic", () => {
    const byId = new Map(BRAD.candidates.map((c) => [c.id, c]));
    const run = () =>
      fitPlanToTarget({
        meals: BRAD.meals,
        candidates: byId,
        target: BRAD.target,
        ceilings: [450, 450, 250, 250, 450],
      }).meals;
    expect(run()).toEqual(run());
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@persistence/db/client", () => ({ getDb: () => null }));

import { planMealsThisWeek } from "../assignments";

/** PER-219: K2a "Plan meals logged 19 / 24". */
describe("planMealsThisWeek", () => {
  const meals = ["m1", "m2", "m3", "m4"];

  it("counts a meal once a day, out of every meal on each day used", () => {
    expect(
      planMealsThisWeek(meals, [
        { day: "2026-10-27", planMealId: "m1" },
        { day: "2026-10-27", planMealId: "m1" },
        { day: "2026-10-27", planMealId: "m2" },
        { day: "2026-10-26", planMealId: "m4" },
      ]),
    ).toEqual({ logged: 3, expected: 8 });
  });

  it("ignores entries with no plan meal or a meal no longer in the plan", () => {
    expect(
      planMealsThisWeek(meals, [
        { day: "2026-10-27", planMealId: null },
        { day: "2026-10-26", planMealId: "gone" },
      ]),
    ).toEqual({ logged: 0, expected: 0 });
  });

  it("is zero with nothing logged", () => {
    expect(planMealsThisWeek(meals, [])).toEqual({ logged: 0, expected: 0 });
  });
});

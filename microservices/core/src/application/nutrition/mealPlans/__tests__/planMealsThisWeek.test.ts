import { describe, expect, it, vi } from "vitest";

vi.mock("@persistence/db/client", () => ({ getDb: () => null }));

import { planMealsThisWeek } from "../assignments";

/** PER-219: K2a "Plan meals logged 19 / 24". */
describe("planMealsThisWeek", () => {
  it("counts a meal slot once a day, out of every meal on each day used", () => {
    expect(
      planMealsThisWeek(4, [
        { day: "2026-10-27", mealSlot: "breakfast" },
        { day: "2026-10-27", mealSlot: "lunch" },
        { day: "2026-10-26", mealSlot: "dinner" },
      ]),
    ).toEqual({ logged: 3, expected: 8 });
  });

  it("caps each day at the plan's current meal count (never over 100%)", () => {
    // The plan was cut to two meals after the client logged four slots.
    expect(
      planMealsThisWeek(2, [
        { day: "2026-10-27", mealSlot: "breakfast" },
        { day: "2026-10-27", mealSlot: "lunch" },
        { day: "2026-10-27", mealSlot: "snack" },
        { day: "2026-10-27", mealSlot: "dinner" },
        { day: "2026-10-26", mealSlot: "lunch" },
      ]),
    ).toEqual({ logged: 3, expected: 4 });
  });

  it("is zero with nothing logged, or a plan with no meals", () => {
    expect(planMealsThisWeek(4, [])).toEqual({ logged: 0, expected: 0 });
    expect(
      planMealsThisWeek(0, [{ day: "2026-10-27", mealSlot: "lunch" }]),
    ).toEqual({ logged: 0, expected: 0 });
  });
});

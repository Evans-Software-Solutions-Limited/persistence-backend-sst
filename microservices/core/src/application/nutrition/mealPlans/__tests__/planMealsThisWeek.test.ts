import { describe, expect, it, vi } from "vitest";

vi.mock("@persistence/db/client", () => ({ getDb: () => null }));

import { planMealsThisWeek } from "../assignments";

/** PER-219: K2a "Plan meals logged 19 / 24", against the plan's slots. */
describe("planMealsThisWeek", () => {
  const FOUR = ["breakfast", "lunch", "snack", "dinner"];

  it("counts a plan slot once a day, out of the plan's slots on each day used", () => {
    expect(
      planMealsThisWeek(FOUR, [
        { day: "2026-10-27", mealSlot: "breakfast" },
        { day: "2026-10-27", mealSlot: "lunch" },
        { day: "2026-10-26", mealSlot: "dinner" },
      ]),
    ).toEqual({ logged: 3, expected: 8 });
  });

  it("a 5-meal plan with two snacks, every slot logged all week, reads 100%", () => {
    const plan = ["breakfast", "snack", "lunch", "snack", "dinner"];
    const days = Array.from({ length: 7 }, (_, i) => `2026-10-2${i}`);
    const logged = days.flatMap((day) =>
      plan.map((mealSlot) => ({ day, mealSlot })),
    );
    expect(planMealsThisWeek(plan, logged)).toEqual({
      logged: 28,
      expected: 28,
    });
  });

  it("a slot not in the plan never counts (breakfast + lunch plan, breakfast + dinner logged)", () => {
    expect(
      planMealsThisWeek(
        ["breakfast", "lunch"],
        [
          { day: "2026-10-27", mealSlot: "breakfast" },
          { day: "2026-10-27", mealSlot: "dinner" },
        ],
      ),
    ).toEqual({ logged: 1, expected: 2 });
  });

  it("never reads over 100% after the plan shrinks", () => {
    // Four slots logged, then the plan was cut to breakfast and lunch.
    expect(
      planMealsThisWeek(
        ["breakfast", "lunch"],
        FOUR.map((mealSlot) => ({ day: "2026-10-27", mealSlot })),
      ),
    ).toEqual({ logged: 2, expected: 2 });
  });

  it("is zero with nothing logged, or a plan with no meals", () => {
    expect(planMealsThisWeek(FOUR, [])).toEqual({ logged: 0, expected: 0 });
    expect(
      planMealsThisWeek([], [{ day: "2026-10-27", mealSlot: "lunch" }]),
    ).toEqual({ logged: 0, expected: 0 });
  });
});

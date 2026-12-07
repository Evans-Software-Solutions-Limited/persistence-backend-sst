import {
  habitStats,
  habitTitle,
  habitsTabView,
} from "@/domain/services/coachClientHabits.service";
import type { CoachClientHabit } from "@/domain/models/coachClientHabits";

const days = (pattern: string) => [...pattern].map((c) => c === "x");

function habit(over: Partial<CoachClientHabit>): CoachClientHabit {
  return {
    goalId: "g",
    category: "steps",
    label: "Steps",
    targetValue: 8000,
    unit: "steps",
    period: "daily",
    daysDone: 0,
    days: [],
    ...over,
  };
}

describe("habitTitle (C3.5d)", () => {
  it("words the target as the canvas does", () => {
    expect(habitTitle(habit({}))).toBe("Steps 8,000");
    expect(
      habitTitle(habit({ label: "Water", targetValue: 3, unit: "L" })),
    ).toBe("Water 3 L");
    expect(
      habitTitle(habit({ label: "Sleep", targetValue: 7, unit: "h" })),
    ).toBe("Sleep 7 h");
    expect(habitTitle(habit({ label: "Gym", targetValue: 3, unit: "x" }))).toBe(
      "Gym 3×",
    );
    expect(
      habitTitle(habit({ label: "Water", targetValue: 1, unit: "l" })),
    ).toBe("Water 1 L");
    expect(
      habitTitle(habit({ label: "Water", targetValue: 0.5, unit: "l" })),
    ).toBe("Water 0.5 L");
    expect(
      habitTitle(habit({ label: "Protein", targetValue: 150, unit: "g" })),
    ).toBe("Protein 150 g");
    expect(
      habitTitle(habit({ label: "Creatine", targetValue: null, unit: "" })),
    ).toBe("Creatine");
  });
});

describe("habitStats", () => {
  it("is zero with no habits", () => {
    expect(habitStats([])).toEqual({
      thisWeek: { done: 0, of: 0 },
      bestStreak: 0,
    });
  });

  it("scores daily habits: this week out of 7 each, and the longest all-done run", () => {
    // 14 days; the last 7 are this week.
    const a = habit({ goalId: "a", days: days("xxxx.xxxxxxxxx") });
    const b = habit({ goalId: "b", days: days("xxxxxxxx.xxxxx") });
    const s = habitStats([a, b]);
    expect(s.thisWeek).toEqual({ done: 13, of: 14 });
    // Days 9–13 (5 in a row) are done in both.
    expect(s.bestStreak).toBe(5);
  });

  it("scores a weekly habit by sessions against its target (weekMet)", () => {
    const gym = habit({
      goalId: "gym",
      category: "gym",
      label: "Gym",
      targetValue: 3,
      unit: "x",
      period: "weekly",
      // Week 1: two sessions on one day + one more = met. Week 2: one = not.
      days: days("x...x.." + "x......"),
      sessions: [2, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    });
    const s = habitStats([gym]);
    expect(s.thisWeek).toEqual({ done: 1, of: 3 });
    // Every day of the met week counts towards the streak.
    expect(s.bestStreak).toBe(7);
  });

  it("habits with no days yet score nothing", () => {
    const s = habitStats([
      habit({ days: [] }),
      habit({ goalId: "gym", period: "weekly", targetValue: null, days: [] }),
    ]);
    expect(s).toEqual({ thisWeek: { done: 0, of: 1 }, bestStreak: 0 });
  });

  it("without sessions, a weekly habit counts its done days", () => {
    const gym = habit({
      period: "weekly",
      targetValue: 2,
      days: days("x.x...."),
    });
    expect(habitStats([gym]).thisWeek).toEqual({ done: 2, of: 2 });
  });
});

describe("habitsTabView", () => {
  it("shows the last 14 of 28 days per habit, and the strip over all 28", () => {
    const view = habitsTabView({
      from: "2026-11-09",
      to: "2026-12-06",
      habits: [
        habit({
          goalId: "s",
          days: days("..............xxxx.xxx.xxxxx"),
        }),
      ],
      asOf: "2026-12-07T10:00:00Z",
    });
    expect(view.rows).toHaveLength(1);
    const row = view.rows[0]!;
    expect(row.squares).toHaveLength(14);
    expect(row.count).toBe("12/14");
    expect(row.title).toBe("Steps 8,000");
    expect(row.label).toBe("Steps 8,000: done 12 of the last 14 days");
    expect(view.thisWeek).toEqual({ done: 6, of: 7 });
    expect(view.bestStreak).toBe(5);
  });
});

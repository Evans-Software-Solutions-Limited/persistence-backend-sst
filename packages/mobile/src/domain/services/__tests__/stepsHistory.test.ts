import {
  hasSteps,
  STEPS_RANGE_DAYS,
  STEPS_READ_DAYS,
  stepsDays,
  stepsGoal,
} from "../stepsHistory";
import {
  mergeHabitConfigs,
  type HabitConfig,
} from "@/domain/models/habit-config";

/** The ISO stamp the port gives a bucket: local start of that day. */
const startOf = (y: number, m: number, d: number) =>
  new Date(y, m - 1, d).toISOString();

const NOW = new Date(2026, 11, 15, 18, 30);

describe("stepsDays", () => {
  it("returns exactly N local days ending today, oldest first, gaps as null", () => {
    const days = stepsDays(
      [
        { date: startOf(2026, 12, 13), steps: 4000 },
        { date: startOf(2026, 12, 15), steps: 9000 },
      ],
      3,
      NOW,
    );
    expect(days).toEqual([
      { day: "2026-12-13", steps: 4000 },
      { day: "2026-12-14", steps: null },
      { day: "2026-12-15", steps: 9000 },
    ]);
  });

  it("spans month boundaries and drops buckets outside the range or unparseable", () => {
    const days = stepsDays(
      [
        { date: startOf(2026, 11, 1), steps: 100 },
        { date: startOf(2026, 11, 30), steps: 300 },
        { date: "not a date", steps: 999 },
      ],
      STEPS_RANGE_DAYS["1m"],
      NOW,
    );
    expect(days).toHaveLength(30);
    expect(days[0]!.day).toBe("2026-11-16");
    expect(days.at(-1)!.day).toBe("2026-12-15");
    expect(days.find((d) => d.day === "2026-11-30")!.steps).toBe(300);
    expect(days.filter((d) => d.steps != null)).toHaveLength(1);
  });

  it("gives every range its day count, and nothing for zero days", () => {
    expect(stepsDays([], STEPS_RANGE_DAYS["3m"], NOW)).toHaveLength(90);
    expect(stepsDays([], STEPS_RANGE_DAYS["12m"], NOW)).toHaveLength(365);
    expect(STEPS_READ_DAYS).toBe(365);
    expect(stepsDays([], 0, NOW)).toEqual([]);
  });

  it("defaults to the current day", () => {
    const days = stepsDays([], 1);
    const t = new Date();
    expect(days[0]!.day).toBe(
      `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`,
    );
  });
});

describe("hasSteps", () => {
  it("knows when a range has any steps", () => {
    expect(
      hasSteps([
        { day: "a", steps: 1000 },
        { day: "b", steps: null },
      ]),
    ).toBe(true);
    expect(
      hasSteps([
        { day: "a", steps: 0 },
        { day: "b", steps: null },
      ]),
    ).toBe(false);
  });
});

describe("stepsGoal", () => {
  const withSteps = (over: Partial<HabitConfig>): HabitConfig[] =>
    mergeHabitConfigs([]).map((c) =>
      c.category === "steps" ? { ...c, ...over } : c,
    );

  it("is the daily target when the steps habit is on", () => {
    expect(
      stepsGoal(
        withSteps({ enabled: true, targetValue: 8000, period: "daily" }),
      ),
    ).toBe(8000);
  });

  it("is null when the habit is off, weekly, zero or missing", () => {
    expect(
      stepsGoal(withSteps({ enabled: false, targetValue: 8000 })),
    ).toBeNull();
    expect(
      stepsGoal(
        withSteps({ enabled: true, targetValue: 8000, period: "weekly" }),
      ),
    ).toBeNull();
    expect(
      stepsGoal(withSteps({ enabled: true, targetValue: 0, period: "daily" })),
    ).toBeNull();
    expect(stepsGoal([])).toBeNull();
  });
});

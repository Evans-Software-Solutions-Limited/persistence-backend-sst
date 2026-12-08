import { describe, expect, it } from "vitest";
import type { TrainingSession } from "@persistence/training-metrics";
import {
  calorieResult,
  historyMonthModel,
  parseDate,
  parseDays,
  parseMonth,
  recapWindows,
  resolveDayTargets,
  trainingReviewModel,
} from "../trainingReadModels";
import { isoDay, type WindowRecord } from "../trainingReadRepository";

describe("query parsing", () => {
  it.each([
    [undefined, 7],
    ["", 7],
    ["1", 1],
    ["92", 92],
    ["0", null],
    ["93", null],
    ["-1", null],
    ["7d", null],
  ])("days %p → %p", (raw, out) => {
    expect(parseDays(raw)).toBe(out);
  });

  it("knows each month's length, leap years included", () => {
    expect(parseMonth("2028-02")).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
    expect(parseMonth("2026-02")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(parseMonth("2026-12")?.to).toBe("2026-12-31");
    expect(parseMonth("2026-00")).toBeNull();
  });

  it("accepts only real days", () => {
    expect(parseDate("2028-02-29")).toBe("2028-02-29");
    expect(parseDate("2026-02-29")).toBeNull();
    expect(parseDate("2026-04-31")).toBeNull();
  });
});

describe("recapWindows", () => {
  const now = new Date("2026-01-14T10:00:00Z");
  it("goes back across the new year", () => {
    expect(recapWindows("month", now, "Europe/London")).toEqual({
      current: { from: "2026-01-01", to: "2026-01-14" },
      previous: { from: "2025-12-01", to: "2025-12-31" },
    });
    expect(recapWindows("3months", now, "Europe/London")).toEqual({
      current: { from: "2025-11-01", to: "2026-01-14" },
      previous: { from: "2025-08-01", to: "2025-10-31" },
    });
  });

  it("starts the week on the owner's Monday", () => {
    // 23:30 UTC Sunday is already Monday in Auckland.
    const sunNight = new Date("2026-01-18T23:30:00Z");
    expect(recapWindows("week", sunNight, "Europe/London").current.from).toBe(
      "2026-01-12",
    );
    expect(recapWindows("week", sunNight, "Pacific/Auckland").current).toEqual({
      from: "2026-01-19",
      to: "2026-01-19",
    });
  });
});

describe("calorieResult (design B ±10%)", () => {
  it.each([
    [null, 2000, "notLogged"],
    [1800, null, "noTarget"],
    [1800, 0, "noTarget"],
    [1800, 2000, "on"],
    [2200, 2000, "on"],
    [2201, 2000, "over"],
    [1799, 2000, "under"],
  ] as const)("%p kcal vs %p → %p", (kcal, target, out) => {
    expect(calorieResult(kcal, target)).toBe(out);
  });
});

describe("historyMonthModel", () => {
  it("keeps only days inside the month that have something logged", () => {
    const m = historyMonthModel({
      month: "2026-11",
      window: { from: "2026-11-01", to: "2026-11-30" },
      timezone: "Europe/London",
      sessions: [],
      logs: new Map([
        [
          "2026-10-31",
          {
            date: "2026-10-31",
            kcal: 100,
            waterCups: 0,
            steps: null,
            weightKg: null,
            habits: [],
            sleepHours: null,
          },
        ],
        [
          "2026-11-02",
          {
            date: "2026-11-02",
            kcal: 0,
            waterCups: 0,
            steps: null,
            weightKg: null,
            habits: [],
            sleepHours: null,
          },
        ],
        [
          "2026-11-03",
          {
            date: "2026-11-03",
            kcal: 0,
            waterCups: 2,
            steps: null,
            weightKg: null,
            habits: [],
            sleepHours: null,
          },
        ],
      ]),
      targets: new Map([
        ["2026-11-01", { dailyKcal: 2000, source: "history" as const }],
      ]),
      asOf: "2026-11-21T10:00:00.000Z",
    });
    expect(m.loggedDays).toEqual(["2026-11-03"]);
    expect(m.days[0]).toMatchObject({ food: true, workouts: 0 });
    expect(m.targets).toEqual([
      { date: "2026-11-01", targetKcal: 2000, targetSource: "history" },
    ]);
  });

  it("sends targets only for days up to today in the owner's time zone (PER-240)", () => {
    const t = { dailyKcal: 2000, source: "history" as const };
    const m = historyMonthModel({
      month: "2026-12",
      window: { from: "2026-12-01", to: "2026-12-31" },
      timezone: "Pacific/Auckland",
      sessions: [],
      logs: new Map(),
      targets: new Map([
        ["2026-12-01", t],
        ["2026-12-02", t],
        ["2026-12-03", t],
        ["2026-12-04", t],
      ]),
      // 12:00 UTC on 1 Dec is already 2 Dec in Auckland.
      asOf: "2026-12-01T12:00:00.000Z",
    });
    expect(m.targets.map((x) => x.date)).toEqual(["2026-12-01", "2026-12-02"]);
  });
});

describe("resolveDayTargets (PER-240)", () => {
  const window = { from: "2026-11-09", to: "2026-11-12" };
  const kcal = (m: Map<string, { dailyKcal: number | null }>) =>
    [...m].map(([d, t]) => [d, t.dailyKcal]);

  it("judges the days before and after a change against their own target", () => {
    const m = resolveDayTargets({
      window,
      before: { day: "2026-11-01", dailyKcal: 2000 },
      within: [{ day: "2026-11-11", dailyKcal: 2400 }],
      earliest: { day: "2026-11-01", dailyKcal: 2000 },
      current: 2400,
    });
    expect(kcal(m)).toEqual([
      ["2026-11-09", 2000],
      ["2026-11-10", 2000],
      ["2026-11-11", 2400],
      ["2026-11-12", 2400],
    ]);
    expect(m.get("2026-11-09")!.source).toBe("history");
  });

  it("takes the day's last change when there are two that day", () => {
    const m = resolveDayTargets({
      window: { from: "2026-11-10", to: "2026-11-10" },
      before: null,
      within: [
        { day: "2026-11-10", dailyKcal: 1800 },
        { day: "2026-11-10", dailyKcal: 2100 },
      ],
      earliest: { day: "2026-11-10", dailyKcal: 1800 },
      current: 2100,
    });
    expect(m.get("2026-11-10")).toEqual({
      dailyKcal: 2100,
      source: "history",
    });
  });

  it("gives a day before any history the earliest known target", () => {
    const m = resolveDayTargets({
      window,
      before: null,
      within: [{ day: "2026-11-11", dailyKcal: 2400 }],
      earliest: { day: "2026-11-11", dailyKcal: 2400 },
      current: 2600,
    });
    expect(kcal(m)).toEqual([
      ["2026-11-09", 2400],
      ["2026-11-10", 2400],
      ["2026-11-11", 2400],
      ["2026-11-12", 2400],
    ]);
    // History that starts after the window: still the earliest known.
    const later = resolveDayTargets({
      window,
      before: null,
      within: [],
      earliest: { day: "2026-12-01", dailyKcal: 1900 },
      current: 2600,
    });
    expect(later.get("2026-11-12")).toEqual({
      dailyKcal: 1900,
      source: "history",
    });
  });

  it("uses the current target when there is no history at all", () => {
    const m = resolveDayTargets({
      window,
      before: null,
      within: [],
      earliest: null,
      current: 2200,
    });
    expect([...m.values()]).toEqual(
      Array(4).fill({ dailyKcal: 2200, source: "current" }),
    );
    const none = resolveDayTargets({
      window: { from: "2026-11-09", to: "2026-11-09" },
      before: null,
      within: [],
      earliest: null,
      current: null,
    });
    expect(none.get("2026-11-09")).toEqual({
      dailyKcal: null,
      source: "current",
    });
  });
});

describe("trainingReviewModel edges", () => {
  const session: TrainingSession = {
    id: "s1",
    name: "S",
    startedAt: "2026-11-20T10:00:00.000Z",
    completedAt: "2026-11-20T11:00:00.000Z",
    durationSeconds: null,
    exercises: [
      {
        exerciseId: "neck",
        name: "Neck curl",
        isSubstituted: false,
        // A muscle the page has no group for trains nothing.
        primary: ["neck"],
        secondary: [],
        sets: [{ id: "n1", isCompleted: true, reps: 5, weightKg: 20 }],
      },
      {
        exerciseId: "skipped",
        name: "Skipped",
        isSubstituted: false,
        skipped: true,
        primary: ["chest"],
        secondary: [],
        sets: [{ id: "k1", isCompleted: true, reps: 5, weightKg: 20 }],
      },
    ],
  };
  const record: WindowRecord = {
    exerciseId: "elsewhere",
    exerciseName: "Lift from before the window",
    recordType: "1rm",
    value: 100,
    achievedAt: "2026-11-21T10:00:00.000Z",
    sessionId: null,
    setId: null,
  };
  const model = trainingReviewModel({
    window: "7d",
    windows: {
      review: { from: "2026-11-16", to: "2026-11-22" },
      strength: { from: "2026-10-26", to: "2026-11-22" },
      week: { from: "2026-11-16", to: "2026-11-22" },
    },
    timezone: "Europe/London",
    bodyType: "male",
    sessions: [session],
    records: [record],
    asOf: "x",
  });

  it("credits nothing for unknown muscles or skipped exercises", () => {
    expect(model.worked).toEqual([]);
    expect(model.strength).toEqual([]);
  });

  it("still lists a record whose lift isn't in the window, with no muscles", () => {
    expect(model.prsHit).toEqual([{ ...record, muscles: [] }]);
  });
});

describe("isoDay", () => {
  it("reads both driver shapes", () => {
    expect(isoDay(new Date("2026-11-18T00:00:00Z"))).toBe("2026-11-18");
    expect(isoDay("2026-11-18")).toBe("2026-11-18");
  });
});

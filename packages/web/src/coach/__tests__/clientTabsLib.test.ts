import { describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() =>
  vi.fn(async (path: string, _init?: RequestInit) => ({ data: { path } })),
);
vi.mock("../api/coachApi", () => ({ coachFetch }));

import {
  chartGeometry,
  habitPlan,
  habitStats,
  habitsToAdd,
  measureTable,
  noteCounts,
  toNum,
  weekText,
  weeksLogged,
} from "../clients/tabs/lib";
import {
  EMPTY_MEASUREMENT,
  measurementInput,
  measurementResolver,
  noteResolver,
  habitResolver,
} from "../clients/tabs/forms";
import { clientTabsApi } from "../clients/tabs/api";
import type { HabitsMonth, Measurement } from "../clients/tabs/types";

/** PER-218: the Body, Habits and Notes tabs' sums, words, forms and routes. */

type Habit = HabitsMonth["habits"][number];
const habit = (over: Partial<Habit>): Habit => ({
  goalId: "g",
  category: "steps",
  label: "Steps",
  targetValue: 8000,
  unit: "steps",
  daysDone: 0,
  days: [],
  ...over,
});

const m = (over: Partial<Measurement>): Measurement => ({
  id: "x",
  measuredAt: null,
  weightKg: null,
  bodyFatPercentage: null,
  chestCm: null,
  waistCm: null,
  hipsCm: null,
  leftArmCm: null,
  rightArmCm: null,
  leftThighCm: null,
  rightThighCm: null,
  ...over,
});

describe("Body sums", () => {
  it("toNum reads numbers and numeric strings, else null", () => {
    expect(toNum("82.4")).toBe(82.4);
    expect(toNum(3)).toBe(3);
    expect(toNum("")).toBeNull();
    expect(toNum(null)).toBeNull();
    expect(toNum(undefined)).toBeNull();
    expect(toNum("lots")).toBeNull();
  });

  it("measureTable: no week change without an earlier reading that week; undated rows ignored", () => {
    const t = measureTable([
      m({
        id: "a",
        measuredAt: "2026-10-26T08:00:00Z",
        weightKg: "82.4",
        rightThighCm: "61",
      }),
      m({ id: "b", measuredAt: null, weightKg: "99" }),
      m({ id: "c", measuredAt: "2026-10-10T08:00:00Z", weightKg: "81" }),
    ]);
    expect(t.latestAt).toBe("2026-10-26T08:00:00Z");
    expect(t.rows).toEqual([
      {
        key: "weight",
        label: "Weight",
        unit: "kg",
        now: 82.4,
        week: null,
        start: 81,
      },
      {
        key: "thigh",
        label: "Thigh",
        unit: "cm",
        now: 61,
        week: null,
        start: 61,
      },
    ]);
    expect(measureTable([])).toEqual({ rows: [], latestAt: null });
  });

  it("weekText words a change or its absence", () => {
    expect(weekText(null)).toBe("—");
    expect(weekText(0.5)).toBe("+0.5");
    expect(weekText(-0.1)).toBe("−0.1");
    expect(weekText(0)).toBe("0");
  });

  it("weeksLogged counts Monday-to-Sunday weeks with a weigh-in", () => {
    // Sun 25 Oct and Mon 26 Oct 2026 fall in different weeks.
    expect(weeksLogged([{ date: "2026-10-25" }, { date: "2026-10-26" }])).toBe(
      2,
    );
    // Mon 26 Oct and Sun 1 Nov share one.
    expect(weeksLogged([{ date: "2026-10-26" }, { date: "2026-11-01" }])).toBe(
      1,
    );
    expect(weeksLogged([])).toBe(0);
  });

  it("chartGeometry needs two points; one day or flat values don't divide by zero", () => {
    expect(chartGeometry([{ date: "2026-10-26", kg: 80 }], 84)).toBeNull();
    const g = chartGeometry(
      [
        { date: "2026-10-26", kg: 80 },
        { date: "2026-10-26", kg: 80 },
      ],
      null,
    )!;
    expect(g.targetY).toBeNull();
    expect(g.path).toBe("M4.0 187.0 L4.0 187.0");
    const t = chartGeometry(
      [
        { date: "2026-10-01", kg: 80 },
        { date: "2026-10-31", kg: 82 },
      ],
      84,
    )!;
    expect(t.targetY).toBeCloseTo(22, 0);
    expect(t.last.x).toBe(636);
  });
});

describe("Habits sums", () => {
  it("habitStats over no habits is all zero", () => {
    expect(habitStats([])).toEqual({
      thisWeek: { done: 0, of: 0 },
      avgPct: 0,
      bestStreak: 0,
    });
  });

  it("habitStats over a 7-day read (an API before PER-218)", () => {
    const s = habitStats([
      habit({ days: [true, true, false, true, true, true, false] }),
    ]);
    expect(s).toEqual({
      thisWeek: { done: 5, of: 7 },
      avgPct: 71,
      bestStreak: 3,
    });
  });

  it("habitStats scores a weekly habit (Gym) against its weekly target, as weekMet does", () => {
    const T = true;
    const F = false;
    const steps = habit({ days: Array<boolean>(14).fill(true) });
    // 3× a week: 3 sessions last week, 4 this week (counts 3 of 3). Rest
    // days don't break the streak because each week was met.
    const gym = habit({
      category: "gym",
      label: "Gym",
      targetValue: 3,
      unit: "x",
      period: "weekly",
      days: [T, F, T, F, T, F, F, T, T, F, T, F, T, F],
    });
    expect(habitStats([steps, gym])).toEqual({
      thisWeek: { done: 10, of: 10 },
      avgPct: 100,
      bestStreak: 14,
    });

    // This week short of the target: 2 of 3, and the streak stops at the
    // end of the last met week.
    const short = {
      ...gym,
      days: [T, F, T, F, T, F, F, T, F, F, T, F, F, F],
    };
    expect(habitStats([steps, short])).toEqual({
      thisWeek: { done: 9, of: 10 },
      avgPct: 95,
      bestStreak: 7,
    });

    // No target reads as once a week; a part week at the start is its own
    // block (10 days: 3, then 7).
    const once = habit({
      period: "weekly",
      targetValue: null,
      days: [F, F, F, F, F, F, F, F, F, T],
    });
    expect(habitStats([once])).toEqual({
      thisWeek: { done: 1, of: 1 },
      avgPct: 50,
      bestStreak: 7,
    });
  });

  it("habitStats counts a weekly habit's sessions, so two on one day count twice (weekMet)", () => {
    const T = true;
    const F = false;
    // "4x a week": 3 days but 4 sessions. The server's weekMet says met.
    const gym = habit({
      category: "gym",
      targetValue: 4,
      period: "weekly",
      days: [F, T, F, T, F, T, F],
      sessions: [0, 2, 0, 1, 0, 1, 0],
    });
    expect(habitStats([gym])).toEqual({
      thisWeek: { done: 4, of: 4 },
      avgPct: 100,
      bestStreak: 7,
    });
    // Counting days alone would miss the target.
    const { sessions: _drop, ...daysOnly } = gym;
    expect(habitStats([daysOnly])).toEqual({
      thisWeek: { done: 3, of: 4 },
      avgPct: 75,
      bestStreak: 0,
    });
  });

  it("habitPlan words a daily, weekly or untargeted habit", () => {
    expect(habitPlan(habit({}))).toBe("8,000 a day");
    expect(
      habitPlan(habit({ targetValue: 3, unit: "x", period: "weekly" })),
    ).toBe("3× a week");
    expect(habitPlan(habit({ targetValue: 7, unit: "h" }))).toBe("7 h a day");
    expect(habitPlan(habit({ targetValue: null }))).toBe("Daily");
    expect(habitPlan(habit({ targetValue: null, period: "weekly" }))).toBe(
      "Weekly",
    );
  });

  it("habitsToAdd leaves out what's set", () => {
    expect(
      habitsToAdd([
        habit({ category: "steps" }),
        habit({ category: "gym" }),
      ]).map((c) => c.category),
    ).toEqual(["water", "sleep"]);
  });
});

describe("Notes sums", () => {
  it("noteCounts counts each kind", () => {
    expect(
      noteCounts([
        { id: "1", kind: "private", at: "x", text: "a" },
        { id: "2", kind: "session", at: "x", text: "b" },
      ]),
    ).toEqual({ all: 2, private: 1, brief: 0, session: 1 });
  });
});

describe("forms", () => {
  const check = async (
    resolver:
      | typeof measurementResolver
      | typeof noteResolver
      | typeof habitResolver,
    values: object,
  ) =>
    (
      await (
        resolver as (
          v: object,
          c: unknown,
          o: object,
        ) => Promise<{ errors: Record<string, { message?: string }> }>
      )(values, undefined, { fields: {}, shouldUseNativeValidation: false })
    ).errors;

  it("measurementInput sends only the filled fields as numbers", () => {
    expect(
      measurementInput({
        ...EMPTY_MEASUREMENT,
        weightKg: "82.5",
        hipsCm: " 98 ",
        waistCm: "80,5",
      }),
    ).toEqual({ weightKg: 82.5, hipsCm: 98, waistCm: 80.5 });
  });

  it("a measurement out of range or not a number is refused", async () => {
    const errors = await check(measurementResolver, {
      ...EMPTY_MEASUREMENT,
      bodyFatPercentage: "abc",
    });
    expect(errors.bodyFatPercentage?.message).toBe("Body fat: enter 1–75 %.");
  });

  it("a private note over 4,000 characters is refused", async () => {
    const errors = await check(noteResolver, {
      mode: "private",
      text: "x".repeat(4001),
    });
    expect(errors.text?.message).toBe("Keep a note under 4,000 characters.");
  });

  it("an unknown habit only needs picking", async () => {
    expect(
      await check(habitResolver, { category: "", target: "" }),
    ).toHaveProperty("category");
    expect(
      await check(habitResolver, { category: "swim", target: "1" }),
    ).toEqual({});
  });
});

describe("routes", () => {
  it("each call goes to its coach route and unwraps data", async () => {
    const id = "c/1";
    await clientTabsApi.measurements(id);
    await clientTabsApi.logMeasurement(id, { weightKg: 80 });
    await clientTabsApi.bodyTrend(id);
    await clientTabsApi.habitsMonth(id);
    await clientTabsApi.setHabit(id, "steps", 9000);
    expect(await clientTabsApi.notesTimeline(id)).toEqual({
      path: "/trainers/me/clients/c%2F1/notes-timeline",
    });
    await clientTabsApi.addNote(id, "hi");
    await clientTabsApi.sendBrief(id, "go");
    expect(
      coachFetch.mock.calls.map(([path, init]) => [
        init?.method ?? "GET",
        path,
        init?.body,
      ]),
    ).toEqual([
      ["GET", "/trainers/me/clients/c%2F1/measurements?limit=100", undefined],
      ["POST", "/trainers/me/clients/c%2F1/measurements", '{"weightKg":80}'],
      ["GET", "/clients/c%2F1/body-trend?window=90d", undefined],
      ["GET", "/trainers/me/clients/c%2F1/habits-week?days=28", undefined],
      [
        "PUT",
        "/trainers/me/clients/c%2F1/habits/steps/config",
        '{"targetValue":9000}',
      ],
      ["GET", "/trainers/me/clients/c%2F1/notes-timeline", undefined],
      [
        "POST",
        "/trainers/me/clients/c%2F1/notes",
        '{"content":"hi","noteType":"general"}',
      ],
      ["POST", "/trainers/me/clients/c%2F1/brief", '{"message":"go"}'],
    ]);
  });
});

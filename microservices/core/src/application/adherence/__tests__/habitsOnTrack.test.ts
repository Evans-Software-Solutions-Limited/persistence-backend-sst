import { describe, expect, it } from "vitest";
import {
  habitOnTrack,
  habitsOnTrack,
  habitWindow,
  type CoachHabit,
  type HabitSubject,
} from "../habitsOnTrack";

/**
 * PER-223: "Clients on track" from the habits the coach set up. Pure: every
 * case builds its own subject.
 */

// Friday 20 Nov 2026, 10:00 GMT. Day habits: 13–19 Nov. Gym: 14–20 Nov.
const NOW = new Date("2026-11-20T10:00:00Z");
const DAYS = [
  "2026-11-13",
  "2026-11-14",
  "2026-11-15",
  "2026-11-16",
  "2026-11-17",
  "2026-11-18",
  "2026-11-19",
];

const habit = (over: Partial<CoachHabit> = {}): CoachHabit => ({
  goalId: "g-steps",
  category: "steps",
  completionRule: "value_gte",
  targetValue: 8000,
  daysPerWeek: 5,
  tolerancePct: null,
  effectiveFrom: "2026-10-01",
  ...over,
});

const calorieHabit = (over: Partial<CoachHabit> = {}) =>
  habit({
    goalId: "g-kcal",
    category: "calories",
    completionRule: "within_tolerance",
    targetValue: 2000,
    daysPerWeek: 6,
    tolerancePct: 10,
    ...over,
  });

const gymHabit = (over: Partial<CoachHabit> = {}) =>
  habit({
    goalId: "g-gym",
    category: "gym",
    completionRule: "count",
    targetValue: 3,
    daysPerWeek: null,
    ...over,
  });

const subject = (over: Partial<HabitSubject> = {}): HabitSubject => ({
  clientId: "c-1",
  timeZone: "Europe/London",
  coachingStart: "2026-01-01",
  trackCalories: true,
  nutritionOn: true,
  habitsOn: true,
  habits: [],
  dailyKcal: 2000,
  dayKcal: new Map(),
  dayValue: new Map(),
  sessions: [],
  ...over,
});

/** `n` of the window's days at `value`, the rest at `other` (or unlogged). */
const days = (n: number, value: number, other?: number) =>
  new Map(
    DAYS.flatMap((d, i) =>
      i < n ? [[d, value]] : other === undefined ? [] : [[d, other]],
    ) as [string, number][],
  );

describe("habitWindow", () => {
  it("is the last 7 completed days for day habits, today and 6 before for Gym", () => {
    expect(habitWindow(NOW, "Europe/London")).toEqual({
      dayFrom: "2026-11-13",
      dayTo: "2026-11-19",
      countFrom: "2026-11-14",
      countTo: "2026-11-20",
    });
    // Already Saturday in Auckland.
    expect(habitWindow(NOW, "Pacific/Auckland").countTo).toBe("2026-11-20");
    expect(
      habitWindow(new Date("2026-11-20T12:00:00Z"), "Pacific/Auckland").countTo,
    ).toBe("2026-11-21");
  });
});

describe("habitOnTrack: calories (the coach's days a week and leniency)", () => {
  const h = calorieHabit();

  it("is on track with the coach's days-per-week within ± tolerance of the Fuel target", () => {
    // 6 days at 2,150 (within ±10% of 2,000), one at 3,000.
    expect(
      habitOnTrack(subject({ dayKcal: days(6, 2150, 3000) }), h, NOW),
    ).toBe(true);
    expect(
      habitOnTrack(subject({ dayKcal: days(5, 2150, 3000) }), h, NOW),
    ).toBe(false);
  });

  it("follows the coach's own days-per-week, not a fixed share", () => {
    const three = calorieHabit({ daysPerWeek: 3 });
    expect(habitOnTrack(subject({ dayKcal: days(3, 2000) }), three, NOW)).toBe(
      true,
    );
    expect(habitOnTrack(subject({ dayKcal: days(2, 2000) }), three, NOW)).toBe(
      false,
    );
  });

  it("follows the coach's leniency (edges count)", () => {
    const tight = calorieHabit({ tolerancePct: 5, daysPerWeek: 7 });
    expect(habitOnTrack(subject({ dayKcal: days(7, 2100) }), tight, NOW)).toBe(
      true,
    );
    expect(habitOnTrack(subject({ dayKcal: days(7, 2150) }), tight, NOW)).toBe(
      false,
    );
    expect(habitOnTrack(subject({ dayKcal: days(7, 1900) }), tight, NOW)).toBe(
      true,
    );
    const exact = calorieHabit({ tolerancePct: null, daysPerWeek: 7 });
    expect(habitOnTrack(subject({ dayKcal: days(7, 2000) }), exact, NOW)).toBe(
      true,
    );
    expect(habitOnTrack(subject({ dayKcal: days(7, 2001) }), exact, NOW)).toBe(
      false,
    );
  });

  it("judges against the client's Fuel target, or the habit default without one", () => {
    expect(
      habitOnTrack(
        subject({ dailyKcal: 2500, dayKcal: days(6, 2500) }),
        h,
        NOW,
      ),
    ).toBe(true);
    expect(
      habitOnTrack(
        subject({ dailyKcal: 2500, dayKcal: days(6, 2000) }),
        h,
        NOW,
      ),
    ).toBe(false);
    expect(
      habitOnTrack(
        subject({ dailyKcal: null, dayKcal: days(6, 2000) }),
        h,
        NOW,
      ),
    ).toBe(true);
  });

  it("never counts an unlogged day or today", () => {
    const today = new Map([["2026-11-20", 2000]]);
    expect(
      habitOnTrack(
        subject({ dayKcal: today }),
        calorieHabit({ daysPerWeek: 1 }),
        NOW,
      ),
    ).toBe(false);
  });

  it("leaves the client out when calorie tracking or Nutrition is off", () => {
    expect(habitOnTrack(subject({ trackCalories: false }), h, NOW)).toBeNull();
    expect(habitOnTrack(subject({ nutritionOn: false }), h, NOW)).toBeNull();
    // The Habits switch is not the calories switch.
    expect(
      habitOnTrack(
        subject({ habitsOn: false, dayKcal: days(6, 2000) }),
        h,
        NOW,
      ),
    ).toBe(true);
  });
});

describe("habitOnTrack: value habits (water, steps, sleep)", () => {
  it("needs the coach's target on the coach's days-per-week", () => {
    const h = habit();
    const dayValue = (m: Map<string, number>) => new Map([["g-steps", m]]);
    expect(
      habitOnTrack(
        subject({ dayValue: dayValue(days(5, 8000, 4000)) }),
        h,
        NOW,
      ),
    ).toBe(true);
    expect(
      habitOnTrack(
        subject({ dayValue: dayValue(days(4, 9000, 4000)) }),
        h,
        NOW,
      ),
    ).toBe(false);
    expect(habitOnTrack(subject({}), h, NOW)).toBe(false);
  });

  it("leaves the client out when the Habits switch is off", () => {
    expect(habitOnTrack(subject({ habitsOn: false }), habit(), NOW)).toBeNull();
  });
});

describe("habitOnTrack: gym (sessions a week)", () => {
  const at = (iso: string) => new Date(iso);

  it("counts completed sessions from today back 6 days against the coach's target", () => {
    const h = gymHabit();
    const three = [
      at("2026-11-14T08:00:00Z"),
      at("2026-11-17T08:00:00Z"),
      at("2026-11-20T07:00:00Z"),
    ];
    expect(habitOnTrack(subject({ sessions: three }), h, NOW)).toBe(true);
    // One is a day too old.
    const old = [at("2026-11-13T08:00:00Z"), ...three.slice(1)];
    expect(habitOnTrack(subject({ sessions: old }), h, NOW)).toBe(false);
  });
});

describe("habitOnTrack: whole window", () => {
  it("leaves out a habit that started inside the window", () => {
    expect(
      habitOnTrack(subject(), habit({ effectiveFrom: "2026-11-14" }), NOW),
    ).toBeNull();
    expect(
      habitOnTrack(subject(), habit({ effectiveFrom: "2026-11-13" }), NOW),
    ).toBe(false);
    // Gym's window starts a day later.
    expect(
      habitOnTrack(subject(), gymHabit({ effectiveFrom: "2026-11-14" }), NOW),
    ).toBe(false);
  });

  it("leaves out a client coached for only part of the window", () => {
    expect(
      habitOnTrack(subject({ coachingStart: "2026-11-15" }), habit(), NOW),
    ).toBeNull();
    expect(habitOnTrack(subject({ coachingStart: null }), habit(), NOW)).toBe(
      false,
    );
  });
});

describe("habitsOnTrack", () => {
  it("gives one row per habit category, each over the clients it applies to", () => {
    const steps = (n: number) => new Map([["g-steps", days(n, 9000)]]);
    const out = habitsOnTrack(
      [
        subject({
          clientId: "a",
          habits: [habit(), calorieHabit()],
          dayValue: steps(5),
          dayKcal: days(6, 2000),
        }),
        subject({
          clientId: "b",
          habits: [habit(), calorieHabit()],
          dayValue: steps(1),
          dayKcal: days(1, 2000),
        }),
        // Calories off: in Steps only.
        subject({
          clientId: "c",
          trackCalories: false,
          habits: [habit(), calorieHabit()],
          dayValue: steps(7),
        }),
      ],
      NOW,
    );
    expect(out).toEqual({
      steps: { onTrack: 2, clients: 3 },
      calories: { onTrack: 1, clients: 2 },
    });
  });

  it("is empty when no client has a coach-set habit that counts", () => {
    expect(habitsOnTrack([], NOW)).toEqual({});
    expect(habitsOnTrack([subject()], NOW)).toEqual({});
    expect(
      habitsOnTrack([subject({ habitsOn: false, habits: [habit()] })], NOW),
    ).toEqual({});
  });
});

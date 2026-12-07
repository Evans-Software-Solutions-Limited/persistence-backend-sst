import { describe, expect, it } from "vitest";
import {
  computeNutritionWeek,
  judgeProtein,
  ownTargetResolver,
  type NutritionWeekInput,
  type WeekEntry,
} from "../nutritionWeek";

/**
 * PER-205: "What Sam ate · 7 days". Now is Mon 8 Dec 2026 10:00 London, so
 * the window is Mon 1 Dec – Sun 7 Dec (yesterday back 6).
 */

const NOW = new Date("2026-12-08T10:00:00Z");
const TRAINING = {
  assignmentId: "as-training",
  planId: "plan-training",
  targets: { dailyKcal: 2500, proteinG: 180, carbsG: 300, fatG: 70 },
};
const REST = {
  assignmentId: "as-rest",
  planId: "plan-rest",
  targets: null,
};
const OWN = {
  effectiveAt: new Date("2026-01-01T00:00:00Z"),
  dailyKcal: 2400,
  proteinG: 170,
};

const at = (day: string, hour = 12) =>
  new Date(`2026-12-${day}T${String(hour).padStart(2, "0")}:00:00Z`);

function entry(
  day: string,
  kcal: number,
  proteinG: number,
  sourcePlanId: string | null = null,
  hour = 12,
): WeekEntry {
  return { loggedAt: at(day, hour), kcal, proteinG, sourcePlanId };
}

function input(over: Partial<NutritionWeekInput> = {}): NutritionWeekInput {
  return {
    timeZone: "Europe/London",
    now: NOW,
    coachingStart: null,
    entries: [],
    plans: [TRAINING, REST],
    ownTargets: [OWN],
    ...over,
  };
}

describe("judgeProtein", () => {
  it("is a hit at 90% of the target or more, a miss below or unlogged, uncounted with no target", () => {
    expect(judgeProtein(162, 180)).toBe(true);
    expect(judgeProtein(240, 180)).toBe(true);
    expect(judgeProtein(161, 180)).toBe(false);
    expect(judgeProtein(null, 180)).toBe(false);
    expect(judgeProtein(100, null)).toBeNull();
    expect(judgeProtein(100, 0)).toBeNull();
  });
});

describe("ownTargetResolver", () => {
  it("uses the latest target whose local day is on or before the day", () => {
    const on = ownTargetResolver(
      [
        {
          effectiveAt: new Date("2026-12-04T09:00:00Z"),
          dailyKcal: 2600,
          proteinG: 190,
        },
        OWN,
      ],
      "Europe/London",
    );
    expect(on("2025-12-31")).toBeNull();
    expect(on("2026-12-03")?.dailyKcal).toBe(2400);
    expect(on("2026-12-04")?.dailyKcal).toBe(2600);
  });
});

describe("computeNutritionWeek", () => {
  it("measures each day against the plan followed that day, or the client's own target", () => {
    const week = computeNutritionWeek(
      input({
        entries: [
          // Mon: training plan (targets 2,500 / 180 g), on target, protein hit.
          entry("01", 1200, 90, "plan-training"),
          entry("01", 1280, 96, "plan-training", 18),
          // Tue: rest plan (no targets of its own) → own target 2,400.
          entry("02", 2530, 150, "plan-rest"),
          // Wed: nothing from a plan → own target; 750 under.
          entry("03", 1650, 120),
          // Thu: two plans; training has more entries.
          entry("04", 800, 60, "plan-training", 8),
          entry("04", 800, 60, "plan-training", 13),
          entry("04", 820, 60, "plan-rest", 19),
          // Fri: a tie goes to the plan sent most recently (training).
          entry("05", 1280, 90, "plan-rest", 9),
          entry("05", 1280, 90, "plan-training", 19),
          // Sat: a plan that isn't this coach's live one doesn't count.
          entry("06", 2190, 175, "someone-elses-plan"),
          // Sun: not logged. Today (8th) never counts, nor does 30 Nov.
          entry("08", 3000, 200, "plan-training", 9),
          {
            loggedAt: new Date("2026-11-30T12:00:00Z"),
            kcal: 900,
            proteinG: 10,
            sourcePlanId: "plan-training",
          },
        ],
      }),
    );
    expect(week.from).toBe("2026-12-01");
    expect(week.to).toBe("2026-12-07");
    expect(
      week.days.map((d) => [
        d.date,
        d.followedAssignmentId,
        d.kcal,
        d.targetKcal,
        d.targetSource,
        d.result,
        d.proteinHit,
      ]),
    ).toEqual([
      ["2026-12-01", "as-training", 2480, 2500, "plan", "on", true],
      ["2026-12-02", "as-rest", 2530, 2400, "own", "on", false],
      ["2026-12-03", null, 1650, 2400, "own", "under", false],
      ["2026-12-04", "as-training", 2420, 2500, "plan", "on", true],
      ["2026-12-05", "as-training", 2560, 2500, "plan", "on", true],
      ["2026-12-06", null, 2190, 2400, "own", "on", true],
      ["2026-12-07", null, null, 2400, "own", "notLogged", false],
    ]);
    expect(week.days[0]!.proteinG).toBe(186);
    expect(week.days[0]!.targetProteinG).toBe(180);
    expect(week).toMatchObject({
      daysOnTarget: 5,
      daysCounted: 7,
      daysNotLogged: 1,
      proteinHitDays: 4,
      proteinCounted: 7,
    });
  });

  it("leaves days with no target, and days before coaching, out of both counts", () => {
    const week = computeNutritionWeek(
      input({
        ownTargets: [],
        plans: [TRAINING],
        coachingStart: "2026-12-03",
        entries: [
          entry("01", 2500, 180, "plan-training"),
          entry("03", 2000, 100),
          entry("04", 2450, 170, "plan-training"),
        ],
      }),
    );
    expect(week.days.map((d) => d.result)).toEqual([
      "beforeCoaching",
      "beforeCoaching",
      "noTarget",
      "on",
      "noTarget",
      "noTarget",
      "noTarget",
    ]);
    expect(week.days[0]!.proteinHit).toBeNull();
    expect(week.days[2]).toMatchObject({
      targetKcal: null,
      targetSource: null,
      proteinHit: null,
    });
    expect(week).toMatchObject({
      daysOnTarget: 1,
      daysCounted: 1,
      daysNotLogged: 0,
      proteinHitDays: 1,
      proteinCounted: 1,
    });
  });

  it("groups by the client's own time zone", () => {
    // 23:30 UTC on the 6th is 10:30 on the 7th in Sydney.
    const week = computeNutritionWeek(
      input({
        timeZone: "Australia/Sydney",
        now: new Date("2026-12-07T22:00:00Z"), // 09:00 on the 8th in Sydney
        entries: [
          {
            loggedAt: new Date("2026-12-06T23:30:00Z"),
            kcal: 2400,
            proteinG: 170,
            sourcePlanId: null,
          },
        ],
      }),
    );
    expect(week.days.at(-1)).toMatchObject({ date: "2026-12-07", kcal: 2400 });
  });
});

describe("a plan target of 0 (PER-205 review)", () => {
  it("falls back to the client's own kcal for a protein-only plan, keeping the plan's protein", () => {
    const proteinOnly = {
      ...TRAINING,
      targets: { dailyKcal: 0, proteinG: 200, carbsG: 0, fatG: 0 },
    };
    const week = computeNutritionWeek(
      input({
        plans: [proteinOnly, REST],
        entries: [entry("07", 2380, 190, "plan-training")],
      }),
    );
    expect(week.days.at(-1)).toMatchObject({
      followedAssignmentId: "as-training",
      targetKcal: 2400,
      targetProteinG: 200,
      targetSource: "plan",
      result: "on",
      proteinHit: true,
    });
    // The day still counts for calories.
    expect(week.daysCounted).toBe(7);
    expect(week.daysOnTarget).toBe(1);
  });

  it("falls back to the client's own protein when the plan sets 0 g, and counts nothing with no own target either", () => {
    const kcalOnly = {
      ...TRAINING,
      targets: { dailyKcal: 2500, proteinG: 0, carbsG: 0, fatG: 0 },
    };
    const withOwn = computeNutritionWeek(
      input({
        plans: [kcalOnly],
        entries: [entry("07", 2500, 160, "plan-training")],
      }),
    );
    expect(withOwn.days.at(-1)).toMatchObject({
      targetKcal: 2500,
      targetProteinG: 170,
      targetSource: "plan",
      proteinHit: true,
    });

    const zero = {
      ...TRAINING,
      targets: { dailyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    };
    const none = computeNutritionWeek(
      input({
        plans: [zero],
        ownTargets: [],
        entries: [entry("07", 2500, 160, "plan-training")],
      }),
    );
    expect(none.days.at(-1)).toMatchObject({
      targetKcal: null,
      targetProteinG: null,
      targetSource: null,
      result: "noTarget",
      proteinHit: null,
    });
    expect(none.daysCounted).toBe(0);
  });
});

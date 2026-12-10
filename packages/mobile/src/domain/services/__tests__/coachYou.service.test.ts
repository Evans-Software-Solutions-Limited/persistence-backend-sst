import { makePractice } from "./coachPractice.fixture";
import type { CoachScheduleSession } from "@/domain/models/coachNotifications";
import {
  emptyPlansCache,
  type NutritionPlan,
  type PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import type { ActiveProgramme } from "@/domain/models/progress";
import {
  addItemToMeal,
  emptyPlanMeal,
  newDraftPlan,
  planItemCustom,
} from "../nutritionPlans.service";
import {
  coachLine,
  hoursMinutes,
  mealPlanRow,
  monthName,
  ownSessionToday,
  practiceCells,
  practiceDelta,
  programmeLine,
  weekCells,
} from "../coachYou.service";

describe("monthName", () => {
  it("names the month of a date", () => {
    expect(monthName("2026-12-01")).toBe("December");
    expect(monthName("2026-01-31")).toBe("January");
  });
  it("is empty for a malformed date", () => {
    expect(monthName("nope")).toBe("");
  });
});

describe("practiceDelta", () => {
  it("counts clients gained since last month", () => {
    expect(practiceDelta(makePractice())).toEqual({
      text: "+2 clients vs Nov",
      tone: "up",
    });
  });
  it("counts one client lost", () => {
    expect(
      practiceDelta(
        makePractice({ activeClients: { count: 11, previous: 12 } }),
      ),
    ).toEqual({ text: "−1 client vs Nov", tone: "down" });
  });
  it("says when nothing changed", () => {
    expect(
      practiceDelta(
        makePractice({ activeClients: { count: 12, previous: 12 } }),
      ),
    ).toEqual({ text: "Same clients as Nov", tone: "same" });
  });
});

describe("practiceCells", () => {
  it("shows adherence per area, never one blended cell", () => {
    const cells = practiceCells(makePractice(), {
      training: { done: 10, target: 14, clients: 5 },
      calories: {
        daysOnTarget: 20,
        daysCounted: 28,
        daysNotLogged: 2,
        clients: 4,
      },
    });
    expect(cells.map((c) => [c.label, c.value, c.unit])).toEqual([
      ["Active", "14", null],
      ["Training", "10", "/14"],
      ["Calories", "20", "/28"],
      ["Retention", "92", "%"],
      ["Records", "9", null],
    ]);
    expect(cells.find((c) => c.key === "records")?.gold).toBe(true);
    // The month heading doesn't cover Today's rolling 7 days: say so.
    expect(cells.filter((c) => c.window).map((c) => [c.key, c.window])).toEqual(
      [
        ["training", "Last 7 days"],
        ["calories", "Last 7 days"],
      ],
    );
    expect(cells.some((c) => /adherence/i.test(c.label))).toBe(false);
  });

  it("leaves out areas nobody tracks, and with no strip", () => {
    const strip = {
      training: { done: 0, target: 0, clients: 0 },
      calories: {
        daysOnTarget: 0,
        daysCounted: 0,
        daysNotLogged: 0,
        clients: 0,
      },
    };
    const keys = (s: Parameters<typeof practiceCells>[1]) =>
      practiceCells(makePractice(), s).map((c) => c.key);
    expect(keys(strip)).toEqual(["active", "retention", "records"]);
    expect(keys(null)).toEqual(["active", "retention", "records"]);
    expect(keys({})).toEqual(["active", "retention", "records"]);
  });

  it("shows a dash for retention with nobody to count", () => {
    const cells = practiceCells(
      makePractice({
        retention: {
          pct: null,
          windowDays: 90,
          left: { month: null, count: 0 },
        },
      }),
      null,
    );
    expect(cells.find((c) => c.key === "retention")).toMatchObject({
      value: "–",
      unit: null,
    });
  });
});

describe("coachLine", () => {
  it("names the plan and the seats", () => {
    expect(coachLine(makePractice())).toBe("Coach Pro · 14 of 20 clients");
  });
  it("counts clients without a cap or a plan", () => {
    expect(
      coachLine(makePractice({ seats: { used: 1, limit: null, plan: null } })),
    ).toBe("1 client");
    expect(
      coachLine(
        makePractice({ seats: { used: 3, limit: null, plan: "Coach Max" } }),
      ),
    ).toBe("Coach Max · 3 clients");
  });
});

function session(over: Partial<CoachScheduleSession>): CoachScheduleSession {
  return {
    id: "s1",
    kind: "own_training",
    startsAt: "2026-12-06T18:00:00",
    endsAt: "2026-12-06T19:00:00",
    durationMin: 60,
    location: null,
    workout: { id: "w1", name: "Upper A" },
    cancelledAt: null,
    attendees: [],
    ...over,
  };
}

describe("ownSessionToday", () => {
  const now = new Date("2026-12-06T12:00:00");

  it("picks the coach's next own session today", () => {
    expect(
      ownSessionToday(
        [
          session({ id: "c", kind: "pt_session" }),
          session({
            id: "late",
            startsAt: "2026-12-06T20:00:00",
            endsAt: "2026-12-06T21:00:00",
            workout: { id: "w2", name: "Lower A" },
          }),
          session({}),
        ],
        now,
      ),
    ).toEqual({ when: "Today · 18:00", name: "Upper A", workoutId: "w1" });
  });

  it("skips cancelled and finished sessions", () => {
    expect(
      ownSessionToday(
        [
          session({ cancelledAt: "2026-12-06T09:00:00Z" }),
          session({
            startsAt: "2026-12-06T07:00:00",
            endsAt: "2026-12-06T08:00:00",
          }),
        ],
        now,
      ),
    ).toBeNull();
  });

  it("names a booking without a workout", () => {
    expect(ownSessionToday([session({ workout: null })], now)).toEqual({
      when: "Today · 18:00",
      name: "Your training",
      workoutId: null,
    });
  });
});

function programme(over: Partial<ActiveProgramme> = {}): ActiveProgramme {
  return {
    assignmentId: "pa1",
    programId: "p1",
    name: "Strength block",
    week: 3,
    totalWeeks: 8,
    endDate: null,
    startDate: "2026-11-16",
    assignedByName: "Ellie Hart",
    assignedById: "coach-1",
    ...over,
  };
}

describe("programmeLine", () => {
  it("says set by you when the coach assigned it, by id", () => {
    expect(
      programmeLine(programme({ assignedByName: "Old name" }), "coach-1"),
    ).toEqual({ text: "Strength block · week 3 of 8", setBy: "you" });
  });

  it("names another assigner, or nobody", () => {
    expect(
      programmeLine(
        programme({ assignedById: "coach-2", assignedByName: "Sam " }),
        "coach-1",
      ),
    ).toEqual({ text: "Strength block · week 3 of 8", setBy: "Sam" });
    expect(
      programmeLine(
        programme({ assignedById: null, assignedByName: null }),
        null,
      ).setBy,
    ).toBeNull();
  });

  it("follows Next for a sequence programme and handles no end", () => {
    expect(
      programmeLine(
        programme({
          scheduleMode: "sequence",
          weekOfProgramme: { week: 5, of: null },
        }),
        "coach-1",
      ).text,
    ).toBe("Strength block · week 5");
  });
});

describe("weekCells", () => {
  const totals = {
    workouts: 3,
    volumeKg: 14_200,
    durationSeconds: 3 * 3600 + 10 * 60,
    sets: 40,
  };
  it("shows tonnes and hours", () => {
    expect(weekCells(totals, "kg").map((c) => [c.value, c.unit])).toEqual([
      ["3", null],
      ["14.2", "t"],
      ["3:10", "h"],
    ]);
  });
  it("shows pounds for an imperial coach", () => {
    expect(weekCells(totals, "lb")[1]).toMatchObject({
      value: "31,306",
      unit: "lb",
    });
  });
  it("pads minutes", () => {
    expect(hoursMinutes(65 * 60)).toBe("1:05");
    expect(hoursMinutes(-5)).toBe("0:00");
  });
});

function plan(id: string, name: string, updatedAt: string): NutritionPlan {
  const p = newDraftPlan({
    id,
    ownerId: "coach-1",
    name,
    now: updatedAt,
    meals: [emptyPlanMeal(`${id}-m1`, "Lunch", "lunch", 0)],
  });
  return addItemToMeal(
    p,
    `${id}-m1`,
    planItemCustom(`${id}-i1`, "Wrap", {
      kcal: 2500,
      proteinG: 180,
      carbsG: 250,
      fatG: 80,
    }),
  );
}

function fromCoach(
  p: NutritionPlan,
  status: PlanFromCoach["status"],
): PlanFromCoach {
  return {
    plan: p,
    coach: { id: "head-coach", name: "Sam Patel", avatarUrl: null },
    assignmentId: "a1",
    note: null,
    status,
    sentAt: "2026-11-20T00:00:00.000Z",
    addedAt: null,
    updatedSinceSeen: false,
  };
}

describe("mealPlanRow", () => {
  it("is null with no plan", () => {
    expect(mealPlanRow(emptyPlansCache())).toBeNull();
  });

  it("shows the coach's own newest plan, set by you", () => {
    const cache = {
      ...emptyPlansCache(),
      mine: [
        plan("old", "Rest day plan", "2026-11-01T00:00:00.000Z"),
        plan("new", "Training day plan", "2026-11-20T00:00:00.000Z"),
      ],
    };
    expect(mealPlanRow(cache)).toEqual({
      planId: "new",
      name: "Training day plan",
      macros: "2,500 kcal · 180 g protein",
      setBy: "you",
      editable: true,
    });
  });

  it("shows a plan the coach's own coach set, read-only", () => {
    const cache = {
      ...emptyPlansCache(),
      fromCoaches: [
        fromCoach(plan("c", "Lean bulk", "2026-11-20T00:00:00.000Z"), "added"),
      ],
    };
    expect(mealPlanRow(cache)).toMatchObject({
      planId: "c",
      setBy: "Sam",
      editable: false,
    });
  });

  it("shows a coach's plan as soon as it's assigned (no Add step)", () => {
    const cache = {
      ...emptyPlansCache(),
      fromCoaches: [
        fromCoach(plan("c", "Lean bulk", "2026-11-20T00:00:00.000Z"), "sent"),
      ],
    };
    expect(mealPlanRow(cache)).toMatchObject({ planId: "c", setBy: "Sam" });
  });

  it("leaves out a coach's plan the person said Not now to", () => {
    const cache = {
      ...emptyPlansCache(),
      fromCoaches: [
        fromCoach(
          plan("c", "Lean bulk", "2026-11-20T00:00:00.000Z"),
          "dismissed",
        ),
      ],
    };
    expect(mealPlanRow(cache)).toBeNull();
  });
});

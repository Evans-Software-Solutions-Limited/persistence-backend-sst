import { describe, expect, it } from "vitest";
import {
  buildDemoPlan,
  DEMO_COACH_ID,
  inviteCode,
  PLAN_ORDER,
  type DemoContext,
  type DemoPlan,
  type Row,
} from "../builder";
import { CLIENT_SCENARIOS, SLOTS, type SlotMap } from "../catalog";
import { demoId, hashInt, hashUnit, isDemoId, stableUuid } from "../ids";
import {
  addDays,
  isoWeekKey,
  isoWeekday,
  localDate,
  mondayOf,
  safeTimeZone,
  zonedInstant,
} from "../time";

const NOW = new Date("2026-12-03T10:00:00Z");
const OWNER = "11111111-1111-4111-8111-111111111111";
const DAY = 86_400_000;

const slotIds = (prefix: string): SlotMap =>
  Object.fromEntries(
    SLOTS.map((s, i) => [
      s,
      `${prefix}${String(i).padStart(4, "0")}-0000-4000-8000-000000000000`,
    ]),
  );

function ctx(over: Partial<DemoContext> = {}): DemoContext {
  return {
    now: NOW,
    owner: { id: OWNER, fullName: "Brad Owner", timezone: "Europe/London" },
    exercises: { athlete: slotIds("aaaa"), clients: slotIds("cccc") },
    habitGoalTypeIds: {
      water: "22222222-2222-4222-8222-222222222201",
      steps: "22222222-2222-4222-8222-222222222202",
      sleep: "22222222-2222-4222-8222-222222222203",
    },
    ownerHasTargets: false,
    ownerHasWorkoutStreak: false,
    ownerHasHabitStreak: false,
    coachTier: "coach_pro",
    ...over,
  };
}

const rowsOf = (plan: DemoPlan, name: string): Row[] =>
  plan.steps.find((s) => s.name === name)!.rows;

const date = (v: unknown) => v as Date;
const today = localDate(NOW, "Europe/London");

describe("buildDemoPlan", () => {
  const plan = buildDemoPlan(ctx());

  it("is deterministic: the same context gives the same rows", () => {
    expect(buildDemoPlan(ctx())).toEqual(plan);
  });

  it("emits a step for every plan table, in plan order", () => {
    expect(plan.steps.map((s) => s.name)).toEqual(
      PLAN_ORDER.map((s) => s.name),
    );
  });

  it("keys every row with a demo-marked id (or a demo-marked parent)", () => {
    const parentKeyed: Record<string, (r: Row) => boolean> = {
      coach_client_settings: (r) => isDemoId(r.relationshipId),
      coach_session_attendees: (r) => isDemoId(r.sessionId),
      nutrition_targets: (r) => isDemoId(r.userId) || isDemoId(r.setByUserId),
    };
    for (const step of plan.steps) {
      for (const row of step.rows) {
        const keyed = parentKeyed[step.name]?.(row) ?? isDemoId(row.id);
        expect(
          keyed,
          `${step.name} row ${JSON.stringify(row).slice(0, 120)}`,
        ).toBe(true);
      }
    }
    for (const user of plan.users) {
      expect(isDemoId(user.id)).toBe(true);
      expect(user.email).toMatch(/^demo\+[a-z]+@persistence\.test$/);
    }
  });

  it("never repeats an id or a composite key within a table", () => {
    for (const step of plan.steps) {
      const keys = step.rows.map((r) =>
        JSON.stringify(
          r.id !== undefined
            ? r.id
            : [r.relationshipId ?? r.userId, r.sessionId ?? null],
        ),
      );
      expect(new Set(keys).size, step.name).toBe(keys.length);
    }
  });

  it("only points at demo rows the plan itself creates", () => {
    const ids = new Set<string>(plan.users.map((u) => u.id));
    for (const step of plan.steps) {
      for (const row of step.rows)
        if (isDemoId(row.id)) ids.add(row.id as string);
    }
    for (const step of plan.steps) {
      for (const row of step.rows) {
        for (const [key, value] of Object.entries(row)) {
          if (key !== "id" && isDemoId(value)) {
            expect(ids.has(value), `${step.name}.${key} → ${value}`).toBe(true);
          }
        }
      }
    }
    for (const u of plan.updates) {
      expect(ids.has(u.id)).toBe(true);
    }
  });

  it("never logs anything in the future", () => {
    for (const s of rowsOf(plan, "workout_sessions")) {
      expect(date(s.completedAt).getTime()).toBeLessThan(NOW.getTime());
    }
    for (const e of rowsOf(plan, "nutrition_entries")) {
      expect(date(e.loggedAt).getTime()).toBeLessThan(NOW.getTime());
    }
    for (const m of rowsOf(plan, "body_measurements")) {
      expect(date(m.measuredAt).getTime()).toBeLessThan(NOW.getTime());
    }
    for (const r of rowsOf(plan, "coach_form_responses")) {
      expect(date(r.submittedAt).getTime()).toBeLessThan(NOW.getTime());
    }
    for (const e of rowsOf(plan, "coach_events")) {
      expect(date(e.occurredAt).getTime()).toBeLessThan(NOW.getTime());
    }
  });

  describe("the owner as an athlete", () => {
    const sessions = rowsOf(plan, "workout_sessions").filter(
      (s) => s.userId === OWNER,
    );

    it("has about eight weeks of training with sets and records", () => {
      const first = Math.min(
        ...sessions.map((s) => date(s.startedAt).getTime()),
      );
      expect((NOW.getTime() - first) / DAY).toBeGreaterThan(49);
      expect(sessions.length).toBeGreaterThanOrEqual(25);
      const sessionIds = new Set(sessions.map((s) => s.id));
      const exercises = rowsOf(plan, "session_exercises").filter((e) =>
        sessionIds.has(e.sessionId),
      );
      const exerciseIds = new Set(exercises.map((e) => e.id));
      const sets = rowsOf(plan, "exercise_sets").filter((s) =>
        exerciseIds.has(s.sessionExerciseId),
      );
      expect(sets.length).toBeGreaterThan(300);
      expect(sets.some((s) => s.isPersonalRecord === true)).toBe(true);
      const records = rowsOf(plan, "personal_records").filter(
        (r) => r.userId === OWNER,
      );
      expect(new Set(records.map((r) => r.recordType))).toEqual(
        new Set(["max_weight", "1rm", "max_volume"]),
      );
    });

    it("follows the demo coach's programme with a Next workout", () => {
      const assignment = rowsOf(plan, "program_assignments").find(
        (a) => a.clientId === OWNER,
      )!;
      expect(assignment).toMatchObject({
        assignedBy: DEMO_COACH_ID,
        scheduleMode: "sequence",
        status: "started",
      });
      const steps = rowsOf(plan, "workout_assignments").filter(
        (w) => w.programAssignmentId === assignment.id,
      );
      const done = steps.filter((w) => w.status === "completed");
      const open = steps.filter((w) => w.status === "assigned");
      expect(done.length).toBeGreaterThan(10);
      expect(open.length).toBeGreaterThan(5);
      expect(done.every((w) => isDemoId(w.completedSessionId))).toBe(true);
      // Next = the lowest open index, right after the completed run.
      const next = Math.min(...open.map((w) => w.sequenceIndex as number));
      expect(next).toBe(done.length);
    });

    it("logs 14 days of food with a recipe, a saved meal and a custom meal slot", () => {
      const entries = rowsOf(plan, "nutrition_entries").filter(
        (e) => e.userId === OWNER,
      );
      const days = new Set(
        entries.map((e) => localDate(date(e.loggedAt), "Europe/London")),
      );
      expect(days.size).toBe(14);
      expect(entries.some((e) => isDemoId(e.recipeId))).toBe(true);
      expect(entries.some((e) => isDemoId(e.mealId))).toBe(true);
      expect(entries.some((e) => isDemoId(e.userMealId))).toBe(true);
      expect(rowsOf(plan, "recipes").every((r) => r.userId === OWNER)).toBe(
        true,
      );
      expect(rowsOf(plan, "user_meals")).toHaveLength(1);
      expect(rowsOf(plan, "water_log").length).toBe(14);
      expect(
        rowsOf(plan, "nutrition_targets").some((t) => t.userId === OWNER),
      ).toBe(true);
    });

    it("has weight, measurements, habits and streaks", () => {
      const weights = rowsOf(plan, "body_measurements").filter(
        (m) => m.userId === OWNER,
      );
      expect(weights.length).toBeGreaterThanOrEqual(9);
      expect(weights.some((m) => m.waistCm !== null)).toBe(true);
      expect(
        rowsOf(plan, "habit_configs")
          .map((h) => h.category)
          .sort(),
      ).toEqual(["sleep", "steps", "water"]);
      expect(rowsOf(plan, "habit_completions").length).toBeGreaterThan(30);
      expect(
        rowsOf(plan, "user_streaks")
          .map((s) => s.streakType)
          .sort(),
      ).toEqual(["habit_streak", "workout_streak"]);
    });

    it("has a coach with forms due, done and missed, resources, sessions and a meal plan", () => {
      const requests = rowsOf(plan, "coach_form_requests").filter(
        (r) => r.clientId === OWNER,
      );
      expect(new Set(requests.map((r) => r.status))).toEqual(
        new Set(["pending", "completed", "missed"]),
      );
      const due = requests.find((r) => r.status === "pending")!;
      expect(date(due.dueAt).getTime()).toBeGreaterThan(NOW.getTime());
      expect(due.periodKey).toBe(isoWeekKey(addDays(today, -1)));
      expect(
        rowsOf(plan, "coach_resource_assignments").filter(
          (r) => r.clientId === OWNER,
        ),
      ).toHaveLength(3);
      const upcoming = rowsOf(plan, "coach_session_attendees").filter(
        (a) => a.clientId === OWNER,
      );
      expect(upcoming).toHaveLength(2);
      const assignment = rowsOf(plan, "nutrition_plan_assignments").find(
        (a) => a.clientId === OWNER,
      )!;
      expect(assignment).toMatchObject({
        trainerId: DEMO_COACH_ID,
        status: "added",
      });
      expect(rowsOf(plan, "shopping_list_plans")).toEqual([
        expect.objectContaining({
          userId: OWNER,
          nutritionPlanId: assignment.planId,
        }),
      ]);
      expect(
        rowsOf(plan, "notifications").every((n) => n.userId === OWNER),
      ).toBe(true);
    });
  });

  describe("the owner as a coach", () => {
    it("covers every client state", () => {
      expect(Object.keys(plan.scenarios).sort()).toEqual(
        [...CLIENT_SCENARIOS].sort(),
      );
      expect(plan.users).toHaveLength(1 + CLIENT_SCENARIOS.length - 1);
      const rels = rowsOf(plan, "pt_client_relationships").filter(
        (r) => r.trainerId === OWNER,
      );
      expect(rels).toHaveLength(5);
      expect(rels.every((r) => r.status === "active")).toBe(true);
    });

    const id = (s: (typeof CLIENT_SCENARIOS)[number]) =>
      plan.scenarios[s].userId!;
    const events = rowsOf(plan, "coach_events");
    const lastWeek = (userId: string) =>
      rowsOf(plan, "workout_sessions").filter(
        (s) =>
          s.userId === userId &&
          date(s.completedAt).getTime() > NOW.getTime() - 7 * DAY,
      ).length;
    const avgKcal = (userId: string) => {
      const since = addDays(today, -6);
      const entries = rowsOf(plan, "nutrition_entries").filter(
        (e) =>
          e.userId === userId &&
          localDate(date(e.loggedAt), "Europe/London") >= since,
      );
      const byDay = new Map<string, number>();
      for (const e of entries) {
        const d = localDate(date(e.loggedAt), "Europe/London");
        byDay.set(d, (byDay.get(d) ?? 0) + Number(e.kcal));
      }
      const full = [...byDay.entries()]
        .filter(([d]) => d < today)
        .map(([, k]) => k);
      return full.reduce((a, b) => a + b, 0) / full.length;
    };
    const target = (userId: string) =>
      Number(
        rowsOf(plan, "nutrition_targets").find((t) => t.userId === userId)!
          .dailyKcal,
      );

    it("on track: training and food on target, programme ending, cached summary", () => {
      expect(lastWeek(id("on_track"))).toBeGreaterThanOrEqual(3);
      expect(
        Math.abs(avgKcal(id("on_track")) / target(id("on_track")) - 1),
      ).toBeLessThan(0.08);
      expect(
        events.some(
          (e) => e.kind === "programme_ending" && e.clientId === id("on_track"),
        ),
      ).toBe(true);
      expect(rowsOf(plan, "client_ai_summaries")).toEqual([
        expect.objectContaining({
          clientId: id("on_track"),
          coversDate: addDays(today, -1),
        }),
      ]);
    });

    it("behind on training: one session last week, a missed check-in, flagged", () => {
      expect(lastWeek(id("behind_training"))).toBeLessThanOrEqual(1);
      expect(
        rowsOf(plan, "coach_form_requests").some(
          (r) => r.clientId === id("behind_training") && r.status === "missed",
        ),
      ).toBe(true);
      const kinds = events
        .filter((e) => e.clientId === id("behind_training"))
        .map((e) => e.kind);
      expect(kinds).toEqual(
        expect.arrayContaining(["training_behind", "form_missed"]),
      );
    });

    it("over calories: well above target this week", () => {
      expect(
        avgKcal(id("over_calories")) / target(id("over_calories")),
      ).toBeGreaterThan(1.2);
    });

    it("check-in to review: an unreviewed response with an open Today item", () => {
      const requests = rowsOf(plan, "coach_form_requests").filter(
        (r) => r.clientId === id("check_in_review"),
      );
      const unreviewed = rowsOf(plan, "coach_form_responses").filter(
        (r) => r.clientId === id("check_in_review") && r.reviewedAt === null,
      );
      expect(unreviewed).toHaveLength(1);
      expect(requests.some((r) => r.id === unreviewed[0]!.requestId)).toBe(
        true,
      );
      expect(
        events.some(
          (e) =>
            e.kind === "check_in_completed" &&
            e.entityId === unreviewed[0]!.id &&
            e.actionedAt === null,
        ),
      ).toBe(true);
      expect(
        rowsOf(plan, "progress_photo_sets").some(
          (s) =>
            s.formResponseId === unreviewed[0]!.id && s.source === "check_in",
        ),
      ).toBe(true);
    });

    it("first week: activated days ago, accepted event, starter form done", () => {
      const rel = rowsOf(plan, "pt_client_relationships").find(
        (r) => r.clientId === id("first_week"),
      )!;
      expect(
        (NOW.getTime() - date(rel.activatedAt).getTime()) / DAY,
      ).toBeLessThan(7);
      expect(
        events.some(
          (e) =>
            e.kind === "client_accepted" && e.clientId === id("first_week"),
        ),
      ).toBe(true);
      expect(
        rowsOf(plan, "coach_form_requests").some(
          (r) =>
            r.clientId === id("first_week") &&
            r.trigger === "on_join" &&
            r.status === "completed",
        ),
      ).toBe(true);
    });

    it("just invited: a profile with a live invite code and set-up, no account", () => {
      expect(plan.scenarios.invited.userId).toBeNull();
      const profile = rowsOf(plan, "coach_client_profiles").find(
        (p) => p.id === plan.scenarios.invited.profileId,
      )!;
      expect(profile.status).toBe("invited");
      expect(profile.clientId).toBeUndefined();
      const code = rowsOf(plan, "trainer_invite_codes")[0]!;
      expect(code).toMatchObject({
        clientProfileId: profile.id,
        status: "active",
      });
      expect(code.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      expect(date(code.expiresAt).getTime()).toBeGreaterThan(NOW.getTime());
      expect(
        rowsOf(plan, "coach_client_setup_items").length,
      ).toBeGreaterThanOrEqual(3);
    });

    it("gives every accepted client training, food, weight, forms, notes and a programme", () => {
      for (const s of CLIENT_SCENARIOS) {
        if (s === "invited") continue;
        const userId = id(s);
        for (const table of [
          "workout_sessions",
          "nutrition_entries",
          "body_measurements",
          "coach_form_responses",
          "trainer_client_notes",
          "program_assignments",
          "coach_client_settings",
        ]) {
          expect(
            rowsOf(plan, table).some(
              (r) => r.userId === userId || r.clientId === userId,
            ),
            `${s} → ${table}`,
          ).toBe(true);
        }
      }
    });

    it("has calendar sessions this week and next, and libraries", () => {
      const own = rowsOf(plan, "coach_sessions").filter(
        (s) => s.trainerId === OWNER,
      );
      const weekOf = (d: Date) => mondayOf(localDate(d, "Europe/London"));
      const weeks = new Set(own.map((s) => weekOf(date(s.startsAt))));
      expect(weeks).toContain(mondayOf(today));
      expect(weeks).toContain(addDays(mondayOf(today), 7));
      expect(
        rowsOf(plan, "nutrition_plans").filter((p) => p.ownerId === OWNER),
      ).toHaveLength(3);
      expect(
        rowsOf(plan, "coach_resources").filter((r) => r.trainerId === OWNER)
          .length,
      ).toBeGreaterThanOrEqual(3);
      expect(
        rowsOf(plan, "coach_forms").filter((f) => f.trainerId === OWNER),
      ).toHaveLength(2);
      expect(
        rowsOf(plan, "coach_form_schedules").filter(
          (f) => f.trainerId === OWNER,
        ),
      ).toHaveLength(2);
      const openToday = events.filter(
        (e) =>
          e.actionedAt === null &&
          e.kind !== "workout_completed" &&
          e.kind !== "record_hit",
      );
      expect(openToday.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe("respects the owner's own rows", () => {
    it("skips targets, streaks and habits the owner already has", () => {
      const p = buildDemoPlan(
        ctx({
          ownerHasTargets: true,
          ownerHasWorkoutStreak: true,
          ownerHasHabitStreak: true,
          habitGoalTypeIds: { sleep: "22222222-2222-4222-8222-222222222203" },
        }),
      );
      expect(
        rowsOf(p, "nutrition_targets").some((t) => t.userId === OWNER),
      ).toBe(false);
      expect(
        rowsOf(p, "nutrition_target_history").some((t) => t.userId === OWNER),
      ).toBe(false);
      expect(rowsOf(p, "user_streaks")).toHaveLength(0);
      expect(rowsOf(p, "habit_configs").map((h) => h.category)).toEqual([
        "sleep",
      ]);
    });

    it("leaves out exercises with no catalogue match", () => {
      const athlete = slotIds("aaaa");
      delete athlete.bench;
      const p = buildDemoPlan(
        ctx({ exercises: { athlete, clients: slotIds("cccc") } }),
      );
      const ownerSessions = new Set(
        rowsOf(p, "workout_sessions")
          .filter((s) => s.userId === OWNER)
          .map((s) => s.id),
      );
      const used = rowsOf(p, "session_exercises")
        .filter((e) => ownerSessions.has(e.sessionId))
        .map((e) => e.exerciseId);
      expect(used).not.toContain(slotIds("aaaa").bench);
      expect(used.length).toBeGreaterThan(0);
    });

    it("never writes a row owned by the owner without a demo id", () => {
      for (const step of plan.steps) {
        for (const row of step.rows) {
          if (row.userId === OWNER && step.name !== "nutrition_targets") {
            expect(isDemoId(row.id), step.name).toBe(true);
          }
        }
      }
    });
  });

  it("logs a partly eaten day when run early in the morning", () => {
    const early = new Date("2026-12-03T06:00:00Z");
    const p = buildDemoPlan(ctx({ now: early }));
    const todays = rowsOf(p, "nutrition_entries").filter(
      (e) =>
        e.userId === OWNER &&
        localDate(date(e.loggedAt), "Europe/London") === "2026-12-03",
    );
    expect(todays).toHaveLength(0);
    expect(
      rowsOf(p, "coach_events").every(
        (e) => date(e.occurredAt).getTime() < early.getTime(),
      ),
    ).toBe(true);
  });
});

describe("ids and time helpers", () => {
  it("mints marked, stable, distinct ids", () => {
    expect(demoId("a")).toBe(demoId("a"));
    expect(demoId("a")).not.toBe(demoId("b"));
    expect(isDemoId(demoId("x"))).toBe(true);
    expect(isDemoId("00000000-0000-0000-0000-000000000000")).toBe(false);
    expect(isDemoId(crypto.randomUUID())).toBe(false);
    expect(isDemoId(42)).toBe(false);
    expect(isDemoId(stableUuid("s"))).toBe(false);
    expect(stableUuid("s")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(hashInt("k")).toBe(hashInt("k"));
    expect(hashUnit("k")).toBeGreaterThanOrEqual(0);
    expect(hashUnit("k")).toBeLessThan(1);
  });

  it("does calendar maths in the user's zone", () => {
    expect(safeTimeZone("Not/AZone")).toBe("Europe/London");
    expect(safeTimeZone(null)).toBe("Europe/London");
    expect(safeTimeZone("America/New_York")).toBe("America/New_York");
    expect(isoWeekday("2026-12-06")).toBe(7);
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(isoWeekKey("2026-11-29")).toBe("2026-W48");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
    expect(
      zonedInstant("2026-07-01", "09:00", "Europe/London").toISOString(),
    ).toBe("2026-07-01T08:00:00.000Z");
    expect(localDate(new Date("2026-12-03T23:30:00Z"), "Asia/Tokyo")).toBe(
      "2026-12-04",
    );
    expect(inviteCode("k")).toBe(inviteCode("k"));
  });
});

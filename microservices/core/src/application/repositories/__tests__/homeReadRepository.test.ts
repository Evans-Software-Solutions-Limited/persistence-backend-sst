/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));

import { getDb } from "@persistence/db/client";
import { HomeReadRepository } from "../homeReadRepository";

function chain(result: unknown) {
  const c: any = {};
  for (const k of [
    "from",
    "innerJoin",
    "leftJoin",
    "where",
    "orderBy",
    "limit",
  ]) {
    c[k] = () => c;
  }
  c.then = (res: any, rej: any) => Promise.resolve(result).then(res, rej);
  return c;
}

describe("HomeReadRepository", () => {
  beforeEach(() => vi.clearAllMocks());

  it("getTodaySteps sums today's steps, 0 when none", async () => {
    (getDb as any).mockReturnValue({ select: () => chain([{ s: 7420 }]) });
    expect(
      await new HomeReadRepository().getTodaySteps("u1", "2026-06-10"),
    ).toBe(7420);
    (getDb as any).mockReturnValue({ select: () => chain([]) });
    expect(
      await new HomeReadRepository().getTodaySteps("u1", "2026-06-10"),
    ).toBe(0);
  });

  it("getTodayActiveKcal sums today's active energy, 0 when none", async () => {
    (getDb as any).mockReturnValue({ select: () => chain([{ c: 371 }]) });
    expect(
      await new HomeReadRepository().getTodayActiveKcal("u1", "2026-06-10"),
    ).toBe(371);
    (getDb as any).mockReturnValue({ select: () => chain([]) });
    expect(
      await new HomeReadRepository().getTodayActiveKcal("u1", "2026-06-10"),
    ).toBe(0);
  });

  // Same SQL-render guard as getTodaysTraining below: the canned chain returns
  // rows whatever the predicate is, so scoping to the right USER and the right
  // DAY has to be asserted on the emitted SQL, not on the return value.
  it("getTodayActiveKcal scopes to the user and the given local date", async () => {
    const capture: { where?: unknown; select?: unknown } = {};
    const recording: any = {};
    for (const k of ["from", "innerJoin", "leftJoin", "orderBy", "limit"]) {
      recording[k] = () => recording;
    }
    recording.where = (cond: unknown) => {
      capture.where = cond;
      return Promise.resolve([]);
    };
    (getDb as any).mockReturnValue({
      select: (cols: unknown) => {
        capture.select = cols;
        return recording;
      },
    });

    await new HomeReadRepository().getTodayActiveKcal("u1", "2026-06-10");

    const dialect = new PgDialect();
    const where = dialect.sqlToQuery(capture.where as never).sql;
    expect(where).toContain('"daily_activity_data"."user_id"');
    expect(where).toContain('"daily_activity_data"."activity_date"');
    // Sums the ENERGY column, not steps — a copy-paste of getTodaySteps would
    // return a step count in kcal and peg the Train ring.
    const selected = dialect.sqlToQuery(
      (capture.select as { c: unknown }).c as never,
    ).sql;
    expect(selected).toContain('"daily_activity_data"."calories_burned"');
    expect(selected).not.toContain("steps");
  });

  it("getActiveWorkoutStreakCount returns the count or 0", async () => {
    (getDb as any).mockReturnValue({ select: () => chain([{ c: 23 }]) });
    expect(
      await new HomeReadRepository().getActiveWorkoutStreakCount("u1"),
    ).toBe(23);
    (getDb as any).mockReturnValue({ select: () => chain([]) });
    expect(
      await new HomeReadRepository().getActiveWorkoutStreakCount("u1"),
    ).toBe(0);
  });

  it("getRecentPRs maps rows + ISO-formats achievedAt", async () => {
    (getDb as any).mockReturnValue({
      select: () =>
        chain([
          {
            id: "pr1",
            exerciseId: "e1",
            exerciseName: "Bench Press",
            recordType: "1rm",
            value: "100.00",
            achievedAt: new Date("2026-06-07T10:00:00Z"),
          },
        ]),
    });
    const prs = await new HomeReadRepository().getRecentPRs("u1", 5);
    expect(prs[0]).toEqual({
      id: "pr1",
      exerciseId: "e1",
      exerciseName: "Bench Press",
      recordType: "1rm",
      value: 100,
      achievedAt: "2026-06-07T10:00:00.000Z",
    });
  });

  it("getRecentPRs applies exercise scoping before the result limit", async () => {
    const capture: { where?: unknown } = {};
    const recording: any = {};
    for (const k of ["from", "innerJoin", "leftJoin", "orderBy", "limit"]) {
      recording[k] = () => recording;
    }
    recording.where = (condition: unknown) => {
      capture.where = condition;
      return recording;
    };
    recording.then = (resolve: (rows: unknown[]) => unknown) =>
      Promise.resolve([]).then(resolve);
    (getDb as any).mockReturnValue({ select: () => recording });

    await new HomeReadRepository().getRecentPRs("u1", 50, "exercise-42");

    const where = new PgDialect().sqlToQuery(capture.where as never).sql;
    expect(where).toContain('"personal_records"."user_id"');
    expect(where).toContain('"personal_records"."exercise_id"');
  });

  it("getAchievements maps rows + handles null requirements/unlockedAt", async () => {
    (getDb as any).mockReturnValue({
      select: () =>
        chain([
          {
            id: "ua1",
            achievementId: "a1",
            name: "Workout Streak — 4 weeks",
            description: null,
            category: "streak",
            requirements: { streak_type: "workout_streak", threshold: 4 },
            unlockedAt: null,
          },
        ]),
    });
    const rows = await new HomeReadRepository().getAchievements("u1");
    expect(rows[0]).toMatchObject({
      achievementId: "a1",
      category: "streak",
      requirements: { threshold: 4 },
      unlockedAt: null,
    });
  });

  it("getBodyTrend maps series with date + numeric/null fields", async () => {
    (getDb as any).mockReturnValue({
      select: () =>
        chain([
          {
            id: "m1",
            measuredAt: new Date("2026-06-01T08:00:00Z"),
            weightKg: "82.50",
            bodyFat: null,
            loggedByUserId: "coach-1",
          },
        ]),
    });
    // 08:00 UTC on 06-01 is still 06-01 in Sydney (UTC+10/11) → user-local
    // bucketing keeps the date stable here.
    const series = await new HomeReadRepository().getBodyTrend(
      "u1",
      30,
      "Australia/Sydney",
    );
    expect(series[0]).toEqual({
      id: "m1",
      measuredAt: "2026-06-01T08:00:00.000Z",
      date: "2026-06-01",
      weightKg: 82.5,
      bodyFat: null,
      source: "Coach",
    });
  });

  it("maps a self-logged body measurement to a null source", async () => {
    (getDb as any).mockReturnValue({
      select: () =>
        chain([
          {
            id: "m-self",
            measuredAt: new Date("2026-06-01T08:00:00Z"),
            weightKg: "82.50",
            bodyFat: null,
            loggedByUserId: null,
          },
        ]),
    });

    const [point] = await new HomeReadRepository().getBodyTrend(
      "u1",
      30,
      "Europe/London",
    );
    expect(point.source).toBeNull();
  });

  it("getBodyTrend buckets the date by user-local day, not UTC", async () => {
    (getDb as any).mockReturnValue({
      select: () =>
        chain([
          {
            id: "m2",
            // 22:00 UTC 06-01 = 08:00 06-02 in Sydney → local day is 06-02.
            measuredAt: new Date("2026-06-01T22:00:00Z"),
            weightKg: "80.00",
            bodyFat: null,
          },
        ]),
    });
    const series = await new HomeReadRepository().getBodyTrend(
      "u1",
      30,
      "Australia/Sydney",
    );
    expect(series[0].date).toBe("2026-06-02");
  });

  it("getTodaysTraining maps occurrences + derives assignedByType/name from the trainer profile", async () => {
    (getDb as any).mockReturnValue({
      select: () =>
        chain([
          {
            assignmentId: "wa1",
            workoutId: "w1",
            name: "Upper Body",
            estimatedDurationMinutes: 45,
            dueDate: "2026-06-10",
            trainerRole: "personal_trainer",
            trainerName: "Bradley Evans",
            assignedById: "coach-1",
          },
          {
            assignmentId: "wa2",
            workoutId: "w2",
            name: "Rehab Flow",
            estimatedDurationMinutes: null,
            dueDate: null,
            trainerRole: "physiotherapist",
            trainerName: "Jane Physio",
            assignedById: "coach-2",
          },
          {
            assignmentId: "wa3",
            workoutId: "w3",
            name: "Self Push",
            estimatedDurationMinutes: 30,
            dueDate: "2026-06-11",
            // No trainer profile joined (self/ad-hoc) → null attribution.
            trainerRole: null,
            trainerName: null,
            assignedById: "u1",
          },
        ]),
    });
    const items = await new HomeReadRepository().getTodaysTraining(
      "u1",
      "2026-06-10",
    );
    expect(items).toEqual([
      {
        assignmentId: "wa1",
        workoutId: "w1",
        name: "Upper Body",
        estimatedDurationMinutes: 45,
        dueDate: "2026-06-10",
        assignedByType: "personal_trainer",
        assignedByName: "Bradley Evans",
        assignedById: "coach-1",
      },
      {
        assignmentId: "wa2",
        workoutId: "w2",
        name: "Rehab Flow",
        estimatedDurationMinutes: null,
        dueDate: null,
        assignedByType: "physiotherapist",
        assignedByName: "Jane Physio",
        assignedById: "coach-2",
      },
      {
        assignmentId: "wa3",
        workoutId: "w3",
        name: "Self Push",
        estimatedDurationMinutes: 30,
        dueDate: "2026-06-11",
        assignedByType: null,
        assignedByName: null,
        assignedById: "u1",
      },
    ]);
  });

  // QA-11 (device-QA sweep BRIEF-7) SQL-render guard — the canned chain above
  // returns rows regardless of the real `.where()` predicate, so a dropped/
  // wrong due-date filter would still pass. Rendering the captured predicate
  // via PgDialect asserts the emitted SQL text (mocked-DB SQL blind spot the
  // repo's MEMORY warns about, reference_drizzle_groupby_param_bug.md).
  it("getTodaysTraining scopes to today-or-earlier due dates, or null (do-anytime)", async () => {
    const capture: { where?: unknown } = {};
    const recording: any = {};
    for (const k of ["from", "innerJoin", "leftJoin", "orderBy"]) {
      recording[k] = () => recording;
    }
    recording.where = (cond: unknown) => {
      capture.where = cond;
      return recording;
    };
    recording.limit = vi.fn().mockResolvedValue([]);
    (getDb as any).mockReturnValue({ select: () => recording });

    await new HomeReadRepository().getTodaysTraining("u1", "2026-06-10");

    const dialect = new PgDialect();
    const where = dialect.sqlToQuery(capture.where as never).sql;
    expect(where).toContain('"workout_assignments"."due_date"');
    expect(where).toMatch(/is null/i);
    expect(where).toContain("<=");
  });

  it("getActiveProgramme + ensureProgrammeMaterialized delegate to the assignment repo", async () => {
    const repo = new HomeReadRepository();
    const summary = {
      assignmentId: "pa1",
      programId: "p1",
      name: "Strength Foundations",
      week: 4,
      totalWeeks: 12,
      endDate: "2026-08-01",
      startDate: "2026-05-01",
      assignedByName: "Bradley Evans",
    };
    const ensureMaterializedForClient = vi.fn().mockResolvedValue(undefined);
    const getActiveProgrammeForClient = vi.fn().mockResolvedValue(summary);
    (repo as any).programAssignmentRepository = {
      ensureMaterializedForClient,
      getActiveProgrammeForClient,
    };

    await repo.ensureProgrammeMaterialized("u1", "2026-06-10");
    expect(ensureMaterializedForClient).toHaveBeenCalledWith(
      "u1",
      "2026-06-10",
    );

    const active = await repo.getActiveProgramme("u1", "2026-06-10");
    expect(getActiveProgrammeForClient).toHaveBeenCalledWith(
      "u1",
      "2026-06-10",
    );
    expect(active).toEqual(summary);
  });

  it("getUserTimezone returns the profile tz, default Europe/London", async () => {
    (getDb as any).mockReturnValue({
      select: () => chain([{ tz: "America/New_York" }]),
    });
    expect(await new HomeReadRepository().getUserTimezone("u1")).toBe(
      "America/New_York",
    );
    (getDb as any).mockReturnValue({ select: () => chain([]) });
    expect(await new HomeReadRepository().getUserTimezone("u1")).toBe(
      "Europe/London",
    );
  });
});

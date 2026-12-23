/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const volMock = vi.hoisted(() => ({
  getUserTimezone: vi.fn(async () => "Europe/London"),
  totalVolume: vi.fn(async () => 8400),
  dailyVolume: vi.fn(async () => [] as any[]),
  completedSessionCount: vi.fn(async () => 4),
}));
const homeMock = vi.hoisted(() => ({
  getUserTimezone: vi.fn(async () => "Europe/London"),
  getTodaySteps: vi.fn(async () => 7420),
  // Train ring numerator — DAILY active energy (rings.ts).
  getTodayActiveKcal: vi.fn(async () => 371),
  getActiveWorkoutStreakCount: vi.fn(async () => 23),
  getRecentPRs: vi.fn(async () => [{ id: "pr1" }] as any[]),
  getBodyTrend: vi.fn(async () => [{ date: "2026-06-01" }] as any[]),
  getAchievements: vi.fn(async () => [{ id: "ua1" }] as any[]),
  ensureProgrammeMaterialized: vi.fn(async () => undefined),
  getActiveProgramme: vi.fn(async () => ({
    assignmentId: "pa1",
    programId: "p1",
    name: "Strength Foundations",
    week: 4,
    totalWeeks: 12,
    endDate: "2026-08-01",
    startDate: "2026-05-01",
  })),
  getTodaysTraining: vi.fn(async () => [
    {
      assignmentId: "wa1",
      workoutId: "w1",
      name: "Upper Body",
      estimatedDurationMinutes: 45,
      dueDate: "2026-06-10",
      assignedByType: "personal_trainer",
    },
  ]),
}));
const habitMock = vi.hoisted(() => ({ list: vi.fn(async () => [] as any[]) }));
// Move-ring goal source. Default: no Steps habit → DEFAULT_GOAL_STEPS.
const habitConfigMock = vi.hoisted(() => ({
  getActiveDailyTarget: vi.fn(async () => null as number | null),
  getActiveTarget: vi.fn(async () => null as number | null),
}));
const nutEntryMock = vi.hoisted(() => ({
  sumKcalForDay: vi.fn(async () => 1200),
}));
const nutTargetMock = vi.hoisted(() => ({
  // Default: no target → Fuel ring stays gated (matches the assertions below).
  get: vi.fn(async () => null as any),
}));
const streakMock = vi.hoisted(() => ({
  spendTokenManually: vi.fn(async () => ({ id: "s1", freezeTokens: 1 })),
  getActiveStreaksForUser: vi.fn(async () => [
    { id: "s1", streakType: "workout_streak", currentCount: 4 },
  ]),
  // BRIEF-7 QA-1..QA-4: derived Gym/Calories grid rows, merged into
  // buildHabitsGrid's output on GET /users/me/home. Default: no derived rows
  // (no enabled Gym/Calories habit) so existing habits-grid assertions are
  // unaffected unless a test overrides this.
  getDerivedHabitGridRows: vi.fn(async () => [] as any[]),
}));
// specs/20-sleep-quicklog STORY-002 AC 2.5 — Home "sleep" micro-pill.
// Default: no record → the pill stays null (matches the pre-existing
// hardcoded `sleep: null` until a row is actually logged).
const sleepMock = vi.hoisted(() => ({
  getForDate: vi.fn(async () => null as any),
}));
const safeReconcileWorkoutStreakMock = vi.hoisted(() =>
  vi.fn(async () => undefined),
);

vi.mock("../../repositories/volumeRepository", () => ({
  VolumeRepository: vi.fn().mockImplementation(function () {
    return volMock;
  }),
}));
vi.mock("../../repositories/homeReadRepository", () => ({
  HomeReadRepository: vi.fn().mockImplementation(function () {
    return homeMock;
  }),
}));
vi.mock("../../repositories/habitRepository", () => ({
  HabitRepository: vi.fn().mockImplementation(function () {
    return habitMock;
  }),
}));
vi.mock("../../repositories/habitConfigRepository", () => ({
  HabitConfigRepository: vi.fn().mockImplementation(function () {
    return habitConfigMock;
  }),
}));
vi.mock("../../repositories/streakRepository", () => ({
  StreakRepository: vi.fn().mockImplementation(function () {
    return streakMock;
  }),
}));
vi.mock("../../repositories/nutritionEntryRepository", () => ({
  NutritionEntryRepository: vi.fn().mockImplementation(function () {
    return nutEntryMock;
  }),
}));
vi.mock("../../repositories/nutritionTargetRepository", () => ({
  NutritionTargetRepository: vi.fn().mockImplementation(function () {
    return nutTargetMock;
  }),
}));
vi.mock("../../repositories/sleepRepository", () => ({
  SleepRepository: vi.fn().mockImplementation(function () {
    return sleepMock;
  }),
}));
vi.mock("../../streaks/evaluate", () => ({
  safeReconcileWorkoutStreak: safeReconcileWorkoutStreakMock,
}));
vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (h: string | undefined) =>
    h?.startsWith("Bearer ")
      ? { sub: "u1", email: "e", email_verified: true, iat: 0, exp: 9e9 }
      : null,
  ),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx: any) => ctx.user ?? { sub: "u1" }),
}));

const AUTH = { authorization: "Bearer t" };

import { localDateISO } from "../../streaks/period";
import { getTodayRingsHandler } from "../getTodayRingsHandler";
import { getHomeHandler } from "../getHomeHandler";
import { getRecentPRsHandler } from "../getRecentPRsHandler";
import {
  getBodyTrendHandler,
  parseBodyTrendWindow,
} from "../getBodyTrendHandler";
import { getAchievementsHandler } from "../getAchievementsHandler";
import { useFreezeTokenHandler } from "../useFreezeTokenHandler";
import { getStreaksHandler } from "../getStreaksHandler";

describe("Home/You endpoints", () => {
  beforeEach(() => vi.clearAllMocks());

  it("GET /users/me/today-rings returns the ring data", async () => {
    const res = await getTodayRingsHandler.handle(
      new Request("http://localhost/users/me/today-rings", { headers: AUTH }),
    );
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as any;
    expect(data.move.current).toBe(7420);
    expect(data.fuel).toBe("gated");
  });

  it("GET /users/me/achievements reconciles the missing workout streak before reading", async () => {
    const res = await getAchievementsHandler.handle(
      new Request("http://localhost/users/me/achievements", { headers: AUTH }),
    );
    expect(res.status).toBe(200);
    expect(safeReconcileWorkoutStreakMock).toHaveBeenCalledWith("u1");
  });

  it("GET /users/me/today-rings makes Fuel live once a daily kcal target is set", async () => {
    nutTargetMock.get.mockResolvedValueOnce({ dailyKcal: 2000 } as any);
    nutEntryMock.sumKcalForDay.mockResolvedValueOnce(1500);
    const res = await getTodayRingsHandler.handle(
      new Request("http://localhost/users/me/today-rings", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;
    expect(data.fuel).toEqual({
      current: 1500,
      target: 2000,
      pct: 0.75,
      unit: "kcal",
    });
  });

  it("GET /users/me/home aggregates rings + micro + volume + PRs + habits", async () => {
    // Distinct per-window values + the call-count assertion prove the weekly
    // card queries this-week ONCE — not duplicated across loadRings and the
    // card as it used to be (Inspector finding, PR #116).
    volMock.totalVolume
      .mockResolvedValueOnce(8400) // this week
      .mockResolvedValueOnce(7000); // last week
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as any;
    // Train is DAILY active energy now — deliberately NOT the weekly tonnage,
    // which stays the weekly-volume card's number and nothing else.
    expect(data.rings.train).toEqual({
      current: 371,
      target: 500,
      pct: 0.742,
      unit: "kcal",
    });
    expect(data.weeklyVolume.totalKg).toBe(8400);
    // Exactly two totalVolume round-trips: this week + last week. (Was three —
    // loadRings re-issued the this-week query.)
    expect(volMock.totalVolume).toHaveBeenCalledTimes(2);
    expect(data.micro.streak).toBe(23);
    // No sleep_data row for today (sleepMock default) → the pill stays null.
    expect(data.micro.sleep).toBeNull();
    expect(data.weeklyVolume.workouts).toEqual({ completed: 4, target: null });
    expect(data.recentPRs).toHaveLength(1);
    expect(Array.isArray(data.habits)).toBe(true);
    // specs/19-programs STORY-005 — programme slices are topped up first, then
    // surfaced on the aggregate.
    expect(homeMock.ensureProgrammeMaterialized).toHaveBeenCalledWith(
      "u1",
      expect.any(String),
    );
    expect(data.activeProgramme).toMatchObject({
      programId: "p1",
      week: 4,
      totalWeeks: 12,
    });
    expect(data.todaysTraining).toHaveLength(1);
    expect(data.todaysTraining[0]).toMatchObject({
      workoutId: "w1",
      assignedByType: "personal_trainer",
    });
  });

  it("uses the active Gym habit as the weekly workout target", async () => {
    habitConfigMock.getActiveTarget.mockResolvedValueOnce(3);
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;

    expect(data.weeklyVolume.workouts).toEqual({ completed: 4, target: 3 });
    expect(habitConfigMock.getActiveTarget).toHaveBeenCalledWith(
      "u1",
      "gym",
      "weekly",
    );
  });

  it("GET /users/me/home merges DERIVED Gym/Calories rows into the completions-based habits grid (BRIEF-7 QA-1..QA-4)", async () => {
    // A manual habit (Water) still comes from habit_completions, unaffected.
    const today = localDateISO(new Date(), "Europe/London");
    habitMock.list.mockResolvedValueOnce([
      { goalId: "water-goal", localCompletedDate: today } as any,
    ]);
    // Gym/Calories never write a completion row — StreakRepository derives
    // their tile straight from workout_sessions / nutrition_entries.
    streakMock.getDerivedHabitGridRows.mockResolvedValueOnce([
      {
        goalId: "gym-goal",
        days: [false, false, false, false, false, false, true],
      },
      {
        goalId: "cal-goal",
        days: [false, false, false, false, false, false, false],
      },
    ] as any);

    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;

    expect(data.habits).toHaveLength(3);
    expect(
      data.habits.find((r: any) => r.goalId === "water-goal"),
    ).toBeTruthy();
    const gymRow = data.habits.find((r: any) => r.goalId === "gym-goal");
    expect(gymRow.days[6]).toBe(true); // today, derived from a logged session
    const calRow = data.habits.find((r: any) => r.goalId === "cal-goal");
    expect(calRow.days.every((d: boolean) => d === false)).toBe(true); // enabled, no qualifying day yet — tile still renders
    expect(streakMock.getDerivedHabitGridRows).toHaveBeenCalledWith(
      "u1",
      expect.any(Array),
      "Europe/London",
    );
  });

  it("GET /users/me/home returns micro.sleep as the formatted duration when a record exists (specs/20-sleep-quicklog STORY-002 AC 2.5)", async () => {
    sleepMock.getForDate.mockResolvedValueOnce({
      id: "sd1",
      userId: "u1",
      sleepDate: "2026-07-16",
      durationMinutes: 450,
      dataSource: "manual",
    } as any);
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;
    expect(data.micro.sleep).toBe("7h 30m");
    expect(sleepMock.getForDate).toHaveBeenCalledWith("u1", expect.any(String));
  });

  it("GET /users/me/home returns micro.sleep as null when nothing is logged for today", async () => {
    sleepMock.getForDate.mockResolvedValueOnce(null as any);
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;
    expect(data.micro.sleep).toBeNull();
  });

  // getHomeHandler composes the rings INLINE rather than calling loadRings (see
  // the fan-out comment there), so the goal-resolution rules need proving on
  // this path too — they are the ones that can silently drift apart.
  it("GET /users/me/home uses the Steps habit target as the Move goal", async () => {
    habitConfigMock.getActiveDailyTarget.mockResolvedValueOnce(8000);
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;
    expect(habitConfigMock.getActiveDailyTarget).toHaveBeenCalledWith(
      "u1",
      "steps",
    );
    expect(data.rings.move.target).toBe(8000);
  });

  it("GET /users/me/home falls back to the default step goal with no habit", async () => {
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;
    expect(data.rings.move.target).toBe(10000);
  });

  it("GET /users/me/home ignores a non-positive habit target", async () => {
    habitConfigMock.getActiveDailyTarget.mockResolvedValueOnce(0);
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    const { data } = (await res.json()) as any;
    expect(data.rings.move.target).toBe(10000);
  });

  it("GET /users/me/home survives a programme top-up failure", async () => {
    homeMock.ensureProgrammeMaterialized.mockRejectedValueOnce(
      new Error("neon timeout"),
    );
    const res = await getHomeHandler.handle(
      new Request("http://localhost/users/me/home", { headers: AUTH }),
    );
    // The top-up is best-effort — the Home render must not 500 on its failure.
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as any;
    expect(data.rings).toBeDefined();
  });

  it("GET /users/me/prs parses limit (default 5, cap 50)", async () => {
    await getRecentPRsHandler.handle(
      new Request("http://localhost/users/me/prs?limit=20", { headers: AUTH }),
    );
    expect(homeMock.getRecentPRs).toHaveBeenCalledWith(
      "u1",
      20,
      undefined,
      "en",
    );
    await getRecentPRsHandler.handle(
      new Request("http://localhost/users/me/prs?limit=999", { headers: AUTH }),
    );
    expect(homeMock.getRecentPRs).toHaveBeenCalledWith(
      "u1",
      50,
      undefined,
      "en",
    );
    await getRecentPRsHandler.handle(
      new Request("http://localhost/users/me/prs", { headers: AUTH }),
    );
    expect(homeMock.getRecentPRs).toHaveBeenCalledWith(
      "u1",
      5,
      undefined,
      "en",
    );
  });

  it("GET /users/me/prs scopes by exercise before applying the limit", async () => {
    await getRecentPRsHandler.handle(
      new Request(
        "http://localhost/users/me/prs?limit=50&exerciseId=exercise-42",
        { headers: AUTH },
      ),
    );
    expect(homeMock.getRecentPRs).toHaveBeenCalledWith(
      "u1",
      50,
      "exercise-42",
      "en",
    );
  });

  it("GET /users/me/body-trend parses the window", async () => {
    const res = await getBodyTrendHandler.handle(
      new Request("http://localhost/users/me/body-trend?window=90d", {
        headers: AUTH,
      }),
    );
    expect(res.status).toBe(200);
    expect(homeMock.getBodyTrend).toHaveBeenCalledWith(
      "u1",
      90,
      "Europe/London",
    );
  });

  it("GET /users/me/achievements returns unlocked achievements", async () => {
    const res = await getAchievementsHandler.handle(
      new Request("http://localhost/users/me/achievements", { headers: AUTH }),
    );
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as any;
    expect(data).toHaveLength(1);
  });

  it("POST use-token spends a token (200) or 400 when none", async () => {
    const ok = await useFreezeTokenHandler.handle(
      new Request("http://localhost/users/me/streaks/s1/use-token", {
        method: "POST",
        headers: AUTH,
      }),
    );
    expect(ok.status).toBe(200);
    expect(streakMock.spendTokenManually).toHaveBeenCalledWith("u1", "s1");

    streakMock.spendTokenManually.mockResolvedValueOnce(null as any);
    const denied = await useFreezeTokenHandler.handle(
      new Request("http://localhost/users/me/streaks/s1/use-token", {
        method: "POST",
        headers: AUTH,
      }),
    );
    expect(denied.status).toBe(400);
  });

  it("GET /users/me/streaks returns the user's active streaks", async () => {
    const res = await getStreaksHandler.handle(
      new Request("http://localhost/users/me/streaks", { headers: AUTH }),
    );
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as any;
    expect(data[0].streakType).toBe("workout_streak");
    expect(streakMock.getActiveStreaksForUser).toHaveBeenCalledWith("u1");
  });

  it("requires authentication", async () => {
    const res = await getAchievementsHandler.handle(
      new Request("http://localhost/users/me/achievements"),
    );
    expect(res.status).toBe(401);
  });
});

describe("parseBodyTrendWindow", () => {
  it("parses Nd, defaults to 30, caps at 366", () => {
    expect(parseBodyTrendWindow("90d")).toBe(90);
    expect(parseBodyTrendWindow(undefined)).toBe(30);
    expect(parseBodyTrendWindow("nope")).toBe(30);
    expect(parseBodyTrendWindow("0d")).toBe(30);
    expect(parseBodyTrendWindow("999d")).toBe(366);
  });
});

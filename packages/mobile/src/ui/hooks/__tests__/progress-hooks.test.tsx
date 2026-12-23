import type { HabitCompletion } from "@/domain/models/habit-completion";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok, type ApiError, type Result } from "@/shared/errors";
import type { BodyTrendPoint } from "@/domain/models/progress";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  useGetHome,
  useGetTodayRings,
  useGetWeeklyVolume,
  useGetRecentPRs,
  useGetPRHistory,
  useGetVolumeStats,
  useGetBodyMeasurements,
  useGetBodyMeasurementHistory,
  useGetAchievements,
  useGetStreaks,
  useGetHabits,
  buildHabitGrid,
  useLogMeasurement,
  useUseFreezeToken,
} from "@/ui/hooks";
// `today` in these habit tests MUST be derived the SAME way the hook is
// (device-local calendar day via localDayISO), not from `new Date().toISOString()`
// (UTC). The two diverge just after local midnight in a positive-offset zone —
// e.g. 00:30 BST Monday is still Sunday in UTC — which put the test's UTC "today"
// in the PREVIOUS Mon→Sun window and failed `weekDates.indexOf(today)` on Mondays.
import {
  forgetBootstrapSections,
  rememberBootstrapSection,
} from "@/application/bootstrap/freshness";
import { localDayISO } from "@/shared/utils";
import { defaultHabitConfig } from "@/domain/models/habit-config";
import { useReflectStepsHabit } from "@/ui/hooks/useReflectStepsHabit";

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const USER = "user-1";

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

function wrap(adapters: Adapters) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
  };
}

function setup() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  return { api, storage, wrapper: wrap(makeAdapters(api, storage)) };
}

beforeEach(() => mockFetch.mockClear());

describe("Progress/Home read hooks (cache-first + refresh)", () => {
  it("useGetHome populates from the aggregate endpoint", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetHome(), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data?.rings.fuel).toBe("gated");
  });

  it("useGetTodayRings seeds from cached home then refreshes", async () => {
    const { storage, wrapper } = setup();
    storage.cacheHome(USER, {
      rings: {
        move: { current: 5, target: 10, pct: 0.5, unit: "steps" },
        train: { current: 0, target: 1, pct: 0, unit: "kg" },
        fuel: "gated",
        todayPct: 25,
      },
      micro: { streak: 0, water: null, strain: null, sleep: null },
      weeklyVolume: {
        days: [],
        totalKg: 0,
        deltaPct: null,
        workouts: { completed: 0, target: 5 },
      },
      recentPRs: [],
      habits: [],
      todayWorkout: [],
      activeProgramme: null,
      todaysTraining: [],
    });
    const { result } = renderHook(() => useGetTodayRings(), { wrapper });
    expect(result.current.data?.move.current).toBe(5); // cache-first
    await waitFor(() => expect(result.current.isRefreshing).toBe(false));
  });

  it("useGetWeeklyVolume refreshes", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetWeeklyVolume(), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data?.workouts.target).toBe(5);
  });

  it("useGetRecentPRs caches PRs", async () => {
    const { api, storage, wrapper } = setup();
    api.recentPRs = [
      {
        id: "pr1",
        userId: USER,
        exerciseId: "e1",
        exerciseName: "Bench",
        recordType: "1rm",
        value: 100,
        achievedAt: "2026-06-07T00:00:00.000Z",
        sessionId: null,
        setId: null,
      },
    ];
    const { result } = renderHook(() => useGetRecentPRs(5), { wrapper });
    await waitFor(() => expect(result.current.data?.length).toBe(1));
    expect(storage.getPersonalRecords(USER).length).toBe(1);
  });

  it("useGetPRHistory uses the deeper limit", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPRHistory(), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
  });

  it("useGetVolumeStats refreshes + caches", async () => {
    const { storage, wrapper } = setup();
    const { result } = renderHook(() => useGetVolumeStats("month"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(storage.getCachedVolumeStats(USER)).not.toBeNull();
  });

  it("useGetBodyMeasurements refreshes", async () => {
    const { api, wrapper } = setup();
    api.bodyTrend = [{ date: "2026-06-01", weightKg: 80, bodyFat: null }];
    const { result } = renderHook(() => useGetBodyMeasurements(30), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data?.length).toBe(1));
  });

  it("long-window body history bypasses the shared 30-day cache", async () => {
    const { api, storage, wrapper } = setup();
    const cached = [{ date: "2026-08-01", weightKg: 80, bodyFat: null }];
    storage.cacheBodyTrend(USER, cached);
    api.bodyTrend = [
      { date: "2025-09-01", weightKg: 85, bodyFat: null },
      ...cached,
    ];
    const fetch = jest.spyOn(api, "getBodyTrend");

    const { result } = renderHook(() => useGetBodyMeasurementHistory(366), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data?.length).toBe(2));
    expect(fetch).toHaveBeenCalledWith("366d");
    expect(storage.getCachedBodyTrend(USER)).toEqual(cached);
  });

  it("keeps optimistic history and ignores an older request", async () => {
    const { api, storage, wrapper } = setup();
    let resolveInitial!: (value: Result<BodyTrendPoint[], ApiError>) => void;
    const initial = new Promise<Result<BodyTrendPoint[], ApiError>>(
      (resolve) => {
        resolveInitial = resolve;
      },
    );
    jest
      .spyOn(api, "getBodyTrend")
      .mockImplementationOnce(() => initial)
      .mockResolvedValueOnce(ok([]));
    const { result } = renderHook(() => useGetBodyMeasurementHistory(366), {
      wrapper,
    });

    const optimistic = {
      date: "2026-09-01",
      measuredAt: "2026-09-01T12:00:00.000Z",
      weightKg: null,
      bodyFat: 18,
    };
    storage.enqueueMutation({
      entityType: "measurement",
      entityId: optimistic.date,
      operation: "create",
      payload: {
        bodyFatPercentage: optimistic.bodyFat,
        measuredAt: "2026-09-01T12:00:00.000Z",
      },
      endpoint: "/measurements",
      method: "POST",
    });
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.data).toEqual([optimistic]);

    await act(async () => {
      resolveInitial(ok([{ date: "2026-08-31", weightKg: 80, bodyFat: null }]));
      await initial;
    });
    expect(result.current.data).toEqual([optimistic]);
  });

  it("preserves distinct same-day server measurements when merging cache", async () => {
    const { api, storage, wrapper } = setup();
    const morning = {
      id: "morning",
      measuredAt: "2026-09-01T08:00:00.000Z",
      date: "2026-09-01",
      weightKg: 80,
      bodyFat: null,
    };
    const evening = {
      id: "evening",
      measuredAt: "2026-09-01T18:00:00.000Z",
      date: "2026-09-01",
      weightKg: 79.5,
      bodyFat: 18,
    };
    storage.cacheBodyTrend(USER, [
      { date: "2026-09-01", weightKg: 79.5, bodyFat: 18 },
    ]);
    api.bodyTrend = [morning, evening];

    const { result } = renderHook(() => useGetBodyMeasurementHistory(366), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(result.current.data).toEqual([morning, evening]);
  });

  it("does not fabricate a composite row from the trend cache", async () => {
    const { api, storage, wrapper } = setup();
    const weight = {
      date: "2026-09-01",
      weightKg: 80,
      bodyFat: null,
    };
    const bodyFat = {
      measuredAt: "2026-09-01T18:00:00.000Z",
      date: "2026-09-01",
      weightKg: null,
      bodyFat: 18,
    };
    storage.cacheBodyTrend(USER, [
      { date: "2026-09-01", weightKg: 80, bodyFat: 18 },
    ]);
    storage.enqueueMutation({
      entityType: "measurement",
      entityId: "2026-09-01",
      operation: "create",
      payload: {
        bodyFatPercentage: 18,
        measuredAt: "2026-09-01T18:00:00.000Z",
      },
      endpoint: "/measurements",
      method: "POST",
    });
    api.bodyTrend = [weight, bodyFat];

    const { result } = renderHook(() => useGetBodyMeasurementHistory(366), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(result.current.data).toEqual([weight, bodyFat]);
  });

  it("keeps an identical new pending measurement beside an older row", async () => {
    const { api, storage, wrapper } = setup();
    const older = {
      id: "older",
      measuredAt: "2026-09-01T08:00:00.000Z",
      date: "2026-09-01",
      weightKg: 80,
      bodyFat: null,
    };
    storage.enqueueMutation({
      entityType: "measurement",
      entityId: "2026-09-01",
      operation: "create",
      payload: {
        weightKg: 80,
        measuredAt: "2026-09-01T18:00:00.000Z",
      },
      endpoint: "/measurements",
      method: "POST",
    });
    api.bodyTrend = [older];

    const { result } = renderHook(() => useGetBodyMeasurementHistory(366), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(result.current.data).toEqual([
      older,
      {
        measuredAt: "2026-09-01T18:00:00.000Z",
        date: "2026-09-01",
        weightKg: 80,
        bodyFat: null,
      },
    ]);
  });

  it("useGetAchievements refreshes", async () => {
    const { api, wrapper } = setup();
    api.achievements = [
      {
        id: "ua1",
        achievementId: "a1",
        name: "Streak",
        description: null,
        category: "streak",
        requirements: null,
        unlockedAt: null,
      },
    ];
    const { result } = renderHook(() => useGetAchievements(), { wrapper });
    await waitFor(() => expect(result.current.data?.length).toBe(1));
  });

  it("useGetStreaks refreshes from the API", async () => {
    const { api, wrapper } = setup();
    api.streaks = [
      {
        id: "s1",
        userId: USER,
        streakType: "workout_streak",
        sourceGoalId: null,
        period: "weekly",
        currentCount: 4,
        longestCount: 8,
        lastPeriodEnd: "2026-06-07",
        freezeTokens: 2,
        status: "active",
      },
    ];
    const { result } = renderHook(() => useGetStreaks(), { wrapper });
    await waitFor(() => expect(result.current.data?.length).toBe(1));
    expect(result.current.data?.[0].freezeTokens).toBe(2);
  });

  it("useGetHabits builds the 7-day grid", async () => {
    const { api, wrapper } = setup();
    api.habitCompletions = [
      {
        id: "h1",
        userId: USER,
        goalId: "g1",
        completedAt: new Date().toISOString(),
        // Anchor to the device-local day (same basis as the hook's window) so
        // the completion always lands inside this week's Mon→Sun grid, even
        // just after local midnight when the UTC day is still yesterday.
        localCompletedDate: localDayISO(),
        value: null,
      },
    ];
    const { result } = renderHook(() => useGetHabits(), { wrapper });
    await waitFor(() => expect(result.current.habits.length).toBe(1));
    // Mon→Sun grid: today's single completion lands on exactly one day (today),
    // wherever it falls in the week — no longer always the last column.
    expect(result.current.habits[0].days).toHaveLength(7);
    expect(result.current.habits[0].days.filter(Boolean)).toHaveLength(1);
  });

  // BRIEF-7 QA-1..QA-4 (mobile half): Gym/Calories never write a real
  // habit_completions row, so their grid tile is DERIVED — the backend
  // returns synthetic `derived-<goalId>-<date>` rows only when the caller
  // opts in with `includeDerived: true`.
  it("useGetHabits opts into includeDerived and ticks Gym from a synthetic derived row", async () => {
    const { api, wrapper } = setup();
    const today = localDayISO();
    api.habitConfigs = [
      {
        category: "gym",
        enabled: true,
        goalId: "g-gym",
        assignedByCoach: false,
        locked: false,
        targetValue: 3,
        unit: "x",
        period: "weekly",
        completionRule: "count",
        daysPerWeek: null,
        tolerancePct: null,
        pending: null,
      },
    ];
    // Gym never writes a real completion — this row is the DERIVED shape the
    // backend synthesises, id-tagged `derived-…`.
    api.habitCompletions = [
      {
        id: `derived-g-gym-${today}`,
        userId: USER,
        goalId: "g-gym",
        completedAt: `${today}T12:00:00.000Z`,
        localCompletedDate: today,
        value: null,
      },
    ];
    const { result } = renderHook(() => useGetHabits(), { wrapper });
    await waitFor(() => expect(result.current.habits.length).toBe(1));

    expect(api.lastGetHabitCompletionsParams).toMatchObject({
      window: "7d",
      includeDerived: true,
    });
    const gym = result.current.habits.find((h) => h.id === "g-gym");
    expect(gym?.days.filter(Boolean)).toHaveLength(1);
  });

  it("uses the habit setup the launch read brought, without asking again", async () => {
    const { api, wrapper } = setup();
    const getConfigs = jest.spyOn(api, "getHabitConfigs");
    rememberBootstrapSection(USER, "habitConfig", Date.now(), [
      { ...defaultHabitConfig("sleep"), goalId: "g-sleep", enabled: true },
    ]);
    try {
      const { result } = renderHook(() => useGetHabits(), { wrapper });
      await waitFor(() =>
        expect(result.current.habits[0]?.category).toBe("sleep"),
      );
      expect(getConfigs).not.toHaveBeenCalled();
    } finally {
      forgetBootstrapSections(USER);
    }
  });

  it("keeps the habit setup on a phone without one, so logging can tick it", async () => {
    const water = { ...defaultHabitConfig("water"), goalId: "g-water" };
    const { api, storage, wrapper } = setup();
    api.habitConfigs = [{ ...water, enabled: true, pending: null }];
    const first = renderHook(() => useGetHabits(), { wrapper });
    await waitFor(() => expect(first.result.current.habits).toHaveLength(1));
    expect(storage.getHabitConfigs(USER)).toMatchObject([
      { category: "water", goalId: "g-water", enabled: true },
    ]);
    first.unmount();

    // A copy already there may hold unsent edits: the read leaves it alone.
    storage.cacheHabitConfigs(USER, [
      { ...water, enabled: true, targetValue: 3 },
    ]);
    const again = renderHook(() => useGetHabits(), { wrapper });
    await act(async () => {});
    expect(again.result.current.habits).toHaveLength(1);
    expect(storage.getHabitConfigs(USER)[0]?.targetValue).toBe(3);
  });

  it("never persists a derived-id row to the offline cache", async () => {
    const { api, storage, wrapper } = setup();
    const today = localDayISO();
    api.habitCompletions = [
      {
        id: `derived-g-cal-${today}`,
        userId: USER,
        goalId: "g-cal",
        completedAt: `${today}T12:00:00.000Z`,
        localCompletedDate: today,
        value: null,
      },
      {
        id: "h-real",
        userId: USER,
        goalId: "g-water",
        completedAt: `${today}T12:00:00.000Z`,
        localCompletedDate: today,
        value: null,
      },
    ];
    const { result } = renderHook(() => useGetHabits(), { wrapper });
    // Both rows reach the in-memory grid state (real + derived merge)...
    await waitFor(() => expect(result.current.data?.length).toBe(2));

    // ...but only the REAL row is ever written to the SQLite cache — a
    // derived row must never enter the offline store, so nothing could ever
    // route it through the toggle mutation / sync-queue path.
    const cached = storage.getCachedHabitCompletions(USER, {});
    expect(cached).toHaveLength(1);
    expect(cached[0].id).toBe("h-real");
    expect(cached.some((c) => c.id.startsWith("derived-"))).toBe(false);
  });

  it("keeps derived Gym/Calories ticks across a reload() (post-toggle refresh)", async () => {
    // Regression (Inspector Brad 🟠): the toggle path calls reload(), which
    // re-reads the SQLite cache — and derived rows are deliberately stripped
    // from that cache. Without the in-memory derived ref, the Gym tile would
    // blank after any grid toggle until a manual pull-to-refresh.
    const { api, wrapper } = setup();
    const today = localDayISO();
    api.habitConfigs = [
      {
        category: "gym",
        enabled: true,
        goalId: "g-gym",
        assignedByCoach: false,
        locked: false,
        targetValue: 3,
        unit: "x",
        period: "weekly",
        completionRule: "count",
        daysPerWeek: null,
        tolerancePct: null,
        pending: null,
      },
    ];
    api.habitCompletions = [
      {
        id: `derived-g-gym-${today}`,
        userId: USER,
        goalId: "g-gym",
        completedAt: `${today}T12:00:00.000Z`,
        localCompletedDate: today,
        value: null,
      },
    ];
    const { result } = renderHook(() => useGetHabits(), { wrapper });
    await waitFor(() =>
      expect(
        result.current.habits
          .find((h) => h.id === "g-gym")
          ?.days.filter(Boolean),
      ).toHaveLength(1),
    );

    // Simulate the post-toggle cache re-read.
    act(() => result.current.reload());

    // The derived Gym tick survives — reload re-points res.data at the
    // (derived-stripped) cache, but the in-memory ref re-merges it.
    expect(
      result.current.habits.find((h) => h.id === "g-gym")?.days.filter(Boolean),
    ).toHaveLength(1);
  });

  describe("buildHabitGrid (config-aware)", () => {
    const week = [
      "2026-06-22",
      "2026-06-23",
      "2026-06-24",
      "2026-06-25",
      "2026-06-26",
      "2026-06-27",
      "2026-06-28",
    ];
    const cfg = (over: Record<string, unknown>) => ({
      category: "water",
      enabled: true,
      goalId: "g-water",
      assignedByCoach: false,
      locked: false,
      targetValue: 2,
      unit: "L",
      period: "daily",
      completionRule: "value_gte",
      daysPerWeek: null,
      tolerancePct: null,
      pending: null,
      ...over,
    });

    it("a completion saved without its local day counts on the day it was made", () => {
      const [water] = buildHabitGrid(
        [
          {
            id: "old",
            userId: USER,
            goalId: "g-water",
            completedAt: "2026-06-24T12:00:00.000Z",
            value: 2,
          },
        ],
        week,
        [cfg({})],
      );
      expect(water?.days.indexOf(true)).toBe(2);
    });

    it("renders one tile per enabled config with mapped label/tone, even with no completions", () => {
      const habits = buildHabitGrid([], week, [
        cfg({ category: "water", goalId: "g-water" }),
        cfg({ category: "gym", goalId: "g-gym" }),
      ]);
      expect(habits).toHaveLength(2);
      // T-18.7.6: label/tone come from the canonical category metadata — the
      // prototype tones (water=primary, gym=ember), replacing the earlier
      // placeholder that mis-toned gym as success.
      expect(habits[0]).toMatchObject({ label: "Water", tone: "primary" });
      expect(habits[1]).toMatchObject({ label: "Gym", tone: "ember" });
      // No completions → all 7 days false.
      expect(habits[0].days.filter(Boolean)).toHaveLength(0);
    });

    it("marks completion days against the configured goal", () => {
      const habits = buildHabitGrid(
        [
          {
            id: "c1",
            userId: USER,
            goalId: "g-water",
            completedAt: `${week[2]}T10:00:00.000Z`,
            localCompletedDate: week[2],
            value: null,
          },
        ],
        week,
        [cfg({ category: "water", goalId: "g-water" })],
      );
      expect(habits[0].days[2]).toBe(true);
      expect(habits[0].days.filter(Boolean)).toHaveLength(1);
    });

    it("filters out disabled configs and ones with no goalId", () => {
      const habits = buildHabitGrid([], week, [
        cfg({ category: "water", goalId: "g-water", enabled: true }),
        cfg({ category: "gym", goalId: "g-gym", enabled: false }),
        cfg({ category: "sleep", goalId: null, enabled: true }),
      ]);
      expect(habits).toHaveLength(1);
      expect(habits[0].label).toBe("Water");
    });

    it("keeps a pending-DISABLE this week (it still counts) and hides a pending-ENABLE until Monday", () => {
      // A disable defers to Monday: live `enabled:true` + pending
      // `{config:{enabled:false}}`. It STILL scores this week, so it must stay
      // on the grid so the user can hit it — dropping it would strand a habit
      // that still counts (guaranteed miss). It leaves on Monday. A pending
      // ENABLE (live off) is NOT counting yet, so it stays hidden until Monday.
      const habits = buildHabitGrid([], week, [
        cfg({
          category: "water",
          goalId: "g-water",
          enabled: true, // live-on, disable pending → still counts this week
          pending: { from: "2026-06-29", config: { enabled: false } },
        }),
        cfg({
          category: "gym",
          goalId: "g-gym",
          enabled: false, // live-off, enable pending → not counting yet
          pending: { from: "2026-06-29", config: { enabled: true } },
        }),
      ]);
      expect(habits).toHaveLength(1);
      expect(habits[0].label).toBe("Water");
    });

    it("falls back to the category name + primary tone for an unknown category", () => {
      const habits = buildHabitGrid([], week, [
        cfg({ category: "meditation", goalId: "g-x" }),
      ]);
      expect(habits[0]).toMatchObject({ label: "meditation", tone: "primary" });
    });

    it("uses the completions-only legacy path when no configs are supplied", () => {
      const habits = buildHabitGrid(
        [
          {
            id: "c1",
            userId: USER,
            goalId: "g-legacy",
            completedAt: `${week[1]}T10:00:00.000Z`,
            localCompletedDate: week[1],
            value: null,
          },
        ],
        week,
        [],
      );
      expect(habits).toHaveLength(1);
      expect(habits[0].id).toBe("g-legacy");
    });

    it("regression fix: threads the config's live targetValue through for a value_gte habit", () => {
      const habits = buildHabitGrid([], week, [
        cfg({ category: "water", goalId: "g-water", targetValue: 2.5 }),
      ]);
      expect(habits[0].targetValue).toBe(2.5);
      expect(habits[0].toggleable).toBe(true);
    });

    it("regression fix: Calories is toggleable=false with targetValue null regardless of its configured target", () => {
      const habits = buildHabitGrid([], week, [
        cfg({
          category: "calories",
          goalId: "g-cals",
          completionRule: "within_tolerance",
          targetValue: 2000,
        }),
      ]);
      expect(habits[0].toggleable).toBe(false);
      expect(habits[0].targetValue).toBeNull();
    });

    it("residual fix: Gym stays toggleable but gets NO targetValue (count never requires one; stays byte-identical to legacy)", () => {
      const habits = buildHabitGrid([], week, [
        cfg({
          category: "gym",
          goalId: "g-gym",
          completionRule: "count",
          targetValue: 3,
        }),
      ]);
      expect(habits[0].toggleable).toBe(true);
      // The 3-session target is real, but a completion row never carries a
      // value for `count` — threading it would send an inert `value` the
      // server drops. Only value_gte habits (water/steps/sleep) get one.
      expect(habits[0].targetValue).toBeNull();
    });
  });

  it("buckets a habit by its local day, not the completedAt UTC slice (tz≥+12)", async () => {
    const { api, wrapper } = setup();
    const today = localDayISO();
    // completedAt is the PRIOR calendar day in UTC, but the server's
    // authoritative local day is today — a tz≥+12 morning toggle the server
    // clamped back. The grid must mark today's column, not the prior day's.
    const prior = new Date(`${today}T00:00:00.000Z`);
    prior.setUTCDate(prior.getUTCDate() - 1);
    api.habitCompletions = [
      {
        id: "h1",
        userId: USER,
        goalId: "g1",
        completedAt: `${prior.toISOString().slice(0, 10)}T19:00:00.000Z`,
        localCompletedDate: today,
        value: null,
      },
    ];
    const { result } = renderHook(() => useGetHabits(), { wrapper });
    await waitFor(() => expect(result.current.habits.length).toBe(1));
    const { weekDates, habits } = result.current;
    const todayIdx = weekDates.indexOf(today);
    expect(todayIdx).toBeGreaterThanOrEqual(0);
    const trueCols = habits[0].days
      .map((d, i) => (d ? i : -1))
      .filter((i) => i >= 0);
    expect(trueCols).toEqual([todayIdx]);
  });

  it("useGetHabits exposes a Mon→Sun weekDates window aligned with the grid", async () => {
    const { api, wrapper } = setup();
    const today = localDayISO();
    api.habitCompletions = [
      {
        id: "h1",
        userId: USER,
        goalId: "g1",
        completedAt: new Date().toISOString(),
        // Local-day anchor (see the import note) so the completion buckets to
        // today's column regardless of the UTC/local day offset.
        localCompletedDate: today,
        value: null,
      },
    ];
    const { result } = renderHook(() => useGetHabits(), { wrapper });
    await waitFor(() => expect(result.current.habits.length).toBe(1));
    const { weekDates, habits } = result.current;
    expect(weekDates).toHaveLength(7);
    // Monday-first + strictly ascending (lexicographic == chronological here).
    expect([...weekDates].sort()).toEqual(weekDates);
    // The single `true` column is exactly the one weekDates labels as today —
    // weekDates and the grid columns are built from one shared window, so they
    // can never index different weeks (regression: weekDates was frozen at
    // mount while the grid re-captured the day, drifting after midnight).
    const idx = weekDates.indexOf(today);
    expect(idx).toBeGreaterThanOrEqual(0);
    const trueCols = habits[0].days
      .map((d, i) => (d ? i : -1))
      .filter((i) => i >= 0);
    expect(trueCols).toEqual([idx]);
  });
});

describe("Progress/Home mutation hooks", () => {
  it("useLogMeasurement appends body-trend + validates", async () => {
    const { storage, wrapper } = setup();
    const { result } = renderHook(() => useLogMeasurement(), { wrapper });
    let res: { ok: boolean } | undefined;
    await act(async () => {
      res = await result.current.mutate({ weightKg: 82.5 }, "2026-06-10");
    });
    expect(res?.ok).toBe(true);
    expect(storage.getCachedBodyTrend(USER)).toHaveLength(1);

    let bad: { ok: boolean } | undefined;
    await act(async () => {
      bad = await result.current.mutate({});
    });
    expect(bad?.ok).toBe(false);
  });

  it("useUseFreezeToken updates the cached streak", async () => {
    const { storage, wrapper } = setup();
    storage.cacheStreaks(USER, [
      {
        id: "s1",
        userId: USER,
        streakType: "workout_streak",
        sourceGoalId: null,
        period: "weekly",
        currentCount: 4,
        longestCount: 4,
        lastPeriodEnd: "2026-06-07",
        freezeTokens: 2,
        status: "active",
      },
    ]);
    const { result } = renderHook(() => useUseFreezeToken(), { wrapper });
    await act(async () => {
      await result.current.mutate("s1");
    });
    // in-memory adapter returns freezeTokens: 0 for the streak
    expect(storage.getCachedStreaks(USER)[0].freezeTokens).toBe(0);
  });
});

// BRIEF-7 QA-1..QA-4 (mobile half) — the reactive steps→habit bridge trigger
// point. Mirrors the water/sleep bridge behaviour (tick/un-tick/idempotent)
// but driven by re-rendering with a new `steps` value instead of a user
// action, since that's how HomeContainer actually calls this hook.
describe("useReflectStepsHabit", () => {
  const stepsHabitConfig = (
    over: Partial<import("@/domain/models/habit-config").HabitConfig> = {},
  ): import("@/domain/models/habit-config").HabitConfig => ({
    ...defaultHabitConfig("steps"),
    enabled: true,
    goalId: "g-steps",
    targetValue: 8000,
    ...over,
  });

  it("ticks the steps habit once steps reach the configured target", async () => {
    const { storage, wrapper } = setup();
    storage.cacheHabitConfigs(USER, [stepsHabitConfig()]);

    const { rerender } = renderHook(
      ({ steps }: { steps: number | null }) => useReflectStepsHabit(steps),
      { wrapper, initialProps: { steps: null as number | null } },
    );
    expect(
      storage.getCachedHabitCompletions(USER, { goalId: "g-steps" }),
    ).toHaveLength(0);

    rerender({ steps: 8200 });
    await waitFor(() =>
      expect(
        storage.getCachedHabitCompletions(USER, { goalId: "g-steps" }),
      ).toHaveLength(1),
    );
  });

  it("does not tick while steps stay below the target", async () => {
    const { storage, wrapper } = setup();
    storage.cacheHabitConfigs(USER, [stepsHabitConfig()]);

    const { rerender } = renderHook(
      ({ steps }: { steps: number | null }) => useReflectStepsHabit(steps),
      { wrapper, initialProps: { steps: null as number | null } },
    );
    rerender({ steps: 1200 });
    rerender({ steps: 4000 });

    await waitFor(() => {
      expect(storage.getPendingMutations()).toHaveLength(0);
    });
    expect(
      storage.getCachedHabitCompletions(USER, { goalId: "g-steps" }),
    ).toHaveLength(0);
  });

  it("does not double-write once already ticked, across repeated re-reads", async () => {
    const { storage, wrapper } = setup();
    storage.cacheHabitConfigs(USER, [stepsHabitConfig()]);

    const { rerender } = renderHook(
      ({ steps }: { steps: number | null }) => useReflectStepsHabit(steps),
      { wrapper, initialProps: { steps: null as number | null } },
    );
    rerender({ steps: 8200 });
    await waitFor(() =>
      expect(
        storage.getCachedHabitCompletions(USER, { goalId: "g-steps" }),
      ).toHaveLength(1),
    );
    rerender({ steps: 9000 });
    rerender({ steps: 9500 });

    const habitMutations = storage
      .getPendingMutations()
      .filter((m) => m.entityType === "habit_completion");
    expect(habitMutations).toHaveLength(1);
  });

  it("is a no-op with no steps habit configured", async () => {
    const { storage, wrapper } = setup();
    const { rerender } = renderHook(
      ({ steps }: { steps: number | null }) => useReflectStepsHabit(steps),
      { wrapper, initialProps: { steps: null as number | null } },
    );
    rerender({ steps: 12000 });
    await waitFor(() => {
      expect(storage.getPendingMutations()).toHaveLength(0);
    });
  });
});

describe("buildHabitGrid without a device-local day", () => {
  it("falls back to the day the completion was stamped", () => {
    const week = ["2026-12-21", "2026-12-22"];
    const [habit] = buildHabitGrid(
      [
        {
          id: "c1",
          userId: "u",
          goalId: "g",
          completedAt: "2026-12-22T09:00:00.000Z",
          value: null,
        } as HabitCompletion,
      ],
      week,
    );
    expect(habit!.days).toEqual([false, true]);
  });
});

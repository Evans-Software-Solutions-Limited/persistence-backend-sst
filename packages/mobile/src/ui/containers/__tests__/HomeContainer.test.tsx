import { setCurrentLanguage } from "@persistence/i18n";
import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { HomePayload } from "@/domain/models/progress";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import type { HealthPort } from "@/domain/ports/health.port";
import { fail, ok } from "@/shared/errors";
import { localDayISO } from "@/shared/utils";
import type { Adapters } from "@/shared/types";
import type { HomePresenterProps } from "@/ui/presenters/HomePresenter";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { addWaterCommand } from "@/application/commands/waterLog.command";
import { useHealthSync } from "@/state/health-sync";
import { useHomeSheets } from "@/state/home-sheets";
import { useUserMode } from "@/state/user-mode";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { HomeContainer } from "../HomeContainer";
import { settle } from "../../../../__tests__/test-utils";

// jest hoists jest.mock factories above imports — captured refs must be
// `mock*`-prefixed to satisfy the hoist guard.
const mockPush = jest.fn();
// Probe presenter: captures the latest props the container passes down + the
// render count. Returns null (we assert on props, not output).
const mockProbe: { last: HomePresenterProps | null } = { last: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    useRouter: () => ({ push: mockPush }),
    useNavigation: () => ({ addListener: () => () => {} }),
    // Run the focus callback once on mount so HomeContainer's focus-refresh
    // path (HealthKit re-read) is exercised under test.
    useFocusEffect: (cb: () => void | (() => void)) =>
      React.useEffect(cb, [cb]),
  };
});
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/HomePresenter", () => ({
  HomePresenter: (props: HomePresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));
const mockLoadoutGate = { allowed: true };
jest.mock("@/ui/hooks/useLoadoutGate", () => ({
  useLoadoutGate: () => mockLoadoutGate,
}));

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

const USER = "user-1";

// HealthPort stub. Defaults to unavailable (most home tests don't exercise
// HealthKit); pass overrides to drive the MOVE-ring overlay. Every read
// method is stubbed so an available adapter completes its mount read cleanly.
function makeHealthStub(over: Partial<HealthPort> = {}): HealthPort {
  return {
    isAvailable: async () => false,
    getPermissionStatus: async () => ({
      steps: "not_determined",
      calories: "not_determined",
      bodyWeight: "not_determined",
      heartRate: "not_determined",
    }),
    getStepsToday: async () => ok(0),
    getStepsLastNDays: async () => ok([]),
    getActiveCaloriesToday: async () => ok(0),
    getBasalCaloriesToday: async () => ok(0),
    getStandTimeTodayMinutes: async () => ok(0),
    getLatestBodyWeight: async () => ok(null),
    getHeartRateLatest: async () => ok(null),
    getLatestBodyFat: async () => ok(null),
    ...over,
  } as unknown as HealthPort;
}

function makeAdapters(healthOverride: Partial<HealthPort> = {}): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
  storage: InMemoryStorageAdapter;
} {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "alex@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
    signOut: jest.fn(async () => ok(undefined)),
  } as unknown as Adapters["auth"];
  return {
    api,
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: makeHealthStub(healthOverride),
      notifications: {
        // useUnreadNotificationCount registers a foreground push listener; it
        // must return an unsubscribe fn or the effect cleanup throws.
        addNotificationReceivedListener: jest.fn(() => () => {}),
        setBadgeCount: jest.fn(async () => {}),
      } as unknown as Adapters["notifications"],
      netInfo: {} as Adapters["netInfo"],
    },
  };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
}

// The in-memory fake answers `assigned` with every workout; these template
// tests need a real "nothing assigned" so the template keeps its own label.
function withNoAssigned(api: InMemoryApiAdapter) {
  const real = api.getWorkouts.bind(api);
  jest
    .spyOn(api, "getWorkouts")
    .mockImplementation(async (params) =>
      params?.type === "assigned"
        ? ok({ workouts: [], total: 0, quota: null })
        : real(params),
    );
}

describe("HomeContainer (V2)", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockPush.mockClear();
    mockLoadoutGate.allowed = true;
    useUserMode.setState({ mode: "athlete" });
  });

  it("renders the presenter and populates the home payload from the API", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.home).not.toBeNull());
    expect(mockProbe.last?.weekDates).toHaveLength(7);
    expect(mockProbe.last?.dateLabel).toMatch(/^[A-Z][a-z]+ \d{1,2} [A-Z]/);
  });

  it("overlays HealthKit steps onto the MOVE ring", async () => {
    // Granted + a live reading → the backend's 0-step MOVE ring is replaced by
    // the device value, and pct is recomputed against the 10000 target.
    const { adapters } = makeAdapters({
      isAvailable: async () => true,
      getPermissionStatus: async () => ({
        steps: "granted",
        calories: "granted",
        bodyWeight: "granted",
        heartRate: "granted",
        sleep: "granted",
      }),
      getStepsToday: async () => ok(8421),
    });
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.home?.rings.move.current).toBe(8421),
    );
    expect(mockProbe.last?.home?.rings.move.pct).toBeCloseTo(0.8421, 4);
  });

  it("overlays HealthKit active calories onto the TRAIN ring", async () => {
    // Train is a DAILY active-energy ring (it used to be weekly lifted volume
    // against a flat 20 t target, which read ~45% for a heavy session and never
    // closed). Same overlay path as MOVE: the backend serves 0 because nothing
    // writes daily_activity_data, so the device reading is the live source.
    const { adapters } = makeAdapters({
      isAvailable: async () => true,
      getPermissionStatus: async () => ({
        steps: "granted",
        calories: "granted",
        bodyWeight: "granted",
        heartRate: "granted",
        sleep: "granted",
      }),
      getActiveCaloriesToday: async () => ok(410),
    });
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.home?.rings.train.current).toBe(410),
    );
    expect(mockProbe.last?.home?.rings.train.pct).toBeCloseTo(0.82, 4);
    expect(mockProbe.last?.home?.rings.train.unit).toBe("kcal");
  });

  it("a ring without a target shows no progress, and one unread stays as sent", async () => {
    const { adapters, api } = makeAdapters({
      isAvailable: async () => true,
      getPermissionStatus: async () => ({
        steps: "granted",
        calories: "denied",
        bodyWeight: "granted",
        heartRate: "granted",
        sleep: "granted",
      }),
      getStepsToday: async () => ok(500),
      getActiveCaloriesToday: async () =>
        fail({ kind: "health", code: "unavailable", message: "no" } as never),
    });
    const train = { current: 77, target: 500, pct: 0.154, unit: "kcal" };
    api.nextRings = {
      ...api.nextRings,
      move: { current: 0, target: 0, pct: 0, unit: "steps" },
      train,
    };
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.home?.rings.move.current).toBe(500),
    );
    expect(mockProbe.last?.home?.rings.move.pct).toBe(0);
    expect(mockProbe.last?.home?.rings.train).toEqual(train);
  });

  it("reads Health again at once after access is granted elsewhere", async () => {
    let steps = 0;
    const { adapters } = makeAdapters({
      isAvailable: async () => true,
      getPermissionStatus: async () => ({
        steps: "granted",
        calories: "granted",
        bodyWeight: "granted",
        heartRate: "granted",
        sleep: "granted",
      }),
      getStepsToday: async () => ok(steps),
    });
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.home).toBeTruthy());
    steps = 1234;
    await act(async () => useHealthSync.getState().markConnected());
    await waitFor(() =>
      expect(mockProbe.last?.home?.rings.move.current).toBe(1234),
    );
  });

  it("leaves both rings on the backend values when health is unavailable", async () => {
    const { adapters } = makeAdapters(); // default: isAvailable false
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.home).toBeTruthy());
    expect(mockProbe.last?.home?.rings.move.current).toBe(0);
    expect(mockProbe.last?.home?.rings.train.current).toBe(0);
  });

  it("refuses to overlay a ring whose cached unit predates the change", async () => {
    // `cached_home` is an unversioned blob and Train changed meaning (weekly
    // `kg`/20000 → daily `kcal`/500). An install opening on a pre-change cache
    // must not have a live kcal figure written into the kg ring — that renders
    // "410 · kg" at 2%. Leave the stale ring intact until /home replaces it.
    const { adapters, api } = makeAdapters({
      isAvailable: async () => true,
      getPermissionStatus: async () => ({
        steps: "granted",
        calories: "granted",
        bodyWeight: "granted",
        heartRate: "granted",
        sleep: "granted",
      }),
      getActiveCaloriesToday: async () => ok(410),
    });
    api.nextRings = {
      ...api.nextRings,
      train: { current: 8400, target: 20000, pct: 0.42, unit: "kg" },
    };
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.home).toBeTruthy());
    expect(mockProbe.last?.home?.rings.train).toEqual({
      current: 8400,
      target: 20000,
      pct: 0.42,
      unit: "kg",
    });
  });

  it("clears the workouts loading state once the fetch resolves (no stuck skeleton)", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    // After the workouts fetch settles (here: an empty list), the carousel must
    // drop out of the loading posture so it shows the empty state rather than
    // spinning the skeleton forever (regression: isStale stays true on a failed
    // fetch, so loading must gate on isRefreshing/error, not stale+empty).
    await waitFor(() => expect(mockProbe.last?.workoutsLoading).toBe(false));
  });

  it("masks cached adapted workouts after Loadout entitlement loss", async () => {
    mockLoadoutGate.allowed = false;
    const { adapters, api } = makeAdapters();
    api.workouts = [
      {
        id: "normal",
        name: "Push day",
        description: null,
        createdBy: "test-user",
        visibility: "private",
        estimatedDurationMinutes: 45,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-08-07T10:00:00Z",
        updatedAt: "2026-08-07T10:00:00Z",
      },
      {
        id: "adapted",
        name: "Push day · Hotel",
        description: null,
        createdBy: "test-user",
        visibility: "private",
        estimatedDurationMinutes: 45,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-08-07T10:00:00Z",
        updatedAt: "2026-08-07T10:00:00Z",
        variationKind: "loadout",
      },
    ];

    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.workouts).toHaveLength(1));
    expect(mockProbe.last?.workouts[0]?.id).toBe("normal");
  });

  it("shows template workouts to a new account with none of its own", async () => {
    const { adapters, api } = makeAdapters();
    api.workouts = [
      {
        id: "tpl-1",
        name: "Full body starter",
        description: "A first session",
        createdBy: null,
        visibility: "public",
        estimatedDurationMinutes: 35,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-08-07T10:00:00Z",
        updatedAt: "2026-08-07T10:00:00Z",
      },
    ] as unknown as typeof api.workouts;
    withNoAssigned(api);

    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.workouts.map((w) => w.id)).toContain("tpl-1"),
    );
    const tpl = mockProbe.last?.workouts.find((w) => w.id === "tpl-1");
    expect(tpl?.chips).toEqual(["Template"]);
  });

  it("keeps templates off Home when the user hid them in Settings", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage(USER, {
      ...PROFILE_PAGE_FIXTURE,
      profile: {
        ...PROFILE_PAGE_FIXTURE.profile,
        id: USER,
        showTemplateWorkouts: false,
      },
    });
    api.workouts = [
      {
        id: "tpl-1",
        name: "Full body starter",
        description: null,
        createdBy: null,
        visibility: "public",
        estimatedDurationMinutes: 35,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-08-07T10:00:00Z",
        updatedAt: "2026-08-07T10:00:00Z",
      },
    ] as unknown as typeof api.workouts;
    withNoAssigned(api);

    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.workoutsLoading).toBe(false));
    expect(
      mockProbe.last?.workouts.find((w) => w.chips.includes("Template")),
    ).toBeUndefined();
  });

  it("escapes the loader and surfaces the error when a cold-start fetch fails", async () => {
    jest.useFakeTimers();
    const { adapters, api } = makeAdapters();
    api.shouldFail = true; // empty cache + failing GET
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    // A cold-start fetch fails transiently (server) and retries with backoff;
    // once the retry budget is exhausted the loader must NOT stick — isLoading
    // drops to false so the error/retry state is reachable (regression:
    // useCachedResource never resets isStale on error, so gating on stale+empty
    // trapped the loader).
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });
    expect(mockProbe.last?.error).not.toBeNull();
    expect(mockProbe.last?.isLoading).toBe(false);
    expect(mockProbe.last?.home).toBeNull();
    jest.useRealTimers();
  });

  it("keeps onRefresh referentially stable across re-renders", async () => {
    // Regression (PR #37): the useCallback deps were the whole hook-result
    // objects, which are fresh literals each render, so the handler was rebuilt
    // every render. Depending on the stable .refresh callbacks fixes it.
    const { adapters } = makeAdapters();
    const { rerender } = render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    const first = mockProbe.last?.onRefresh;
    rerender(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    expect(mockProbe.last?.onRefresh).toBe(first);
    await settle();
  });

  it("routes to the You tab via onOpenTab", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    act(() => mockProbe.last?.onOpenTab("you"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/(tabs)/you");
    await settle();
  });

  it("read-only grid: exposes habits and passes NO toggle handler", async () => {
    // The Home grid reflects logged activity — it is not a toggle surface.
    // The container must build the grid rows (config-driven) but expose no
    // per-cell toggle callback to the presenter.
    const { adapters, api } = makeAdapters();
    api.habitConfigs = [
      {
        category: "water",
        enabled: true,
        goalId: "g-water",
        assignedByCoach: false,
        locked: false,
        targetValue: 2,
        unit: "l",
        period: "daily",
        completionRule: "value_gte",
        daysPerWeek: 5,
        tolerancePct: null,
        pending: null,
      },
    ];
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => {
      const row = mockProbe.last?.habits.find((h) => h.id === "g-water");
      if (!row) throw new Error("g-water row not in grid yet");
    });
    // No toggle affordance is wired through to the presenter (read-only).
    expect(
      (mockProbe.last as unknown as { onToggleHabitDay?: unknown })
        .onToggleHabitDay,
    ).toBeUndefined();
    expect(
      (mockProbe.last as unknown as { onOpenCaloriesFromGrid?: unknown })
        .onOpenCaloriesFromGrid,
    ).toBeUndefined();
  });

  it("reflects a logged habit into the grid without a manual toggle", async () => {
    // A HealthKit steps read ≥ target reflects into the Steps habit completion
    // (useReflectStepsHabit) and the container reloads habits so the tile ticks
    // with no pull-to-refresh. Seed the config in BOTH api (grid row) and
    // storage (the reflect reads the local config), and return the completion
    // from the API so the assertion is deterministic regardless of the
    // reflect-vs-fetch write ordering.
    const today = localDayISO();
    const { adapters, api, storage } = makeAdapters({
      isAvailable: async () => true,
      getStepsToday: async () => ok(9000),
    });
    const stepsConfig = {
      category: "steps" as const,
      enabled: true,
      goalId: "g-steps",
      assignedByCoach: false,
      assignedByName: null,
      locked: false,
      targetValue: 8000,
      unit: "steps",
      period: "daily" as const,
      completionRule: "value_gte" as const,
      daysPerWeek: 7,
      tolerancePct: null,
      pending: null,
    };
    api.habitConfigs = [stepsConfig];
    storage.cacheHabitConfigs(USER, [stepsConfig]);
    api.habitCompletions = [
      {
        id: "c-steps-today",
        userId: USER,
        goalId: "g-steps",
        completedAt: `${today}T12:00:00.000Z`,
        localCompletedDate: today,
        value: 8000,
      },
    ];
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    const dayIndex = await waitFor(() => {
      const i = mockProbe.last?.weekDates.indexOf(today) ?? -1;
      if (i < 0) throw new Error("today not in weekDates yet");
      return i;
    });
    // The Steps tile shows ticked for today with no toggle interaction.
    await waitFor(() =>
      expect(
        mockProbe.last?.habits.find((h) => h.id === "g-steps")?.days[dayIndex],
      ).toBe(true),
    );
  });

  // The water and sleep sheets are root-mounted, so Home doesn't see their
  // close directly: it must still re-point the habit grid at the cache.
  it("re-reads the habit cache when a water/sleep sheet closes", async () => {
    const { adapters, api, storage } = makeAdapters();
    const waterConfig = {
      category: "water" as const,
      enabled: true,
      goalId: "g-water",
      assignedByCoach: false,
      assignedByName: null,
      locked: false,
      targetValue: 8,
      unit: "cups",
      period: "daily" as const,
      completionRule: "value_gte" as const,
      daysPerWeek: 7,
      tolerancePct: null,
      pending: null,
    };
    api.habitConfigs = [waterConfig];
    storage.cacheHabitConfigs(USER, [waterConfig]);
    useHomeSheets.setState({ sheet: null, habitsRev: 0 });

    // `reloadHabits` is `useCachedResource.reload()`, which is CACHE-backed —
    // it re-reads local storage rather than refetching (see useGetHabits.ts's
    // note on reload). So the storage read is the probe that proves the bridge.
    const readSpy = jest.spyOn(storage, "getCachedHabitCompletions");
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(
        mockProbe.last?.habits.find((h) => h.id === "g-water"),
      ).toBeTruthy(),
    );
    await waitFor(() => expect(readSpy).toHaveBeenCalled());
    const readsBeforeClose = readSpy.mock.calls.length;

    // Water logging reflects into the completion cache inside the sheet; Home
    // learns about it ONLY from the store bump on close, because the sheet is
    // no longer its child. Without the bridge this count never moves and the
    // tick would need a pull-to-refresh.
    await act(async () => {
      useHomeSheets.getState().openWater();
      useHomeSheets.getState().close();
    });
    await waitFor(() =>
      expect(readSpy.mock.calls.length).toBeGreaterThan(readsBeforeClose),
    );

    // And closing Weigh-in must NOT re-read — it reflects no habit.
    const readsAfterWater = readSpy.mock.calls.length;
    await act(async () => {
      useHomeSheets.getState().openWeighIn();
      useHomeSheets.getState().close();
    });
    expect(readSpy.mock.calls.length).toBe(readsAfterWater);
    readSpy.mockRestore();
  });

  it("offline after a restart, logging water ticks today as the sheet closes", async () => {
    const { adapters, api, storage } = makeAdapters();
    api.shouldFail = true;
    storage.cacheHabitConfigs(USER, [
      {
        category: "water",
        enabled: true,
        goalId: "g-water",
        assignedByCoach: false,
        assignedByName: null,
        locked: false,
        targetValue: 2,
        unit: "l",
        period: "daily",
        completionRule: "value_gte",
        daysPerWeek: 7,
        tolerancePct: null,
        pending: null,
      },
    ]);
    useHomeSheets.setState({ sheet: null, habitsRev: 0 });
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    const row = () => mockProbe.last?.habits.find((h) => h.id === "g-water");
    await waitFor(() => expect(row()?.category).toBe("water"));
    const today = mockProbe.last!.weekDates.indexOf(localDayISO());
    expect(row()?.days[today]).toBe(false);

    act(() => mockProbe.last?.onLogHabit.water?.());
    expect(useHomeSheets.getState().sheet).toBe("water");
    await act(async () => {
      addWaterCommand(
        { storage, userId: USER, idFactory: () => "w1" },
        localDayISO(),
        8,
      );
      useHomeSheets.getState().close();
    });
    expect(row()?.days[today]).toBe(true);

    act(() => mockProbe.last?.onLogHabit.sleep?.());
    expect(useHomeSheets.getState().sheet).toBe("sleep");
    act(() => useHomeSheets.getState().close());
  });

  it("onSignOut escape hatch invokes auth.signOut (route out of a stuck error state)", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    await act(async () => {
      mockProbe.last?.onSignOut();
    });
    expect(adapters.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("onSignOut guards against a double-tap firing two concurrent teardowns", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    await act(async () => {
      // Two synchronous taps before the first teardown settles.
      mockProbe.last?.onSignOut();
      mockProbe.last?.onSignOut();
    });
    expect(adapters.auth.signOut).toHaveBeenCalledTimes(1);
  });

  // -- PER-247: "From <coach>" and the carousel's order --

  const ellie = {
    relationshipId: "rel-1",
    trainerId: "t1",
    name: "Ellie Hart",
    avatarUrl: null,
    since: null,
    features: {
      nutrition: true,
      checkIns: true,
      photos: true,
      habits: true,
      messages: true,
      resources: true,
    },
    due: { forms: 0 },
    newPlans: 0,
    resources: 0,
  };
  const coaching = { coaches: [ellie], asOf: "2026-11-30T09:00:00Z" };
  /** Tonight, just before midnight: today's, and still to come. */
  const tonight = () => {
    const at = new Date();
    at.setHours(23, 59, 0, 0);
    return at;
  };
  const session = (): MyCoachSession => ({
    id: "m1",
    kind: "video",
    startsAt: tonight().toISOString(),
    endsAt: new Date(tonight().getTime() + 3_600_000).toISOString(),
    durationMin: 60,
    location: null,
    videoUrl: "https://meet",
    workout: null,
    seriesId: null,
    reminderMinutes: null,
    cancelledAt: null,
    revision: 1,
    updatedAt: "2026-11-30T09:00:00Z",
    status: "invited",
    coach: { id: "t1", name: "Ellie Hart", avatarUrl: null },
  });
  const workout = (id: string, name: string) =>
    ({
      id,
      name,
      description: null,
      createdBy: "test-user",
      visibility: "private",
      estimatedDurationMinutes: 45,
      showInOwnerLibrary: true,
      exercises: [],
      createdAt: "2026-08-07T10:00:00Z",
      updatedAt: "2026-08-07T10:00:00Z",
    }) as unknown as InMemoryApiAdapter["workouts"][number];

  it("fetches the coaches itself, so today's session shows with an empty cache", async () => {
    const { adapters, api, storage } = makeAdapters();
    api.myCoaching = coaching;
    api.mySessions = [session()];
    expect(storage.getCachedMyCoaches(USER)).toBeNull();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.coachSections[0]?.items).toHaveLength(1),
    );
    expect(mockProbe.last?.coachSections[0]).toMatchObject({
      relationshipId: "rel-1",
      title: "From Ellie",
      due: "1 due today",
      items: [{ title: "Session today · 23:59", detail: "Video call · 1 h" }],
    });
    expect(storage.getCachedMyCoaches(USER)?.coaches).toHaveLength(1);
    await act(async () => {
      mockProbe.last?.onRefresh();
    });
    expect(mockProbe.last?.coachSections).toHaveLength(1);
  });

  it("records an answer on the phone at once, so the row changes", async () => {
    const { adapters, api } = makeAdapters();
    api.myCoaching = coaching;
    api.mySessions = [session()];
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.coachSections[0]?.items).toHaveLength(1),
    );
    await act(async () => {
      mockProbe.last?.onAnswerSession("m1", "accepted");
    });
    await waitFor(() =>
      expect(mockProbe.last?.coachSections[0]?.items[0]).toMatchObject({
        answer: "accepted",
      }),
    );
  });

  it("the coach section follows a language change while Home is open (PER-246)", async () => {
    const { adapters, api } = makeAdapters();
    api.myCoaching = coaching;
    api.mySessions = [session()];
    // One minute throughout, so only the language can rebuild the section.
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now());
    try {
      render(
        <Wrapper adapters={adapters}>
          <HomeContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(mockProbe.last?.coachSections[0]?.items).toHaveLength(1),
      );
      expect(mockProbe.last?.coachSections[0]?.title).toBe("From Ellie");
      act(() => setCurrentLanguage("de"));
      expect(mockProbe.last?.coachSections[0]).toMatchObject({
        title: "Von Ellie",
        due: "1 heute fällig",
        items: [{ title: "Einheit heute · 23:59" }],
      });
    } finally {
      act(() => setCurrentLanguage("en"));
      clock.mockRestore();
    }
  });

  it("has no coach section without a coach", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.home).not.toBeNull());
    expect(mockProbe.last?.coachSections).toEqual([]);
  });

  it("coach mode never asks for the person's own coaches", async () => {
    const { adapters, api } = makeAdapters();
    api.myCoaching = coaching;
    act(() => useUserMode.setState({ mode: "coach" }));
    const before = api.getMyCoachingCalls;
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.home).not.toBeNull());
    await act(async () => {});
    expect(api.getMyCoachingCalls).toBe(before);
    expect(mockProbe.last?.coachSections).toEqual([]);
  });

  it("puts the coach's Next first and names it in the clear row", async () => {
    const { adapters, api } = makeAdapters();
    api.myCoaching = coaching;
    api.workouts = [
      workout("w-upper", "Upper A"),
      workout("w-lower", "Lower B"),
    ];
    const open = (workoutId: string, name: string, sequenceIndex: number) => ({
      assignmentId: `a-${workoutId}`,
      workoutId,
      name,
      estimatedDurationMinutes: 45,
      dueDate: null,
      assignedByType: "personal_trainer" as const,
      sequenceIndex,
    });
    api.clientRelationships = [
      {
        relationshipId: "rel-1",
        trainerId: "t1",
        trainerName: "Ellie Hart",
        trainerRole: "personal_trainer",
        trainerAvatarUrl: null,
        status: "active",
        relationshipReason: null,
        since: null,
        initiatedBy: "trainer",
        assignment: {
          activeProgramme: { name: "Strength block" },
          upcomingWorkouts: [
            open("w-lower", "Lower B", 2),
            open("w-upper", "Upper A", 3),
          ],
          habits: [],
          nutritionTarget: null,
          activeGoal: null,
        },
      } as unknown as InMemoryApiAdapter["clientRelationships"][number],
    ];
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.coachSections[0]?.next).toBe(
        "Next in your plan: Lower B",
      ),
    );
    // The fake serves every workout as assigned too.
    await waitFor(() =>
      expect(mockProbe.last?.workouts.map((w) => [w.id, w.sub])).toEqual([
        ["w-lower", "Next in Strength block"],
        ["w-upper", "Strength block"],
      ]),
    );
    expect(mockProbe.last?.workouts[0]?.coachAssigned).toBe(true);
  });

  it("ranks a much-used workout outside the first four first, in one call", async () => {
    const { adapters, api } = makeAdapters();
    api.workouts = ["w1", "w2", "w3", "w4", "w5", "often"].map((id) =>
      workout(id, id),
    );
    withNoAssigned(api);
    const sessions = jest.spyOn(api, "getSessions");
    const perWorkout = jest.spyOn(api, "getWorkoutHistory");
    api.sessions = Array.from(
      { length: 12 },
      (_, i) =>
        ({
          id: `s${i}`,
          workoutId: "often",
          status: "completed",
          startedAt: "2026-01-01T00:00:00Z",
          completedAt: "2026-01-01T00:00:00Z",
        }) as InMemoryApiAdapter["sessions"][number],
    );
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.workouts.map((w) => [w.id, w.chips])).toEqual([
        ["often", ["Most used"]],
        ["w1", []],
        ["w2", []],
        ["w3", []],
      ]),
    );
    expect(mockProbe.last?.workouts[0]?.sub).toBe("Used 12 times");
    expect(sessions).toHaveBeenCalledTimes(1);
    expect(perWorkout).not.toHaveBeenCalled();
    await act(async () => mockProbe.last?.onRefresh());
    expect(sessions).toHaveBeenCalledTimes(2);
  });

  it("opens the coach's plan and a form", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    act(() => useTrainSegment.getState().setSegment("Workouts"));
    act(() => mockProbe.last?.onOpenPlan("rel-1"));
    expect(mockPush).toHaveBeenLastCalledWith(
      expect.stringMatching(/^\/\(app\)\/\(tabs\)\/train\?coachId=rel-1&nav=/),
    );
    expect(useTrainSegment.getState().segment).toBe("Training");
    act(() => mockProbe.last?.onFillInForm("f1"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/forms/f1");
    await settle();
  });

  it("without the relationship read, the cached programme names the Next, for its coach only", async () => {
    const { adapters, api } = makeAdapters();
    const jo = { ...ellie, relationshipId: "rel-2", trainerId: "t2" };
    api.myCoaching = {
      ...coaching,
      coaches: [ellie, { ...jo, name: "Jo Bloggs" }],
    };
    jest.spyOn(api, "getClientRelationships").mockResolvedValue(ok([]));
    api.nextActiveProgramme = {
      name: "Strength block",
      assignedById: "t1",
      nextAssignmentId: "a1",
    } as InMemoryApiAdapter["nextActiveProgramme"];
    api.nextTodaysTraining = [
      {
        assignmentId: "a1",
        workoutId: "w-lower",
        name: "Lower B",
        estimatedDurationMinutes: 45,
        dueDate: null,
        assignedByType: "personal_trainer",
        sequenceIndex: 1,
      },
    ];
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(
        mockProbe.last?.coachSections.map((c) => [c.relationshipId, c.next]),
      ).toEqual([
        ["rel-1", "Next in your plan: Lower B"],
        ["rel-2", null],
      ]),
    );
  });

  describe("offline after a restart, the cached Home stands in", () => {
    const named = (trainerId: string, name: string) => ({
      ...ellie,
      relationshipId: `rel-${trainerId}`,
      trainerId,
      name,
    });
    const row = (id: string, by: string, sequenceIndex: number) => ({
      assignmentId: `a-${id}`,
      workoutId: id,
      name: id,
      estimatedDurationMinutes: 45,
      dueDate: null,
      assignedByType: "personal_trainer" as const,
      assignedByName: by,
      sequenceIndex,
    });
    async function offline(
      coaches: ReturnType<typeof named>[],
      home: Pick<HomePayload, "activeProgramme" | "todaysTraining">,
    ) {
      const { adapters, api, storage } = makeAdapters();
      const read = await api.getHome();
      if (!read.ok) throw new Error("no Home");
      storage.cacheHome(USER, { ...read.value, ...home });
      storage.cacheMyCoaches(USER, { ...coaching, coaches });
      api.shouldFail = true;
      render(
        <Wrapper adapters={adapters}>
          <HomeContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(mockProbe.last?.coachSections).toHaveLength(coaches.length),
      );
      await act(async () => {});
      return mockProbe.last!.coachSections.map((c) => c.next);
    }

    it("never puts one coach's workout under another", async () => {
      // Jo's workout comes first in the mixed list.
      expect(
        await offline([named("t1", "Ellie Hart"), named("t2", "Jo Bloggs")], {
          activeProgramme: {
            name: "Strength block",
            assignedById: "t1",
            assignedByName: "Ellie Hart",
            nextAssignmentId: "a-Lower B",
          } as HomePayload["activeProgramme"],
          todaysTraining: [
            row("Jo's circuit", "Jo Bloggs", 0),
            row("Lower B", "Ellie Hart", 1),
          ],
        }),
      ).toEqual(["Next in your plan: Lower B", null]);
    });

    it("takes a name alone for nobody when two coaches share it", async () => {
      const both = [named("t1", "Ellie Hart"), named("t2", "Ellie Hart")];
      const todaysTraining = [row("Lower B", "Ellie Hart", 1)];
      const programme = {
        name: "Strength block",
        assignedByName: "Ellie Hart",
        nextAssignmentId: "a-Lower B",
      } as HomePayload["activeProgramme"];
      expect(
        await offline(both, { activeProgramme: programme, todaysTraining }),
      ).toEqual([null, null]);
    });

    it("tells two coaches with one name apart by the programme's id", async () => {
      expect(
        await offline([named("t1", "Ellie Hart"), named("t2", "Ellie Hart")], {
          activeProgramme: {
            name: "Strength block",
            assignedById: "t2",
            assignedByName: "Ellie Hart",
            nextAssignmentId: "a-Lower B",
          } as HomePayload["activeProgramme"],
          todaysTraining: [
            row("Whose", "Ellie Hart", 0),
            row("Lower B", "Ellie Hart", 1),
          ],
        }),
      ).toEqual([null, "Next in your plan: Lower B"]);
    });
  });

  it("pull to refresh shows a session the coach has just booked", async () => {
    const { adapters, api } = makeAdapters();
    api.myCoaching = coaching;
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.coachSections).toHaveLength(1));
    expect(mockProbe.last?.coachSections[0]?.items).toEqual([]);
    api.mySessions = [session()];
    await act(async () => mockProbe.last?.onRefresh());
    await waitFor(() =>
      expect(mockProbe.last?.coachSections[0]?.items).toHaveLength(1),
    );
  });

  it("opens a workout, the workout list, the Train tab and habit setup", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    act(() => mockProbe.last?.onOpenWorkout("w1"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/workouts/w1");
    act(() => useTrainSegment.getState().setSegment("Exercises"));
    act(() => mockProbe.last?.onOpenWorkoutsList());
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/(tabs)/train");
    expect(useTrainSegment.getState()).toMatchObject({
      segment: "Workouts",
      pendingSegment: "Workouts",
    });
    act(() => mockProbe.last?.onOpenTab("fuel"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/(tabs)/train");
    act(() => mockProbe.last?.onManageHabits());
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/habits-setup");
    await settle();
  });

  it("PER-254: Waiting for you shows for an athlete, not a coach, and pulls fresh", async () => {
    const { adapters } = makeAdapters();
    const waiting = jest.fn(async () => ({ ok: true as const, value: [] }));
    Object.assign(adapters.api, { onePhone: { waiting } });
    render(
      <Wrapper adapters={adapters}>
        <HomeContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.waitingForYou).toBeTruthy());
    await act(async () => {
      mockProbe.last?.onRefresh();
    });
    expect(waiting).toHaveBeenCalledTimes(1);
    act(() => useUserMode.setState({ mode: "coach" }));
    expect(mockProbe.last?.waitingForYou).toBeNull();
  });
});

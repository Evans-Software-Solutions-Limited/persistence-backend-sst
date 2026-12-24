import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { type Language, setCurrentLanguage } from "@persistence/i18n";

import { EXERCISE_TABLES } from "@/adapters/storage";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Exercise } from "@/domain/models/exercise";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { SyncResult } from "@/application/commands/sync.command";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AddExerciseToSupersetPopover } from "@/ui/components/workouts/AddExerciseToSupersetPopover/AddExerciseToSupersetPopover";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useExercise } from "@/ui/hooks/useExercise";
import { useExerciseLibrary } from "@/ui/hooks/useExerciseLibrary";
import {
  useOfflineDataBootstrap,
  warmOfflineData,
} from "@/ui/hooks/useOfflineDataBootstrap";
import { renderWithTheme } from "../../../../__tests__/test-utils";

const EMPTY_SYNC_RESULT: SyncResult = {
  processed: 0,
  succeeded: 0,
  failed: 0,
  blocked: 0,
};
const mockProcessSyncQueue = jest.fn(
  async (..._args: unknown[]): Promise<SyncResult> => EMPTY_SYNC_RESULT,
);
jest.mock("@/application/commands/sync.command", () => ({
  processSyncQueue: (...args: unknown[]) => mockProcessSyncQueue(...args),
}));
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const SESSION: AuthSession = {
  accessToken: "token",
  refreshToken: "refresh",
  userId: "user-1",
  email: "athlete@example.com",
  expiresAt: Date.now() + 60_000,
};

function exercise(): Exercise {
  return {
    id: "exercise-1",
    name: "Back Squat",
    description: null,
    instructions: null,
    category: "strength",
    difficulty: "intermediate",
    primaryMuscleGroups: [],
    secondaryMuscleGroups: [],
    equipment: [],
    videoUrl: null,
    thumbnailUrl: null,
    isCustom: false,
    createdBy: null,
  };
}

function makeAdapters(
  connected = true,
  activeSession: AuthSession | null = SESSION,
) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  void storage.initialize();
  const netInfo = new InMemoryNetInfoAdapter(connected);
  const auth = {
    ...new InMemoryAuthAdapter(),
    onAuthStateChange: (cb: (session: AuthSession | null) => void) => {
      cb(activeSession);
      return () => {};
    },
    getSession: jest.fn(async () => ok(activeSession)),
    getAccessToken: jest.fn(async () => "token"),
  } as unknown as Adapters["auth"];
  const adapters = {
    api,
    auth,
    storage,
    netInfo,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
  } satisfies Adapters;
  return { adapters, api, auth, storage, netInfo };
}

function wrapper(adapters: Adapters) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
  };
}

describe("warmOfflineData", () => {
  beforeEach(() => {
    mockProcessSyncQueue.mockReset();
    mockProcessSyncQueue.mockResolvedValue(EMPTY_SYNC_RESULT);
  });

  it("warms the Fuel, Progress and Exercises offline baseline", async () => {
    const { api, auth, storage } = makeAdapters();
    api.exercises = [exercise()];
    api.nutritionTarget = {
      userId: SESSION.userId,
      dailyKcal: 2200,
      proteinG: 160,
      carbsG: 240,
      fatG: 70,
      waterCups: 8,
      preset: "custom",
      setByUserId: null,
      setByName: null,
      updatedAt: null,
    };
    api.streaks = [
      {
        id: "streak-1",
        userId: SESSION.userId,
        streakType: "workout_streak",
        sourceGoalId: null,
        period: "weekly",
        currentCount: 2,
        longestCount: 4,
        lastPeriodEnd: "2026-08-30",
        freezeTokens: 1,
        status: "active",
      },
    ];

    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date: "2026-08-31",
    });

    expect(mockProcessSyncQueue).toHaveBeenCalledTimes(1);
    expect(
      storage.getCachedFuelToday(SESSION.userId, "2026-08-31"),
    ).not.toBeNull();
    expect(storage.getCachedNutritionTarget(SESSION.userId)).not.toBeNull();
    expect(storage.getCachedStreaks(SESSION.userId)).toHaveLength(1);
    expect(storage.getCachedVolumeStats(SESSION.userId)).not.toBeNull();
    expect(storage.getCachedExercises()).toHaveLength(1);
    expect(storage.getLastSyncedAt("exercises")).not.toBeNull();
    // PER-132: Your meals is warmed for offline use.
    expect(
      storage.getCachedUserMeals(SESSION.userId)?.map((m) => m.name),
    ).toEqual(["Breakfast", "Lunch", "Snack", "Dinner"]);
  });

  it("a dead Your meals edit, or another user's, doesn't block the warm (Inspector Brad #550)", async () => {
    const { api, auth, storage } = makeAdapters();
    const put = (userId: string) =>
      storage.enqueueMutation({
        entityType: "user_meals",
        entityId: userId,
        operation: "update",
        payload: { meals: [] },
        endpoint: "/nutrition/user-meals",
        method: "PUT",
      });
    put(SESSION.userId);
    put("someone-else");
    const mine = storage
      .getPendingMutations()
      .find((e) => e.entityId === SESSION.userId)!;
    storage.markMutationPermanentlyFailed(mine.id, "rejected");
    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date: "2026-08-31",
    });
    expect(storage.getCachedUserMeals(SESSION.userId)).toHaveLength(4);
  });

  it("an edit saved while the warm-up read was in flight wins over it (Inspector Brad #550)", async () => {
    const { api, auth, storage } = makeAdapters();
    const real = api.getUserMeals.bind(api);
    jest.spyOn(api, "getUserMeals").mockImplementation(async () => {
      const answer = await real();
      // The person adds a meal and its PUT is acknowledged meanwhile.
      storage.cacheUserMeals(SESSION.userId, [
        {
          id: "srv-supper",
          name: "Supper",
          logSlot: "snack",
          sortOrder: 0,
          defaultKey: null,
          clientRequestId: "k1",
          archivedAt: null,
          updatedAt: "2026-11-23T00:00:00.000Z",
        },
      ]);
      return answer;
    });
    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date: "2026-08-31",
    });
    expect(
      storage.getCachedUserMeals(SESSION.userId)!.map((m) => m.name),
    ).toEqual(["Supper"]);
  });

  it("keeps a queued Your meals edit instead of the server's older list (PER-132)", async () => {
    const { api, auth, storage } = makeAdapters();
    storage.enqueueMutation({
      entityType: "user_meals",
      entityId: SESSION.userId,
      operation: "update",
      payload: { meals: [] },
      endpoint: "/nutrition/user-meals",
      method: "PUT",
    });
    const spy = jest.spyOn(api, "getUserMeals");
    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date: "2026-08-31",
    });
    expect(spy).not.toHaveBeenCalled();
    expect(storage.getCachedUserMeals(SESSION.userId)).toBeNull();
  });

  it("warms meal plans, then asks only for changes since the last read (PER-133)", async () => {
    const { api, auth, storage } = makeAdapters();
    const run = () =>
      warmOfflineData({
        api,
        auth,
        storage,
        userId: SESSION.userId,
        date: "2026-08-31",
      });
    await run();
    expect(storage.getCachedNutritionPlans(SESSION.userId)?.asOf).toBe(
      "2026-11-23T10:00:00.000Z",
    );
    await run();
    expect(api.nutritionPlansCalls).toEqual([null, "2026-11-23T10:00:00.000Z"]);
  });

  it("a queued plan edit, or one saved mid-read, keeps the local plans (PER-133)", async () => {
    const { api, auth, storage } = makeAdapters();
    const local = {
      mine: [],
      fromCoaches: [],
      asOf: "local",
      conflictPlanIds: [],
    };
    const real = api.getNutritionPlans.bind(api);
    jest.spyOn(api, "getNutritionPlans").mockImplementation(async (since) => {
      const answer = await real(since);
      storage.cacheNutritionPlans(SESSION.userId, local);
      return answer;
    });
    const run = () =>
      warmOfflineData({
        api,
        auth,
        storage,
        userId: SESSION.userId,
        date: "2026-08-31",
      });
    await run();
    expect(storage.getCachedNutritionPlans(SESSION.userId)).toEqual(local);

    storage.enqueueMutation({
      entityType: "nutrition_plan",
      entityId: "local-p",
      operation: "create",
      payload: {},
      endpoint: "/nutrition/meal-plans",
      method: "POST",
    });
    jest.mocked(api.getNutritionPlans).mockClear();
    await run();
    expect(api.getNutritionPlans).not.toHaveBeenCalled();
  });

  it("continues warming other read models when one endpoint fails", async () => {
    const { api, auth, storage } = makeAdapters();
    jest
      .spyOn(api, "getFuelToday")
      .mockResolvedValue(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
    api.exercises = [exercise()];

    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date: "2026-08-31",
    });

    expect(storage.getCachedFuelToday(SESSION.userId, "2026-08-31")).toBeNull();
    expect(storage.getCachedVolumeStats(SESSION.userId)).not.toBeNull();
    expect(storage.getCachedExercises()).toHaveLength(1);
  });

  it("tolerates every baseline endpoint being unavailable", async () => {
    const { api, auth, storage } = makeAdapters();
    api.shouldFail = true;

    await expect(
      warmOfflineData({
        api,
        auth,
        storage,
        userId: SESSION.userId,
        date: "2026-08-31",
      }),
    ).resolves.toBeUndefined();

    expect(storage.getCachedFuelToday(SESSION.userId, "2026-08-31")).toBeNull();
    expect(storage.getCachedVolumeStats(SESSION.userId)).toBeNull();
    expect(storage.getCachedExercises()).toHaveLength(0);
  });

  it("does not replace optimistic Fuel while a Fuel mutation remains queued", async () => {
    const { api, auth, storage } = makeAdapters();
    const date = "2026-08-31";
    const initial = await api.getFuelToday(date);
    if (!initial.ok) throw new Error("test fixture returned no Fuel data");
    storage.cacheFuelToday(SESSION.userId, date, initial.value);
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: "local-entry",
      operation: "create",
      payload: {},
      endpoint: "/nutrition/entries",
      method: "POST",
    });
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date,
    });

    expect(fuelSpy).not.toHaveBeenCalled();
    expect(storage.getCachedFuelToday(SESSION.userId, date)).toEqual(
      initial.value,
    );
  });

  it.each(["in_flight", "permanently_failed"] as const)(
    "preserves optimistic Fuel for a %s Fuel mutation",
    async (status) => {
      const { api, auth, storage } = makeAdapters();
      storage.enqueueMutation({
        entityType: "nutrition_entry",
        entityId: "local-entry",
        operation: "create",
        payload: {},
        endpoint: "/nutrition/entries",
        method: "POST",
      });
      const [entry] = storage.getPendingMutations();
      if (status === "in_flight") {
        storage.markMutationInFlight(entry.id);
      } else {
        storage.markMutationPermanentlyFailed(entry.id, "invalid payload");
      }
      const fuelSpy = jest.spyOn(api, "getFuelToday");

      await warmOfflineData({
        api,
        auth,
        storage,
        userId: SESSION.userId,
        date: "2026-08-31",
      });

      expect(fuelSpy).not.toHaveBeenCalled();
    },
  );

  it("does not refresh Fuel when the queue drain itself fails", async () => {
    const { api, auth, storage } = makeAdapters();
    mockProcessSyncQueue.mockRejectedValueOnce(new Error("sync unavailable"));
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    await warmOfflineData({
      api,
      auth,
      storage,
      userId: SESSION.userId,
      date: "2026-08-31",
    });

    expect(fuelSpy).not.toHaveBeenCalled();
    expect(storage.getCachedVolumeStats(SESSION.userId)).not.toBeNull();
  });
});

describe("useOfflineDataBootstrap", () => {
  beforeEach(() => {
    mockProcessSyncQueue.mockReset();
    mockProcessSyncQueue.mockResolvedValue(EMPTY_SYNC_RESULT);
  });

  it("waits while offline, then warms on reconnect", async () => {
    const { adapters, api, netInfo } = makeAdapters(false);
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(adapters),
    });

    await act(async () => Promise.resolve());
    expect(fuelSpy).not.toHaveBeenCalled();

    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(fuelSpy).toHaveBeenCalledTimes(1));
  });

  it("does not make authenticated requests without a session", async () => {
    const { adapters, api } = makeAdapters(true, null);
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(adapters),
    });

    await act(async () => Promise.resolve());
    expect(fuelSpy).not.toHaveBeenCalled();
  });

  it("deduplicates a reconnect while the same user's warm is in flight", async () => {
    const { adapters, api, netInfo } = makeAdapters(true);
    let release!: () => void;
    mockProcessSyncQueue.mockImplementationOnce(
      () =>
        new Promise<SyncResult>(
          (resolve) => (release = () => resolve(EMPTY_SYNC_RESULT)),
        ),
    );
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(adapters),
    });
    await waitFor(() => expect(mockProcessSyncQueue).toHaveBeenCalledTimes(1));

    act(() => {
      netInfo.setConnected(false);
      netInfo.setConnected(true);
    });
    release();

    await waitFor(() => expect(fuelSpy).toHaveBeenCalledTimes(1));
    expect(mockProcessSyncQueue).toHaveBeenCalledTimes(1);
  });

  it("ignores a stale probe after the connectivity subscription has fired", async () => {
    const { adapters, api, netInfo } = makeAdapters(true);
    let resolveProbe!: (connected: boolean) => void;
    jest
      .spyOn(netInfo, "isConnected")
      .mockImplementationOnce(
        () => new Promise<boolean>((resolve) => (resolveProbe = resolve)),
      );
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(adapters),
    });
    act(() => netInfo.setConnected(false));
    await act(async () => resolveProbe(true));
    expect(fuelSpy).not.toHaveBeenCalled();

    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(fuelSpy).toHaveBeenCalledTimes(1));
  });

  it("recovers from a rejected initial connectivity probe", async () => {
    const { adapters, api, netInfo } = makeAdapters(true);
    jest
      .spyOn(netInfo, "isConnected")
      .mockRejectedValueOnce(new Error("probe unavailable"));
    const fuelSpy = jest.spyOn(api, "getFuelToday");

    renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(adapters),
    });
    await act(async () => Promise.resolve());
    act(() => netInfo.setConnected(false));
    act(() => netInfo.setConnected(true));

    await waitFor(() => expect(fuelSpy).toHaveBeenCalledTimes(1));
  });
});

describe("changing the language (PER-246)", () => {
  beforeEach(() => {
    mockProcessSyncQueue.mockReset();
    mockProcessSyncQueue.mockResolvedValue(EMPTY_SYNC_RESULT);
  });
  afterEach(() => act(() => setCurrentLanguage("en")));

  /** A server with one exercise, named after the language asked for. */
  function open(connected = true, session: AuthSession | null = SESSION) {
    const made = makeAdapters(connected, session);
    const asked: (Language | undefined)[] = [];
    jest
      .spyOn(made.api, "getExercises")
      .mockImplementation(async (_filters, _offset, _limit, language) => {
        asked.push(language);
        return ok({
          data: [{ ...exercise(), name: `Squat ${language}` }],
          cursor: null,
          hasMore: false,
        });
      });
    const hook = renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(made.adapters),
    });
    const name = () => made.storage.getCachedExercise("exercise-1")?.name;
    return { ...made, asked, name, hook };
  }
  /** Long enough for any second refresh to show. */
  const settle = () =>
    act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

  it("fetches the exercises again once, and not for the same language", async () => {
    const { adapters, asked, name } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    // A detail screen left open behind the language page.
    const { result: detail } = renderHook(() => useExercise("exercise-1"), {
      wrapper: wrapper(adapters),
    });
    act(() => setCurrentLanguage("de"));
    expect(detail.current.exercise?.name).toBe("Squat en");
    await waitFor(() => expect(detail.current.exercise?.name).toBe("Squat de"));
    await settle();
    expect(asked).toEqual(["en", "de"]);
  });

  it("asks for Home, the workouts and the records again in one request", async () => {
    const { api, name } = open();
    const spy = jest.spyOn(api, "getBootstrap");
    await waitFor(() => expect(name()).toBe("Squat en"));
    await settle();
    expect(spy).not.toHaveBeenCalled();
    act(() => setCurrentLanguage("de"));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0]![0].include).toEqual([
      "home",
      "workouts",
      "recentPRs",
    ]);
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("asks again on reconnect when part of the reply was missing", async () => {
    const { api, name, netInfo } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    await settle();
    const real = api.getBootstrap.bind(api);
    const spy = jest
      .spyOn(api, "getBootstrap")
      .mockImplementationOnce(async (params) => {
        const reply = await real(params);
        if (reply.ok)
          reply.value.sections.workouts = { ok: false, error: "timeout" };
        return reply;
      });
    act(() => setCurrentLanguage("de"));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    await settle();
    act(() => netInfo.setConnected(false));
    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
  });

  it("tells open screens when the app started in German with English names", async () => {
    act(() => setCurrentLanguage("de"));
    const { revision } = useExerciseLibrary.getState();
    const { name } = open();
    await waitFor(() => expect(name()).toBe("Squat de"));
    await waitFor(() =>
      expect(useExerciseLibrary.getState().revision).toBe(revision + 1),
    );
  });

  it("waits for a connection to ask for them, and asks again after a failure", async () => {
    const { api, name, netInfo } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    await settle();
    const spy = jest
      .spyOn(api, "getBootstrap")
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "server", message: "down" }),
      );
    act(() => netInfo.setConnected(false));
    act(() => setCurrentLanguage("de"));
    await settle();
    expect(spy).not.toHaveBeenCalled();
    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    await settle();
    act(() => netInfo.setConnected(false));
    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    await settle();
    act(() => netInfo.setConnected(false));
    act(() => netInfo.setConnected(true));
    await settle();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("ends in the last language chosen", async () => {
    const { asked, name } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    act(() => setCurrentLanguage("de"));
    act(() => setCurrentLanguage("en"));
    await settle();
    expect(name()).toBe("Squat en");
    expect(asked.length).toBeLessThanOrEqual(3);
  });

  it("keeps the old names offline, then catches up on reconnect", async () => {
    const { asked, name, netInfo } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    await settle();
    act(() => netInfo.setConnected(false));
    act(() => setCurrentLanguage("de"));
    await settle();
    expect(name()).toBe("Squat en");
    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(name()).toBe("Squat de"));
    await settle();
    expect(asked).toEqual(["en", "de"]);
  });

  it("an open exercise changes when the launch refresh does the switch", async () => {
    const made = makeAdapters(true);
    made.storage.cacheExercises([{ ...exercise(), name: "Squat en" }]);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const asked: (Language | undefined)[] = [];
    jest
      .spyOn(made.api, "getExercises")
      .mockImplementation(async (_filters, _offset, _limit, language) => {
        asked.push(language);
        if (language === "en") await held;
        return ok({
          data: [{ ...exercise(), name: `Squat ${language}` }],
          cursor: null,
          hasMore: false,
        });
      });
    renderHook(() => useOfflineDataBootstrap(), {
      wrapper: wrapper(made.adapters),
    });
    const { result: detail } = renderHook(() => useExercise("exercise-1"), {
      wrapper: wrapper(made.adapters),
    });
    await waitFor(() => expect(asked).toEqual(["en"]));
    act(() => setCurrentLanguage("de"));
    release();
    await waitFor(() => expect(detail.current.exercise?.name).toBe("Squat de"));
    expect(asked).toEqual(["en", "de"]);
  });

  it("an open exercise changes on reconnect after a switch made offline", async () => {
    const { adapters, name, netInfo } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    const { result: detail } = renderHook(() => useExercise("exercise-1"), {
      wrapper: wrapper(adapters),
    });
    await settle();
    act(() => netInfo.setConnected(false));
    act(() => setCurrentLanguage("de"));
    await settle();
    expect(detail.current.exercise?.name).toBe("Squat en");
    act(() => netInfo.setConnected(true));
    await waitFor(() => expect(detail.current.exercise?.name).toBe("Squat de"));
  });

  it("an open exercise changes when a picker's refresh does the switch", async () => {
    const { adapters, api, asked, name, storage } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    const { result: detail } = renderHook(() => useExercise("exercise-1"), {
      wrapper: wrapper(adapters),
    });
    await settle();
    // The switch's own refresh fails, so the old names stay for now.
    jest
      .spyOn(api, "getExercises")
      .mockImplementationOnce(async () =>
        fail({ kind: "api", code: "server", message: "down" }),
      );
    act(() => setCurrentLanguage("de"));
    await settle();
    expect(detail.current.exercise?.name).toBe("Squat en");

    renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <AddExerciseToSupersetPopover
          visible
          onClose={jest.fn()}
          onAddExercise={jest.fn()}
        />
      </AdapterProvider>,
    );
    await waitFor(() => expect(name()).toBe("Squat de"));
    // The database's own change signal, which this storage doesn't send.
    act(() => storage.emitChange(...EXERCISE_TABLES));
    expect(detail.current.exercise?.name).toBe("Squat de");
    expect(asked).toEqual(["en", "de"]);

    // Later refreshes in the same language don't redraw it.
    const { revision } = useExerciseLibrary.getState();
    act(() => storage.emitChange(...EXERCISE_TABLES));
    expect(useExerciseLibrary.getState().revision).toBe(revision);
  });

  it("an ordinary start doesn't mark the exercises as changed", async () => {
    const { revision } = useExerciseLibrary.getState();
    const { name, storage } = open();
    await waitFor(() => expect(name()).toBe("Squat en"));
    act(() => storage.emitChange(...EXERCISE_TABLES));
    await settle();
    expect(useExerciseLibrary.getState().revision).toBe(revision);
  });

  it("asks for nothing when signed out, or after leaving", async () => {
    const signedOut = open(true, null);
    act(() => setCurrentLanguage("de"));
    await settle();
    expect(signedOut.asked).toEqual([]);

    const left = open();
    await waitFor(() => expect(left.name()).toBe("Squat de"));
    await settle();
    act(() => setCurrentLanguage("en"));
    left.hook.unmount();
    await settle();
    expect(left.asked).toEqual(["de"]);
  });
});

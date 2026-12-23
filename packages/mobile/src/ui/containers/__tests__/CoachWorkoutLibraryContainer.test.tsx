import { fireEvent, waitFor } from "@testing-library/react-native";
import { settle } from "../../../../__tests__/settle";
import React from "react";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Workout } from "@/domain/models/workout";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useUserMode } from "@/state/user-mode";

// QA-12 regression: assert `load()` drains the sync queue BEFORE the GET, so
// a just-created workout's still-queued optimistic POST doesn't get
// overtaken by a GET that returns the pre-create list. Mocking the module
// (mirrors SyncFailedContainer.test.tsx) lets us both spy on the call and
// record it into a shared order array against `api.getWorkouts`.
const mockProcessSyncQueue = jest.fn(async (..._args: unknown[]) => ({
  succeeded: 0,
  failed: 0,
  blocked: 0,
}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: (...args: unknown[]) => mockProcessSyncQueue(...args),
}));
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

// eslint-disable-next-line import/first
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
// eslint-disable-next-line import/first
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
// eslint-disable-next-line import/first
import { AdapterProvider } from "@/ui/hooks/useAdapters";
// eslint-disable-next-line import/first
import { CoachWorkoutLibraryContainer } from "@/ui/containers/CoachWorkoutLibraryContainer";
// eslint-disable-next-line import/first
import { renderWithTheme } from "../../../../__tests__/test-utils";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
  },
  // Re-invoke the focus callback whenever it changes (mirrors expo-router,
  // which re-runs on callback identity change) — so the load gated on an
  // async-resolved userId fires once the session lands. A jest.mock factory is
  // hoisted above imports, so `require` is the only way to reach React here.
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(() => {
      cb();
    }, [cb]);
  },
}));

const buildWorkout = (overrides: Partial<Workout> = {}): Workout => ({
  id: overrides.id ?? "w-1",
  name: overrides.name ?? "Push Day",
  description: null,
  createdBy: "user-1",
  visibility: "private",
  estimatedDurationMinutes: 45,
  showInOwnerLibrary: overrides.showInOwnerLibrary ?? true,
  exercises: overrides.exercises ?? [],
  createdAt: "2026-04-28T00:00:00Z",
  updatedAt: "2026-04-28T00:00:00Z",
  ...overrides,
});

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter = new InMemoryStorageAdapter(),
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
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

function withAdapters(adapters: Adapters, ui: React.ReactElement) {
  return <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>;
}

describe("CoachWorkoutLibraryContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
  });

  it("redirects a non-coach to the tabs index", async () => {
    useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
    const api = new InMemoryApiAdapter();
    renderWithTheme(
      withAdapters(makeAdapters(api), <CoachWorkoutLibraryContainer />),
    );
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)"),
    );
    await settle();
  });

  it("lists the coach's authored workouts UNFILTERED (owner-visible or not)", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkouts").mockResolvedValue(
      ok({
        workouts: [
          buildWorkout({
            id: "w-1",
            name: "Personal",
            showInOwnerLibrary: true,
          }),
          buildWorkout({
            id: "w-2",
            name: "Client Only",
            showInOwnerLibrary: false,
          }),
        ],
        total: 2,
        quota: null,
      }),
    );
    const { findByText, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api), <CoachWorkoutLibraryContainer />),
    );
    expect(await findByText("Personal")).toBeTruthy();
    expect(getByText("Client Only")).toBeTruthy();
    // Fetches mine WITHOUT ownerLibraryOnly (coach sees everything they made).
    expect(api.getWorkouts).toHaveBeenCalledWith({ type: "mine" });
  });

  it("embedded: passes embedded through to the presenter, hiding its header/back", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(ok({ workouts: [], total: 0, quota: null }));
    const { findByTestId, queryByTestId, queryByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api),
        <CoachWorkoutLibraryContainer embedded />,
      ),
    );
    expect(await findByTestId("coach-library-empty")).toBeTruthy();
    expect(queryByTestId("coach-library-back")).toBeNull();
    expect(queryByText("Workout library")).toBeNull();
  });

  it("Create workout CTA pushes the creator in coach context", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(ok({ workouts: [], total: 0, quota: null }));
    const { findByTestId, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api), <CoachWorkoutLibraryContainer />),
    );
    fireEvent.press(await findByTestId("coach-library-create"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/workouts/create?ctx=coach");
    // Empty state renders when there are no workouts.
    expect(getByTestId("coach-library-empty")).toBeTruthy();
  });

  // This CTA pushed the creator with no cap check, so a coach on the free
  // allowance (a lapsed sub reverts to it) wrote a workout the POST would
  // refuse — and the optimistic row then sat in the library counting against
  // them. The cap lives on the cached `mine` quota, which carries the server's
  // own used/limit pair.
  it("Create workout routes to the paywall instead of the creator when at the cap", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(ok({ workouts: [], total: 0, quota: null }));
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    storage.cacheWorkoutsList("user-1", "mine", [], { used: 3, limit: 3 });

    const { findByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );
    fireEvent.press(await findByTestId("coach-library-create"));

    expect(mockPush).toHaveBeenCalledWith("/(auth)/subscription-selection");
    expect(mockPush).not.toHaveBeenCalledWith(
      "/(app)/workouts/create?ctx=coach",
    );
  });

  it("Create workout is unaffected on an unlimited tier", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(ok({ workouts: [], total: 0, quota: null }));
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    // `limit: null` is an explicitly unlimited tier — premium, premium_plus,
    // or any rung of the coach ladder.
    storage.cacheWorkoutsList("user-1", "mine", [], { used: 40, limit: null });

    const { findByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );
    fireEvent.press(await findByTestId("coach-library-create"));

    expect(mockPush).toHaveBeenCalledWith("/(app)/workouts/create?ctx=coach");
  });

  it("tapping a row edits it in coach context", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(
        ok({ workouts: [buildWorkout({ id: "w-9" })], total: 1, quota: null }),
      );
    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api), <CoachWorkoutLibraryContainer />),
    );
    fireEvent.press(await findByTestId("coach-library-row-w-9"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/workouts/w-9/edit?ctx=coach");
  });

  it("renders the cached library synchronously then refreshes + writes through", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // Pre-seed the dedicated coach-library cache.
    storage.cacheCoachWorkoutLibrary("user-1", [
      buildWorkout({ id: "w-cached", name: "Cached Workout" }),
    ]);
    jest.spyOn(api, "getWorkouts").mockResolvedValue(
      ok({
        workouts: [buildWorkout({ id: "w-fresh", name: "Fresh Workout" })],
        total: 1,
        quota: null,
      }),
    );
    const { getByText, findByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );
    // Cache-first: the cached row is on screen immediately.
    expect(getByText("Cached Workout")).toBeTruthy();
    // Then the focus refresh swaps in the server list + writes it through.
    expect(await findByText("Fresh Workout")).toBeTruthy();
    expect(
      storage.getCachedCoachWorkoutLibrary("user-1")?.map((w) => w.id),
    ).toEqual(["w-fresh"]);
  });

  it("QA-12: drains the sync queue BEFORE the GET, so a just-created workout's queued POST lands first", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const order: string[] = [];
    mockProcessSyncQueue.mockImplementation(async () => {
      order.push("queue");
      return { succeeded: 1, failed: 0, blocked: 0 };
    });
    jest.spyOn(api, "getWorkouts").mockImplementation(async () => {
      order.push("get");
      return ok({ workouts: [], total: 0, quota: null });
    });
    renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );
    await waitFor(() => expect(api.getWorkouts).toHaveBeenCalled());
    expect(mockProcessSyncQueue).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["queue", "get"]);
  });

  it("keeps the cached library when the refresh fails (offline)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheCoachWorkoutLibrary("user-1", [
      buildWorkout({ id: "w-cached", name: "Cached Workout" }),
    ]);
    jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
    const { getByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );
    // Cached list stays on screen despite the failed refresh.
    expect(getByText("Cached Workout")).toBeTruthy();
    await waitFor(() => expect(api.getWorkouts).toHaveBeenCalled());
    expect(getByText("Cached Workout")).toBeTruthy();
  });

  it("does NOT destroy an optimistic local- workout on a successful refresh", async () => {
    // `cacheCoachWorkoutLibrary` REPLACES the whole slice, and this slice is the
    // only place a coach-authored (showInOwnerLibrary: false) workout lands when
    // created offline. The drain above can't save it either: the enqueue already
    // kicked useSyncWorker's flush, so markMutationInFlight returns false and this
    // pass skips the create by design. Writing the server list straight through
    // deleted the optimistic row — which came back on a later focus if the create
    // eventually landed, but was gone from the UI *permanently* if it ended
    // permanently_failed, blocked or exhausted, while the payload sat unexplained
    // in /sync-failed. Same defect, and same fix, as refreshWorkouts.
    const storage = new InMemoryStorageAdapter();
    storage.cacheCoachWorkoutLibrary("user-1", [
      buildWorkout({ id: "local-w-99", name: "Just Created" }),
    ]);
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "local-w-99",
      operation: "create",
      payload: { name: "Just Created" },
      endpoint: "/workouts",
      method: "POST",
    });
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkouts").mockResolvedValue(
      // Server has not seen the create yet.
      ok({
        workouts: [buildWorkout({ id: "w-1", name: "Server Workout" })],
        total: 1,
        quota: null,
      }),
    );

    const { findByText, getByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );

    expect(await findByText("Server Workout")).toBeTruthy();
    // Still on screen, and still in the cache the next mount reads from.
    expect(getByText("Just Created")).toBeTruthy();
    expect(
      storage.getCachedCoachWorkoutLibrary("user-1")?.map((w) => w.id),
    ).toEqual(["local-w-99", "w-1"]);
  });

  it("DOES drop a local- row whose create has already completed", async () => {
    // The queue is the authority, not the id's shape. A completed create means the
    // server has the row (its id may just not have been swapped yet), so preserving
    // it would make a workout the coach deleted server-side reappear forever.
    const storage = new InMemoryStorageAdapter();
    storage.cacheCoachWorkoutLibrary("user-1", [
      buildWorkout({ id: "local-w-98", name: "Already Synced" }),
    ]);
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkouts").mockResolvedValue(
      ok({
        workouts: [buildWorkout({ id: "w-1", name: "Server Workout" })],
        total: 1,
        quota: null,
      }),
    );

    const { findByText, queryByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <CoachWorkoutLibraryContainer />,
      ),
    );

    expect(await findByText("Server Workout")).toBeTruthy();
    await waitFor(() => expect(queryByText("Already Synced")).toBeNull());
  });

  it("shows the error state (default copy) and retries on tap", async () => {
    const api = new InMemoryApiAdapter();
    const spy = jest
      .spyOn(api, "getWorkouts")
      .mockResolvedValue(fail({ kind: "api", code: "server", message: "" }));
    const { findByTestId, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api), <CoachWorkoutLibraryContainer />),
    );
    const retry = await findByTestId("coach-library-retry");
    // Empty message → default copy.
    expect(getByText("Something went wrong")).toBeTruthy();
    // Retry drives a fresh (refresh) load.
    fireEvent.press(retry);
    await waitFor(() =>
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2),
    );
  });
});

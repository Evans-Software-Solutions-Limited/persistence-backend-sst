import { act, fireEvent, within } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { Alert, RefreshControl } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Workout } from "@/domain/models/workout";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { WorkoutsListContainer } from "@/ui/containers/WorkoutsListContainer";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { settle } from "../../../../__tests__/settle";

const buildWorkout = (overrides: Partial<Workout> = {}): Workout => ({
  id: overrides.id ?? "w-1",
  name: overrides.name ?? "Push Day",
  description: null,
  createdBy: overrides.createdBy ?? "test-user",
  visibility: overrides.visibility ?? "private",
  estimatedDurationMinutes: 45,
  showInOwnerLibrary: overrides.showInOwnerLibrary ?? true,
  exercises: overrides.exercises ?? [],
  createdAt: "2026-04-28T00:00:00Z",
  updatedAt: "2026-04-28T00:00:00Z",
  ...overrides,
});

const DEFAULT_SESSION: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "test-user",
  email: "u@example.com",
  expiresAt: Date.now() + 60_000,
};

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
  session: AuthSession | null = DEFAULT_SESSION,
): Adapters {
  const auth = {
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signInWithOAuth: jest.fn(),
    signOut: jest.fn(),
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    resetPassword: jest.fn(),
    refreshSession: jest.fn(),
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
  // `useWorkoutTotalCapGate` (wired into `onStart`) reads `useMySubscription`,
  // a React Query hook — needs a QueryClientProvider ancestor or it throws
  // "No QueryClient set" instead of rendering. `retry: false` keeps a
  // deliberately-failing `getMySubscription` (the InMemoryApiAdapter default —
  // no `mySubscription` set) from retrying and slowing tests down.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>
    </QueryClientProvider>
  );
}

// The real gate, unless a test puts the athlete over the free limit.
const mockGate: { value: { isOverLimit: boolean; onLocked(): void } | null } = {
  value: null,
};
jest.mock("@/ui/hooks/useWorkoutTotalCapGate", () => {
  const actual = jest.requireActual("@/ui/hooks/useWorkoutTotalCapGate");
  return {
    ...actual,
    useWorkoutTotalCapGate: () => {
      const real = actual.useWorkoutTotalCapGate();
      return mockGate.value ?? real;
    },
  };
});

const mockRouterPush = jest.fn();
const mockUseLocalSearchParams = jest.fn(() => ({}));
let mockLatestFocusEffect: React.EffectCallback | null = null;
jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    __esModule: true,
    router: {
      push: (...args: unknown[]) => mockRouterPush(...args),
    },
    useLocalSearchParams: () => mockUseLocalSearchParams(),
    useNavigation: () => ({ addListener: () => () => {} }),
    useFocusEffect: (cb: React.EffectCallback) => {
      mockLatestFocusEffect = cb;
      React.useEffect(() => cb(), [cb]);
    },
  };
});

/** Seed all three list slices; `mine` carries the optional quota. */
function seedSlices(
  storage: InMemoryStorageAdapter,
  opts: {
    mine?: Workout[];
    assigned?: Workout[];
    defaults?: Workout[];
    quota?: { used: number; limit: number } | null;
  } = {},
) {
  storage.cacheWorkoutsList(
    "test-user",
    "mine",
    opts.mine ?? [],
    opts.quota ?? null,
  );
  storage.cacheWorkoutsList("test-user", "assigned", opts.assigned ?? [], null);
  storage.cacheWorkoutsList("test-user", "default", opts.defaults ?? [], null);
}

describe("WorkoutsListContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useTrainSegment.setState({ segment: "Workouts", pendingCreate: false });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders the cached payload on mount", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-cached", name: "Cached Push" })],
      quota: { used: 1, limit: 50 },
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    expect(await findByText("Cached Push")).toBeTruthy();
    await settle();
  });

  it("pushes the workout-detail route when a row is pressed", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-1", name: "Push Day" })],
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    fireEvent.press(await findByTestId("workout-row-w-1"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/workouts/w-1");
    await settle();
  });

  it("starts a session from the Play button via the session route", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-1", name: "Push Day" })],
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByLabelText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    fireEvent.press(await findByLabelText("Start Push Day"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/session?workoutId=w-1");
    await settle();
  });

  it("long-press → Edit routes to the editor modal", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-1", name: "Push Day" })],
    });

    // Auto-press the "Edit" entry of the long-press context menu.
    jest
      .spyOn(Alert, "alert")
      .mockImplementation((_title, _message, buttons) => {
        buttons?.find((b) => b.text === "Edit")?.onPress?.();
      });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    const row = await findByTestId("workout-row-w-1");
    fireEvent(row, "longPress");
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/workouts/w-1/edit");
    await settle();
  });

  it("long-press → Delete enqueues a DELETE sync intent and prunes the cache", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-delete", name: "Delete Me" })],
    });

    // Cascade: press the destructive button on every Alert — the menu's
    // "Delete" opens the confirm Alert, whose "Delete" runs the command.
    jest
      .spyOn(Alert, "alert")
      .mockImplementation((_title, _message, buttons) => {
        buttons?.find((b) => b.style === "destructive")?.onPress?.();
      });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    const row = await findByTestId("workout-row-w-delete");
    await act(async () => {
      fireEvent(row, "longPress");
    });

    const pending = storage.getPendingMutations();
    expect(pending).toHaveLength(1);
    expect(pending[0].operation).toBe("delete");
    expect(pending[0].entityId).toBe("w-delete");
    expect(
      storage.getCachedWorkoutsList("test-user", "mine")?.workouts,
    ).toEqual([]);
    expect(storage.getCachedWorkoutDetail("test-user", "w-delete")).toBeNull();
    await settle();
  });

  it("Create Workout routes to the creator modal", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, { quota: { used: 0, limit: 3 } });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    fireEvent.press(await findByTestId("create-workout-cta"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/workouts/create");
    await settle();
  });

  it("Create Workout at the cap is disabled and does not route to the creator", async () => {
    // Regression: an at-limit (incl. expired-premium reverted) user could tap
    // Create and land in the creator; the backend then rejected the sync with a
    // 402. The CTA is now disabled at the cap (the WorkoutLimitIndicator's
    // Upgrade CTA carries the path); the container's onCreate→paywall gate
    // remains as a belt-and-braces fallback.
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-1", name: "Push Day" })],
      quota: { used: 3, limit: 3 },
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    const cta = await findByTestId("create-workout-cta");
    expect(cta.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(cta);
    expect(mockRouterPush).not.toHaveBeenCalledWith("/(app)/workouts/create");
    await settle();
  }, 30_000);

  it("at-limit users see the indicator and Upgrade routes to subscription selection", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-1", name: "Push Day" })],
      quota: { used: 3, limit: 3 },
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    expect(await findByText("Push Day")).toBeTruthy();
    fireEvent.press(await findByText("Upgrade Now"));
    expect(mockRouterPush).toHaveBeenCalledWith(
      "/(auth)/subscription-selection",
    );
  }, 30_000);

  it("renders public defaults as templates and opens them on press", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      defaults: [buildWorkout({ id: "tpl-1", name: "PPL Push" })],
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByTestId, getByLabelText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    fireEvent.press(await findByTestId("workout-row-tpl-1"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/workouts/tpl-1");
    fireEvent.press(getByLabelText("Start PPL Push"));
    expect(mockRouterPush).toHaveBeenCalledWith(
      "/(app)/session?workoutId=tpl-1",
    );
    await settle();
    await settle();
  });

  it("hides public defaults after returning with the profile preference disabled", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheProfilePage("test-user", {
      ...PROFILE_PAGE_FIXTURE,
      profile: {
        ...PROFILE_PAGE_FIXTURE.profile,
        id: "test-user",
        showTemplateWorkouts: true,
      },
    });
    seedSlices(storage, {
      mine: [buildWorkout({ id: "mine-1", name: "My Workout" })],
      defaults: [buildWorkout({ id: "tpl-hidden", name: "Hidden Template" })],
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByText, queryByText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    expect(await findByText("My Workout")).toBeTruthy();
    expect(await findByText("Hidden Template")).toBeTruthy();

    updateProfileCommand(
      { storage, userId: "test-user" },
      { showTemplateWorkouts: false },
    );
    // Simulate an older in-flight profile refresh landing after the optimistic
    // toggle. The queued preference must still win over this stale cache.
    storage.cacheProfilePage("test-user", {
      ...PROFILE_PAGE_FIXTURE,
      profile: {
        ...PROFILE_PAGE_FIXTURE.profile,
        id: "test-user",
        showTemplateWorkouts: true,
      },
    });
    act(() => {
      mockLatestFocusEffect?.();
    });

    expect(queryByText("Hidden Template")).toBeNull();
    expect(queryByText(/Templates/)).toBeNull();
  });

  it("does not hide templates from a terminally failed preference", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheProfilePage("test-user", {
      ...PROFILE_PAGE_FIXTURE,
      profile: {
        ...PROFILE_PAGE_FIXTURE.profile,
        id: "test-user",
        showTemplateWorkouts: true,
      },
    });
    updateProfileCommand(
      { storage, userId: "test-user" },
      { showTemplateWorkouts: false },
    );
    const [failed] = storage.getPendingMutations();
    storage.patchQueueEntryForTest(failed.id, {
      status: "permanently_failed",
    });
    // A successful profile refresh has restored authoritative server truth.
    storage.cacheProfilePage("test-user", {
      ...PROFILE_PAGE_FIXTURE,
      profile: {
        ...PROFILE_PAGE_FIXTURE.profile,
        id: "test-user",
        showTemplateWorkouts: true,
      },
    });
    seedSlices(storage, {
      defaults: [buildWorkout({ id: "tpl-visible", name: "Visible Template" })],
    });

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    const { findByText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    expect(await findByText("Visible Template")).toBeTruthy();
    await settle();
  });

  it("shows what the coach assigned apart, Next first, offline", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheMyCoaches("test-user", {
      coaches: [
        {
          relationshipId: "rel-1",
          trainerId: "t1",
          name: "Jordan Reid",
          since: null,
        },
      ],
      pending: [],
    } as never);
    storage.cacheHome("test-user", {
      activeProgramme: {
        name: "Strength block",
        assignedById: "t1",
        nextAssignmentId: "a2",
        scheduleMode: "sequence",
      },
      todaysTraining: [
        {
          assignmentId: "a2",
          workoutId: "w-next",
          name: "Lower Body B",
          estimatedDurationMinutes: 50,
          dueDate: null,
          assignedByType: "personal_trainer",
          assignedByName: "Jordan Reid",
          sequenceIndex: 4,
        },
      ],
    } as never);
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-own", name: "Push Day" })],
      assigned: [
        buildWorkout({ id: "w-done", name: "Upper Body A", createdBy: "t1" }),
        buildWorkout({ id: "w-next", name: "Lower Body B", createdBy: "t1" }),
      ],
    });
    const api = new InMemoryApiAdapter();
    api.shouldFail = true;
    const { findByText, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutsListContainer />),
    );
    expect(await findByText("Assigned from Jordan · 2")).toBeTruthy();
    expect(await findByText("Strength block · next")).toBeTruthy();
    const assigned = within(getByTestId("workouts-assigned"));
    expect(
      assigned.getAllByTestId(/^workout-row-/).map((row) => row.props.testID),
    ).toEqual(["workout-row-w-next", "workout-row-w-done"]);
    expect(assigned.queryByText("Push Day")).toBeNull();
  });

  it("starts an empty workout from the top row", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage);
    const { findByLabelText } = renderWithTheme(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), storage),
        <WorkoutsListContainer />,
      ),
    );
    fireEvent.press(await findByLabelText("Start an empty workout"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/session");
    await settle();
  });

  it("over the free limit, every way to start a workout is locked", async () => {
    const onLocked = jest.fn();
    mockGate.value = { isOverLimit: true, onLocked };
    try {
      const storage = new InMemoryStorageAdapter();
      seedSlices(storage, { mine: [buildWorkout({ name: "Push Day" })] });
      const { findByLabelText, getByLabelText, getByTestId } = renderWithTheme(
        withAdapters(
          makeAdapters(new InMemoryApiAdapter(), storage),
          <WorkoutsListContainer />,
        ),
      );
      fireEvent.press(await findByLabelText("Start Push Day"));
      fireEvent.press(getByTestId("log-past-workout-cta"));
      fireEvent.press(getByLabelText("Start an empty workout"));
      expect(onLocked).toHaveBeenCalledTimes(3);
      expect(mockRouterPush).not.toHaveBeenCalled();
    } finally {
      mockGate.value = null;
    }
    await settle();
  });

  it("pull-to-refresh re-fetches the workouts from the API", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage, {
      mine: [buildWorkout({ id: "w-1", name: "Push Day" })],
    });

    const api = new InMemoryApiAdapter();
    const getWorkoutsSpy = jest.spyOn(api, "getWorkouts");
    const adapters = makeAdapters(api, storage);
    const { findByText, UNSAFE_getByType } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );
    await findByText("Push Day");

    // Ignore any initial stale-cache auto-refresh — assert the pull-to-refresh
    // gesture specifically re-hits the API.
    getWorkoutsSpy.mockClear();
    await act(async () => {
      fireEvent(UNSAFE_getByType(RefreshControl), "refresh");
    });

    // onRefresh must wire through to workouts.refresh() -> api.getWorkouts().
    expect(getWorkoutsSpy).toHaveBeenCalled();
  });

  it("opens retrospective logging from the list CTA", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), storage),
        <WorkoutsListContainer />,
      ),
    );

    fireEvent.press(await findByTestId("log-past-workout-cta"));
    expect(mockRouterPush).toHaveBeenCalledWith(
      "/(app)/session?retroactive=true",
    );
    await settle();
  });

  it("renders the empty state when there is no authenticated user", async () => {
    const storage = new InMemoryStorageAdapter();
    seedSlices(storage);

    const adapters = makeAdapters(new InMemoryApiAdapter(), storage, null);
    const { findByText } = renderWithTheme(
      withAdapters(adapters, <WorkoutsListContainer />),
    );

    // userId resolves to null → currentUserId undefined, no rows; the Mine
    // empty state still renders.
    expect(await findByText("No workouts yet")).toBeTruthy();
    await settle();
  });
});

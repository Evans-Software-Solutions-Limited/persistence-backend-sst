/**
 * ActiveSessionContainer tests — exercise the container/presenter
 * wiring with an in-memory storage adapter + mocked notifications. (M3.)
 *
 * Spec: specs/05-active-session/requirements.md STORY-001..005, 009
 *       specs/milestones/M3-active-session/EXECUTION_PLAN.md § 2 Commit 7
 */

import { act, fireEvent, waitFor } from "@testing-library/react-native";
import React from "react";
import * as popUps from "@/ui/components/foundation/popUpQueue";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Exercise } from "@/domain/models/exercise";
import type { Workout } from "@/domain/models/workout";
import type { NotificationsPort } from "@/domain/ports/notifications.port";
import { ok } from "@/shared/errors";
import { localDayISO } from "@/shared/utils";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  ActiveSessionContainer,
  retrospectiveCompletedAtForDay,
} from "@/ui/containers/ActiveSessionContainer";
import { ActiveSessionPresenter } from "@/ui/presenters/ActiveSessionPresenter";
import { completeSessionCommand } from "@/application/commands/session";
import { processSyncQueue } from "@/application/commands/sync.command";
import { useActiveWorkout } from "@/state/active-workout";
import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { TogetherLobbyContainer } from "../TogetherLobbyContainer";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { startOnePhone } from "@/domain/services/onePhoneSession";
import {
  jo,
  mintUuid,
  ownSession,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { renderWithTheme } from "../../../../__tests__/test-utils";
// Nearby is on in the app (TOGETHER_NEARBY_ENABLED). Switching it off is the
// fallback, so the Online-only flow stays covered: those tests set
// mockNearby.enabled = false.
const mockNearby = { enabled: true };
jest.mock("@/domain/models/togetherNearby", () => ({
  get TOGETHER_NEARBY_ENABLED() {
    return mockNearby.enabled;
  },
}));
beforeEach(() => {
  mockNearby.enabled = true;
});

let mockUseRealTogetherGate = false;
const mockTogetherGate = {
  allowed: true,
  state: "allowed" as "allowed" | "locked" | "pending" | "unavailable",
  onUpgrade: jest.fn(),
  retry: jest.fn(),
};
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () =>
    mockUseRealTogetherGate
      ? jest.requireActual("@/ui/hooks/useTogetherGate").useTogetherGate()
      : mockTogetherGate,
}));
beforeEach(() => {
  mockUseRealTogetherGate = false;
  mockTogetherGate.allowed = true;
  mockTogetherGate.state = "allowed";
  mockTogetherGate.onUpgrade.mockClear();
  mockTogetherGate.retry.mockClear();
});

// M2 learning #13: cascading-async tests (findByTestId →
// fireEvent → waitFor on storage updates that fire through the
// rest-timer adapter's Promise chain) blow the 5s default on loaded
// CI workers. 30s here gives generous headroom; locally these tests
// run in ~50–200ms each.
jest.setTimeout(30_000);

const buildWorkout = (overrides: Partial<Workout> = {}): Workout => ({
  id: overrides.id ?? "w-1",
  name: overrides.name ?? "Push Day",
  description: null,
  createdBy: "user-1",
  visibility: "private",
  estimatedDurationMinutes: 60,
  exercises: overrides.exercises ?? [
    {
      id: "we-1",
      exerciseId: "ex-bench",
      sortOrder: 0,
      supersetGroup: null,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
      exercise: {
        id: "ex-bench",
        name: "Bench Press",
        category: "strength",
        difficultyLevel: "intermediate",
        videoUrl: null,
        thumbnailUrl: null,
      },
    },
    {
      id: "we-2",
      exerciseId: "ex-row",
      sortOrder: 1,
      supersetGroup: null,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetDurationSeconds: null,
      restSeconds: 60,
      notes: null,
      exercise: {
        id: "ex-row",
        name: "Barbell Row",
        category: "strength",
        difficultyLevel: "intermediate",
        videoUrl: null,
        thumbnailUrl: null,
      },
    },
  ],
  createdAt: "2026-04-28T00:00:00Z",
  updatedAt: "2026-04-28T00:00:00Z",
  showInOwnerLibrary: overrides.showInOwnerLibrary ?? true,
  ...overrides,
});

const buildExercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: overrides.id ?? "ex-bench",
  name: overrides.name ?? "Bench Press",
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
  equipment: [],
  primaryMuscleGroupLabels: [],
  secondaryMuscleGroupLabels: [],
  equipmentLabels: [],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
  ...overrides,
});

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signInWithOAuth: jest.fn(),
    signOut: jest.fn(),
    getSession: jest.fn(async () => ok(session)),
    // Fire the auth-state callback synchronously at registration —
    // see SwapExercisePopover.test.tsx for the full rationale (CI
    // flake from deferred-via-setTimeout setState racing with test-
    // library polling).
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    resetPassword: jest.fn(),
    refreshSession: jest.fn(),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];

  const notifications: NotificationsPort = {
    requestPermissions: jest.fn(async () => ok("granted" as const)),
    getPermissionStatus: jest.fn(async () => "granted" as const),
    getDevicePushToken: jest.fn(async () => ok("device-token")),
    scheduleLocalNotification: jest.fn(async () => "notif-1"),
    cancelLocalNotification: jest.fn(async () => undefined),
    setBadgeCount: jest.fn(async () => undefined),
    addPushTokenListener: jest.fn(() => () => {}),
    addNotificationReceivedListener: jest.fn(() => () => {}),
    addNotificationResponseListener: jest.fn(() => () => {}),
    getLastNotificationResponse: jest.fn(async () => null),
  };

  return {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications,
    netInfo: {} as Adapters["netInfo"],
  };
}

function withAdapters(adapters: Adapters, ui: React.ReactElement) {
  return <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>;
}

const mockRouterBack = jest.fn();
const mockRouterPush = jest.fn();
const mockRouterDismissAll = jest.fn();
const mockRouterDismiss = jest.fn();
const mockRedirect = jest.fn((_props: { href: string }) => null);
const mockLoadoutGate = {
  allowed: true,
  isResolved: true,
  upgradePriceMonthly: null,
  onUpgrade: jest.fn(),
  refetch: jest.fn(),
};
const mockTogetherFinishStop = jest.fn();
jest.mock("@/lib/sentry", () => ({
  ...jest.requireActual("@/lib/sentry"),
  captureTogetherFinishStop: (...args: unknown[]) =>
    mockTogetherFinishStop(...args),
}));
jest.mock("@/ui/hooks/useLoadoutGate", () => ({
  useLoadoutGate: () => mockLoadoutGate,
}));
const mockRouterSetParams = jest.fn();
const mockUseLocalSearchParams = jest.fn(() => ({}) as Record<string, string>);
jest.mock("expo-router", () => {
  // useFocusEffect's prod implementation registers with the React
  // Navigation focus lifecycle. In test we collapse it to a useEffect
  // that fires once on mount — the unit under test is the rereadCache
  // wiring, not the navigation lifecycle itself. Calling `cb()` straight
  // through here causes an infinite re-render loop because the callback
  // ticks state.
  const React = jest.requireActual("react") as typeof import("react");
  return {
    __esModule: true,
    router: {
      setParams: (...args: unknown[]) => mockRouterSetParams(...args),
      back: (...args: unknown[]) => mockRouterBack(...args),
      push: (...args: unknown[]) => mockRouterPush(...args),
      dismissAll: (...args: unknown[]) => mockRouterDismissAll(...args),
      dismiss: (...args: unknown[]) => mockRouterDismiss(...args),
    },
    useLocalSearchParams: () => mockUseLocalSearchParams(),
    useFocusEffect: (cb: React.EffectCallback) => {
      React.useEffect(() => cb(), [cb]);
    },
    useRouter: () => ({
      push: (...args: unknown[]) => mockRouterPush(...args),
      back: (...args: unknown[]) => mockRouterBack(...args),
      dismissAll: (...args: unknown[]) => mockRouterDismissAll(...args),
      dismiss: (...args: unknown[]) => mockRouterDismiss(...args),
    }),
    Redirect: (props: { href: string }) => mockRedirect(props),
  };
});

describe("ActiveSessionContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouterSetParams.mockReset();
    mockUseLocalSearchParams.mockReturnValue({});
    mockLoadoutGate.allowed = true;
    mockLoadoutGate.isResolved = true;
    useActiveWorkout.setState({ active: null, expanded: false });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    "personal",
    "retrospective",
    "coached",
    "detail",
    "other-account",
    "staggered-auth",
    "locked",
    "pending",
    "unavailable",
  ])(
    "Together entry respects %s logging and preserves the workout",
    async (mode) => {
      if (mode === "locked" || mode === "pending" || mode === "unavailable") {
        mockTogetherGate.allowed = false;
        mockTogetherGate.state = mode;
      }
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      if (
        mode === "coached" ||
        mode === "detail" ||
        mode === "staggered-auth"
      ) {
        const workout = buildWorkout();
        storage.cacheWorkoutDetail("user-1", workout);
        jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
      }
      const adapters = makeAdapters(api, storage);
      let releaseGateAuth: (() => void) | undefined;
      if (mode === "staggered-auth") {
        mockUseRealTogetherGate = true;
        const sessionResult = await adapters.auth.getSession();
        jest
          .mocked(adapters.auth.onAuthStateChange)
          .mockImplementation(() => () => {});
        jest.mocked(adapters.auth.getSession).mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              releaseGateAuth = () => resolve(sessionResult);
            }),
        );
        const access = {
          accountId: "user-1",
          state: "allowed" as const,
          expiresAt: Date.now() + 60000,
        };
        adapters.togetherProvisioning = {
          getAccessSnapshot: () => access,
          subscribeAccess: () => () => {},
          setAccount: jest.fn(),
          prepare: jest.fn(),
          friendship: jest.fn(),
          dispose: jest.fn(),
        };
      }
      const snapshot = { phase: "idle" as const, members: [], pending: [] };
      const host = jest.fn(async () => {});
      adapters.togetherLobby = {
        getSnapshot: () => snapshot,
        subscribe: () => () => {},
        host,
        browse: jest.fn(),
        selectDiscovered: jest.fn(),
        selectInvite: jest.fn(),
        join: jest.fn(),
        approve: jest.fn(),
        decline: jest.fn(),
        reconnect: jest.fn(),
        cancel: jest.fn(async () => {}),
        setOnline: jest.fn(),
        setActive: jest.fn(),
        setAccount: jest.fn(),
        dispose: jest.fn(),
        invalidateAuthorization: jest.fn(),
      };
      mockUseLocalSearchParams.mockReturnValue(
        mode === "retrospective"
          ? { retroactive: "true" }
          : mode === "coached"
            ? { workoutId: "w-1", clientId: "client-1", clientName: "Mia" }
            : mode === "detail" ||
                mode === "staggered-auth" ||
                mode === "other-account"
              ? {
                  ...(mode === "detail" || mode === "staggered-auth"
                    ? { workoutId: "w-1" }
                    : {}),
                  togetherAudience: "open",
                  togetherAccountId:
                    mode === "detail" || mode === "staggered-auth"
                      ? "user-1"
                      : "other",
                }
              : {},
      );
      // Router updates must affect subsequent renders: a spy-only setParams
      // masks loss of the host intent while asynchronous auth initializes.
      const routeParams = mockUseLocalSearchParams();
      mockRouterSetParams.mockImplementation((patch) => {
        Object.assign(routeParams, patch);
      });
      const r = renderWithTheme(
        withAdapters(adapters, <ActiveSessionContainer />),
      );
      await r.findByTestId("active-session-screen");
      if (mode === "staggered-auth") {
        expect(host).not.toHaveBeenCalled();
        expect(routeParams.togetherAudience).toBe("open");
        await act(async () => {
          releaseGateAuth!();
        });
        await waitFor(() => expect(host).toHaveBeenCalledTimes(1));
      }
      if (mode === "detail" || mode === "staggered-auth") {
        expect(host).toHaveBeenCalledWith(
          "Push Day",
          "open",
          expect.objectContaining({ plan: expect.any(Array) }),
        );
        expect(host).toHaveBeenCalledTimes(1);
        expect(mockRouterSetParams).toHaveBeenCalledWith({
          togetherAudience: undefined,
          togetherAccountId: undefined,
        });
      } else if (mode === "other-account") {
        expect(host).not.toHaveBeenCalled();
        expect(mockRouterSetParams).toHaveBeenCalledWith({
          togetherAudience: undefined,
          togetherAccountId: undefined,
        });
      } else if (mode !== "personal")
        expect(r.queryByTestId("together-workout-row")).toBeNull();
      else {
        expect(r.getByTestId("together-workout-row")).toBeTruthy();
        fireEvent.press(r.getByText("Start"));
        fireEvent.press(r.getByText("Start the session"));
        expect(host).toHaveBeenCalledWith(
          "Quick Workout",
          "friends",
          expect.objectContaining({ plan: [] }),
        );
      }
      expect(storage.getActiveSession("user-1")?.status).toBe("in_progress");
      r.unmount();
    },
  );

  it("keeps retrospective completion on the selected local day", () => {
    const beforeNoon = new Date(2026, 5, 5, 10, 0, 0, 0);
    const today = localDayISO(beforeNoon);
    const priorDay = new Date(2026, 5, 4, 12, 0, 0, 0);

    expect(retrospectiveCompletedAtForDay(today, beforeNoon)).toBe(
      beforeNoon.toISOString(),
    );
    expect(
      retrospectiveCompletedAtForDay(localDayISO(priorDay), beforeNoon),
    ).toBe(priorDay.toISOString());
    expect(retrospectiveCompletedAtForDay("2026-06-06", beforeNoon)).toBeNull();
    expect(retrospectiveCompletedAtForDay("not-a-day", beforeNoon)).toBeNull();
  });

  it("seeds a session from a workout template when ?workoutId= is present and no active session exists", async () => {
    const api = new InMemoryApiAdapter();
    const workout = buildWorkout();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", workout);
    mockUseLocalSearchParams.mockReturnValue({ workoutId: "w-1" });

    const { findByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    expect(await findByText("Push Day")).toBeTruthy();
    await waitFor(() => {
      expect(storage.getActiveSession("user-1")).not.toBeNull();
    });
    const cached = storage.getActiveSession("user-1");
    expect(cached?.status).toBe("in_progress");
    expect(cached?.exercises).toHaveLength(2);
  });

  it("starts retrospective quick logging and persists the chosen duration", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    mockUseLocalSearchParams.mockReturnValue({ retroactive: "true" });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );
    const duration = await findByTestId("retrospective-workout-duration");
    fireEvent.changeText(duration, "45");

    await waitFor(() =>
      expect(
        storage.getActiveSession("user-1")?.retrospectiveDurationSeconds,
      ).toBe(2_700),
    );
  });

  it("rebases metadata on current workout data and reports failed writes without replacing newer sets", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    mockUseLocalSearchParams.mockReturnValue({ retroactive: "true" });
    const r = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );
    await r.findByTestId("retrospective-workout-duration");
    const staleEdit = r.UNSAFE_getByType(ActiveSessionPresenter).props
      .onLocationNameChange;
    const current = storage.getActiveSession("user-1")!;
    // An external/delegated update reaches storage before React rereads it.
    const newer = {
      ...current,
      notes: "New private note",
      exercises: [
        {
          id: "ex-new",
          sessionId: current.id,
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "delegated",
              sessionExerciseId: "ex-new",
              setNumber: 1,
              reps: 12,
              weightKg: 35,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: true,
              completedAt: null,
            },
          ],
        },
      ],
    };
    storage.cacheActiveSession("user-1", newer);
    void act(() => staleEdit("Home gym"));
    expect(storage.getActiveSession("user-1")).toEqual({
      ...newer,
      locationName: "Home gym",
    });
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    jest.spyOn(storage, "cacheActiveSession").mockImplementationOnce(() => {
      throw new Error("workout-version-conflict");
    });
    void act(() => staleEdit("Garage"));
    expect(alert).toHaveBeenCalledWith("Change not saved", expect.any(String));
    expect(storage.getActiveSession("user-1")?.locationName).toBe("Home gym");
    const replacement = { ...newer, id: "different", exercises: [] };
    storage.cacheActiveSession("user-1", replacement);
    void act(() => staleEdit("Stale location"));
    expect(storage.getActiveSession("user-1")).toEqual(replacement);
  });
  it("does not seed a new session from a retained Loadout template after entitlement loss", async () => {
    const api = new InMemoryApiAdapter();
    const workout = buildWorkout({
      id: "v-locked",
      parentWorkoutId: null,
      variationKind: "loadout",
    });
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", workout);
    mockUseLocalSearchParams.mockReturnValue({ workoutId: "v-locked" });
    mockLoadoutGate.allowed = false;

    renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    await waitFor(() =>
      expect(mockRedirect).toHaveBeenCalledWith({
        href: "/(app)/(tabs)/train",
      }),
    );
    expect(storage.getActiveSession("user-1")).toBeNull();
  });

  it("retains but does not reopen an in-progress Loadout session after entitlement loss", async () => {
    const api = new InMemoryApiAdapter();
    const workout = buildWorkout({
      id: "v-locked",
      parentWorkoutId: "w-root",
      variationKind: "loadout",
    });
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", workout);
    storage.cacheActiveSession("user-1", {
      id: "local-loadout",
      userId: "user-1",
      workoutId: "v-locked",
      templateVariationKind: "loadout",
      name: "Adapted Push Day",
      status: "in_progress",
      startedAt: "2026-08-07T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
    });
    mockLoadoutGate.allowed = false;

    const { queryByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    await waitFor(() =>
      expect(mockRedirect).toHaveBeenCalledWith({
        href: "/(app)/workouts/w-root",
      }),
    );
    expect(queryByText("Adapted Push Day")).toBeNull();
    expect(storage.getActiveSession("user-1")?.id).toBe("local-loadout");
  });

  it("coach Start-live: promotes the client ref onto the withClient pointer and shows the trainer banner", async () => {
    const api = new InMemoryApiAdapter();
    const workout = buildWorkout();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", workout);
    mockUseLocalSearchParams.mockReturnValue({
      workoutId: "w-1",
      clientId: "client-9",
      clientName: "Jordan",
      clientInitials: "JB",
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    // The trainer banner renders once the pointer carries withClient.
    expect(await findByTestId("trainer-banner")).toBeTruthy();
    await waitFor(() => {
      expect(useActiveWorkout.getState().active?.withClient).toEqual({
        id: "client-9",
        name: "Jordan",
        initials: "JB",
      });
    });
    // Not retroactive → the banner renders LIVE (undefined and false both do).
    expect(useActiveWorkout.getState().active?.retroactive).toBeFalsy();
  });

  it("coach Start-live discard: End routes the cancellation flush to the on-behalf endpoint", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: "wk-1",
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      // A session with an exercise: an empty one queues nothing (PER-83).
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });
    useActiveWorkout.setState({
      active: {
        sessionId: "local-1",
        workoutId: "wk-1",
        name: "Push Day",
        startedAt: "2026-05-05T10:00:00.000Z",
        withClient: { id: "client-9", name: "Jordan", initials: "JB" },
        retroactive: false,
      },
      expanded: true,
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-end"));
    fireEvent.press(await findByTestId("end-confirm-dialog-end"));

    const queue = storage.getPendingMutations();
    expect(queue).toHaveLength(1);
    expect(queue[0].endpoint).toBe(
      "/trainers/me/clients/client-9/sessions/record",
    );
    expect(JSON.parse(queue[0].payload).status).toBe("cancelled");
  });

  it("renders the resumed session when one already exists in cache (no workoutId)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-existing",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
    });

    const { findByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    expect(await findByText("Quick Workout")).toBeTruthy();
  });

  it("header End pill opens the styled end-confirm dialog; End fires cancelSessionCommand and dismisses", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
    });
    // Seed the slice as if launch reconciliation adopt()-ed this session, so we
    // can assert onConfirmEnd clears it (Bug fix, Inspector Brad 🟡).
    useActiveWorkout.setState({
      active: {
        sessionId: "local-1",
        workoutId: null,
        name: "Quick Workout",
        startedAt: "2026-05-05T10:00:00.000Z",
      },
      expanded: true,
    });

    const { findByTestId, queryByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    // 05.4: discard lives on the header "End" pill → opens the styled
    // <EndConfirmDialogPresenter> (no system alert).
    fireEvent.press(await findByTestId("session-end"));
    expect(await findByTestId("end-confirm-dialog")).toBeTruthy();

    // Confirm "End" → the session is cancelled + modal stack collapsed. It
    // has no exercises, so there is nothing to record: the server rejects
    // `exercises: []` with a 422, which stranded a failed sync (PER-83).
    fireEvent.press(await findByTestId("end-confirm-dialog-end"));

    expect(storage.getUncompletedMutations()).toHaveLength(0);
    expect(storage.getLatestSession("user-1")?.status).toBe("cancelled");
    expect(mockRouterDismissAll).toHaveBeenCalled();
    expect(queryByTestId("end-confirm-dialog")).toBeNull();
    // Bug fix (🟡): the in-session End path must clear the slice too, not just
    // SQLite — otherwise the pointer dangles until the next launch.
    expect(useActiveWorkout.getState().active).toBeNull();
  });

  it("retains promoted workout and pointer when ending from the session header", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
      together: { sessionId: "shared", executionId: "own" },
    });
    useActiveWorkout.setState({
      active: {
        sessionId: "local-1",
        workoutId: null,
        name: "Quick Workout",
        startedAt: "2026-05-05T10:00:00.000Z",
      },
      expanded: true,
    });
    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );
    fireEvent.press(await findByTestId("session-end"));
    fireEvent.press(await findByTestId("end-confirm-dialog-end"));
    expect(storage.getActiveSession("user-1")?.together).toBeTruthy();
    expect(storage.getPendingMutations()).toHaveLength(0);
    expect(useActiveWorkout.getState().active?.sessionId).toBe("local-1");
    expect(mockRouterDismissAll).not.toHaveBeenCalled();
  });

  it("End-confirm dialog 'Keep going' dismisses without cancelling the session", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
    });

    const { findByTestId, queryByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-end"));
    fireEvent.press(await findByTestId("end-confirm-dialog-keep-going"));

    expect(queryByTestId("end-confirm-dialog")).toBeNull();
    expect(storage.getPendingMutations()).toHaveLength(0);
    expect(storage.getActiveSession("user-1")?.status).toBe("in_progress");
    expect(mockRouterDismissAll).not.toHaveBeenCalled();
  });

  it("header chevron-down minimises (dismisses the modal) without cancelling the session", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-minimize"));

    // Modal dismissed (the floating bar takes over) and the session stays
    // live in SQLite — NOT cancelled, no mutation queued.
    expect(mockRouterDismiss).toHaveBeenCalledTimes(1);
    expect(storage.getActiveSession("user-1")?.status).toBe("in_progress");
    expect(storage.getPendingMutations()).toHaveLength(0);
  });

  it("Finish footer button routes to /session/rate when at least one set has weight + reps logged", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          // One logged set with both weight + reps satisfies the
          // "has-data" predicate — the gate passes and routes through.
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: 80,
              reps: 8,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("active-session-finish"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/session/rate");
  });

  it("Finish footer is gated when no set has weight + reps logged: shows Alert + does NOT route", async () => {
    // Mirrors legacy `ActiveWorkoutModal.handleCompleteWorkout`
    // (persistence-mobile lines 535-557): "Please complete at least
    // one exercise with sets before finishing the workout." V2 had
    // been blindly routing to /rate, allowing a 0-set workout to
    // reach the server flush. Bug Brad caught on device review.
    const alertSpy = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          // Empty-set rows seeded by addExerciseToSession (weight +
          // reps both null) do NOT count as logged data.
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("active-session-finish"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Add a set first",
      "Log at least one complete set before completing the workout.",
      expect.any(Array),
    );
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("logs a set on Add set tap (in-cache write)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-exercise-add-set"));
    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      expect(cached?.exercises[0].sets).toHaveLength(1);
    });
  });

  it("stacked navigation: tapping the exercise header pushes /(app)/exercises/[id]", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-exercise-tap"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/exercises/ex-bench");
  });

  it("substitute opens the shared equipment-aware sheet and end-to-end fires substituteExerciseCommand", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // ⚠ REWRITTEN for spec-21 T-2.7. The picker no longer muscle-filters the
    // local cache client-side — it asks `GET /exercises/substitutes`, which ranks
    // server-side and (unlike the cache) is visibility-scoped. So the candidates
    // now come from the API double, and the cache's only remaining job is
    // resolving the PICK into a full `Exercise` for `substituteExerciseCommand`.
    storage.cacheExercises([
      buildExercise({ id: "ex-bench", name: "Bench Press" }),
      buildExercise({ id: "ex-incline", name: "Incline Press" }),
    ]);
    // No kit context in an in-session swap, so the double returns everything in
    // `others` — and `others` must NOT be treated as incompatible in that case:
    // one tap selects, with no override acknowledgement.
    api.substitutes = {
      best: [],
      others: [
        {
          id: "ex-incline",
          name: "Incline Press",
          category: "strength",
          difficultyLevel: "intermediate",
          thumbnailUrl: null,
          equipmentRequired: [],
          matchedOn: ["primary_muscles"],
        },
      ],
      meta: { truncated: false },
    };
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });
    jest
      .spyOn(api, "enrichExerciseLabels")
      .mockImplementation((ex: Exercise) => ex);

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-exercise-substitute"));
    expect(await findByTestId("swap-picker-sheet")).toBeTruthy();

    // One tap, no override confirmation — nothing is incompatible without a kit.
    fireEvent.press(await findByTestId("swap-others-ex-incline"));

    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      // Mutated in place: same row id + sortOrder, new exerciseId, sets cleared,
      // originalExerciseId stamped. No new row inserted.
      expect(cached?.exercises).toHaveLength(1);
      expect(cached?.exercises[0]?.id).toBe("se-1");
      expect(cached?.exercises[0]?.exerciseId).toBe("ex-incline");
      expect(cached?.exercises[0]?.originalExerciseId).toBe("ex-bench");
    });
  });

  it("surfaces an in-sheet message when the picked substitute isn't in the local cache", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // Only the SOURCE is cached. The endpoint is visibility-scoped server-side and
    // can legitimately return an exercise a 24h-stale cache has never seen — and
    // `applyPickerSelection` resolves the pick THROUGH the cache and returns
    // silently on a miss. Without the refresh-and-retry guard the tap would close
    // nothing and do nothing, mid-session, with no error.
    storage.cacheExercises([
      buildExercise({ id: "ex-bench", name: "Bench Press" }),
    ]);
    api.substitutes = {
      best: [],
      others: [
        {
          id: "ex-unknown",
          name: "Machine Chest Press",
          category: "strength",
          difficultyLevel: "intermediate",
          thumbnailUrl: null,
          equipmentRequired: [],
          matchedOn: ["primary_muscles"],
        },
      ],
      meta: { truncated: false },
    };
    // The refresh brings back nothing new, so the retry misses too.
    jest
      .spyOn(api, "getExercises")
      .mockResolvedValue(ok({ data: [], hasMore: false, cursor: null }));
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-exercise-substitute"));
    fireEvent.press(await findByTestId("swap-others-ex-unknown"));

    expect(await findByTestId("swap-sheet-unavailable")).toBeTruthy();
    // And the session is untouched — a failed resolve must not half-apply a swap.
    expect(storage.getActiveSession("user-1")?.exercises[0]?.exerciseId).toBe(
      "ex-bench",
    );
  });

  // The Mark-Complete UI was removed in 1A.1 (legacy port: no per-set
  // complete affordance) and the rest timer is now user-tap-triggered from
  // a START NS REST button (1A.2). The two tests below assert the user-tap
  // path against template + Quick-Start fallback, replacing the deleted
  // auto-fire-on-completion tests.

  it("tapping START NS REST fires the rest timer with the workout template's restSeconds", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const workout = buildWorkout({
      id: "w-template",
      exercises: [
        {
          id: "we-1",
          exerciseId: "ex-bench",
          sortOrder: 0,
          supersetGroup: null,
          targetSets: 3,
          targetRepsMin: 8,
          targetRepsMax: 12,
          targetDurationSeconds: null,
          // Custom rest — 60s, NOT the 90s default.
          restSeconds: 60,
          notes: null,
          exercise: {
            id: "ex-bench",
            name: "Bench Press",
            category: "strength",
            difficultyLevel: "intermediate",
            videoUrl: null,
            thumbnailUrl: null,
          },
        },
      ],
    });
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
    storage.cacheWorkoutDetail("user-1", workout);
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: "w-template",
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const adapters = makeAdapters(api, storage);
    const { findByTestId, findByText } = renderWithTheme(
      withAdapters(adapters, <ActiveSessionContainer />),
    );

    // Gate on the rest-seconds-bearing label rendering. The button text
    // includes the template's restSeconds (e.g. "60S REST"); only after
    // `useWorkout` commits the cached workout to state does the 60s label
    // appear. Without this wait, the tap races the cache hydration on a slow
    // runner — `templateByExercise` is empty for one render, the button reads
    // "90S REST" (default fallback), and the tap schedules 90s instead of 60s.
    // Locally fast enough to slip through; CI consistently lost the race.
    await findByText("60S REST");
    fireEvent.press(await findByTestId("session-exercise-start-rest"));

    await waitFor(() => {
      expect(
        adapters.notifications.scheduleLocalNotification,
      ).toHaveBeenCalled();
    });
    const lastCall = (
      adapters.notifications.scheduleLocalNotification as jest.Mock
    ).mock.calls.at(-1);
    expect(lastCall?.[0]?.triggerSeconds).toBe(60);
  });

  it("tapping START NS REST falls back to the global default for Quick-Start sessions (no template)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const adapters = makeAdapters(api, storage);
    const { findByTestId } = renderWithTheme(
      withAdapters(adapters, <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-exercise-start-rest"));

    await waitFor(() => {
      expect(
        adapters.notifications.scheduleLocalNotification,
      ).toHaveBeenCalled();
    });
    const lastCall = (
      adapters.notifications.scheduleLocalNotification as jest.Mock
    ).mock.calls.at(-1);
    expect(lastCall?.[0]?.triggerSeconds).toBe(90);
  });

  it("typing into a set's weight input persists onUpdateSet to the cache", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    const weightInput = await findByTestId("set-logger-weight");
    fireEvent.changeText(weightInput, "100");

    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      expect(cached?.exercises[0].sets[0].weightKg).toBe(100);
    });
  });

  it("removing a set strips it from the session cache (trash always visible per legacy)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: 80,
              reps: 8,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: true,
              completedAt: "2026-05-05T10:05:00.000Z",
            },
          ],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("set-logger-remove"));
    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      expect(cached?.exercises[0].sets).toHaveLength(0);
    });
  });

  it("removing a set renumbers survivors so a subsequent log-set has a unique setNumber", async () => {
    // Bugbot regression: pre-fix, [1,2,3] → remove 2 → [1,3] (length 2)
    // → log-set used `length+1=3`, producing a duplicate setNumber 3.
    // Post-fix: onRemoveSet calls renumberSets so survivors become
    // [1,2], and addSetToExercise uses max+1 = 3 — unique.
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [1, 2, 3].map((n) => ({
            id: `set-${n}`,
            sessionExerciseId: "se-1",
            setNumber: n,
            weightKg: 80,
            reps: 8,
            rpe: null,
            durationSeconds: null,
            distanceMeters: null,
            isCompleted: n === 2,
            completedAt: n === 2 ? "2026-05-05T10:05:00.000Z" : null,
          })),
        },
      ],
    });

    const { findAllByTestId, findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    // Three rows render; press the trash on the middle one (legacy port:
    // trash is always visible regardless of isCompleted).
    const actions = await findAllByTestId("set-logger-remove");
    fireEvent.press(actions[1]);

    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      expect(cached?.exercises[0].sets.map((s) => s.setNumber)).toEqual([1, 2]);
    });

    // Now log a new set — its setNumber must be 3 (unique), not a
    // duplicate of either survivor.
    fireEvent.press(await findByTestId("session-exercise-add-set"));
    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      const numbers = cached?.exercises[0].sets.map((s) => s.setNumber) ?? [];
      expect(numbers).toEqual([1, 2, 3]);
      expect(new Set(numbers).size).toBe(3);
    });
  });

  it("Quick Start: no ?workoutId= and no cached session → fires startSessionCommand({}) and stages an empty session", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // No workoutId in route, no cached session.
    mockUseLocalSearchParams.mockReturnValue({});

    renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    await waitFor(() => {
      expect(storage.getActiveSession("user-1")).not.toBeNull();
    });
    const cached = storage.getActiveSession("user-1");
    expect(cached?.workoutId).toBeNull();
    expect(cached?.exercises).toEqual([]);
  });

  describe("a workout started empty (PER-69)", () => {
    /** Start with nothing, then add Bench Press with the Add exercise button. */
    const startAndAddExercise = async () => {
      const storage = new InMemoryStorageAdapter();
      storage.cacheExercises([buildExercise()]);
      const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
      const view = renderWithTheme(
        withAdapters(adapters, <ActiveSessionContainer />),
      );
      fireEvent.press(await view.findByTestId("active-session-empty-add"));
      fireEvent.press(await view.findByTestId("exercise-row-ex-bench"));
      fireEvent.press(await view.findByTestId("add-exercises-button"));
      await waitFor(() =>
        expect(storage.getActiveSession("user-1")?.exercises).toHaveLength(1),
      );
      return { storage, adapters, view };
    };

    it("adds the first exercise, resumes after a restart, finishes offline and syncs once", async () => {
      const { storage, adapters, view } = await startAndAddExercise();
      const started = storage.getActiveSession("user-1")!;
      expect(started).toMatchObject({ workoutId: null, status: "in_progress" });
      expect(started.exercises[0]).toMatchObject({
        exerciseId: "ex-bench",
        exerciseName: "Bench Press",
        category: "strength",
      });

      // Restart: a new screen over the same saved data opens the same workout.
      view.unmount();
      const resumed = renderWithTheme(
        withAdapters(
          makeAdapters(new InMemoryApiAdapter(), storage),
          <ActiveSessionContainer />,
        ),
      );
      const weight = (await resumed.findAllByTestId("set-logger-weight"))[0];
      expect(storage.getActiveSession("user-1")).toEqual(started);

      fireEvent.changeText(weight, "80");
      fireEvent.changeText(
        (await resumed.findAllByTestId("set-logger-reps"))[0],
        "8",
      );
      fireEvent.press(await resumed.findByTestId("active-session-finish"));
      expect(mockRouterPush).toHaveBeenCalledWith("/(app)/session/rate");

      // What the rating screen's Submit runs, with the network down, then up.
      expect(
        completeSessionCommand({ storage, userId: "user-1" }, { rating: 6 }).ok,
      ).toBe(true);
      const realFetch = globalThis.fetch;
      const fetchMock = jest
        .fn()
        .mockRejectedValueOnce(new TypeError("Network request failed"))
        .mockResolvedValue(
          new Response(JSON.stringify({ data: {} }), { status: 201 }),
        );
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      try {
        const url = "https://api.example.com";
        const offline = await processSyncQueue(storage, adapters.auth, url);
        expect(offline.failed).toBe(1);
        expect(storage.getUncompletedMutations()).toHaveLength(1);
        const online = await processSyncQueue(storage, adapters.auth, url, {
          now: () => Date.now() + 10 * 60_000,
        });
        expect(online.succeeded).toBe(1);
        expect(storage.getUncompletedMutations()).toHaveLength(0);
      } finally {
        globalThis.fetch = realFetch;
      }
      const [sentTo, init] = fetchMock.mock.calls[1];
      expect(String(sentTo)).toBe("https://api.example.com/sessions/record");
      const body = JSON.parse(init.body);
      expect(body).toMatchObject({ workoutId: null, status: "completed" });
      expect(body.exercises[0].sets[0]).toMatchObject({
        weightKg: 80,
        reps: 8,
        isCompleted: true,
      });
    });

    it("Finish with nothing logged saves and queues nothing, so no result, PR or streak", async () => {
      const alertSpy = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const { storage, view } = await startAndAddExercise();
      fireEvent.press(await view.findByTestId("active-session-finish"));

      expect(alertSpy).toHaveBeenCalledWith(
        "Add a set first",
        expect.any(String),
        expect.any(Array),
      );
      expect(mockRouterPush).not.toHaveBeenCalled();
      expect(storage.getActiveSession("user-1")?.status).toBe("in_progress");
      expect(storage.getUncompletedMutations()).toHaveLength(0);
    });

    it("End with exercises added but nothing logged queues nothing", async () => {
      const { storage, view } = await startAndAddExercise();
      fireEvent.press(await view.findByTestId("session-end"));
      fireEvent.press(await view.findByTestId("end-confirm-dialog-end"));

      expect(storage.getActiveSession("user-1")).toBeNull();
      expect(storage.getLatestSession("user-1")?.status).toBe("cancelled");
      expect(storage.getUncompletedMutations()).toHaveLength(0);
      expect(mockRouterDismissAll).toHaveBeenCalled();
    });
  });

  it("Notes button opens the popover; Save fires setExerciseNotesCommand", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("session-exercise-notes"));
    fireEvent.changeText(
      await findByTestId("exercise-notes-input"),
      "elbows in",
    );
    fireEvent.press(await findByTestId("exercise-notes-save"));
    await waitFor(() => {
      expect(storage.getActiveSession("user-1")?.exercises[0].notes).toBe(
        "elbows in",
      );
    });
  });

  it("Remove exercise button shows a confirm pop-up; confirming fires removeExerciseCommand", async () => {
    const alertSpy = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
        {
          id: "se-2",
          sessionId: "local-1",
          exerciseId: "ex-row",
          exerciseName: "Row",
          sortOrder: 1,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findAllByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    const removeButtons = await findAllByTestId("session-exercise-remove");
    fireEvent.press(removeButtons[0]);

    expect(alertSpy).toHaveBeenCalledWith(
      "Remove exercise",
      expect.any(String),
      expect.any(Array),
    );

    const buttons = (alertSpy.mock.calls.at(-1)?.[2] ?? []) as {
      text: string;
      style?: string;
      onPress?: () => void;
    }[];
    act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());

    await waitFor(() => {
      expect(storage.getActiveSession("user-1")?.exercises).toHaveLength(1);
    });
  });

  it("Add paired set on a superset card fires addSupersetSetCommand for all peer ids", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-A",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: 1,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
        {
          id: "se-B",
          sessionId: "local-1",
          exerciseId: "ex-row",
          exerciseName: "Row",
          sortOrder: 1,
          supersetGroup: 1,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("superset-1-add-set"));

    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      expect(cached?.exercises[0].sets).toHaveLength(1);
      expect(cached?.exercises[1].sets).toHaveLength(1);
    });
  });

  it("Remove paired set on a superset row fires removeSupersetSetCommand for the setNumber", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-A",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: 1,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-A1",
              sessionExerciseId: "se-A",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
            {
              id: "set-A2",
              sessionExerciseId: "se-A",
              setNumber: 2,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
        {
          id: "se-B",
          sessionId: "local-1",
          exerciseId: "ex-row",
          exerciseName: "Row",
          sortOrder: 1,
          supersetGroup: 1,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-B1",
              sessionExerciseId: "se-B",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
            {
              id: "set-B2",
              sessionExerciseId: "se-B",
              setNumber: 2,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("superset-1-set-2-remove"));

    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      expect(cached?.exercises[0].sets).toHaveLength(1);
      expect(cached?.exercises[1].sets).toHaveLength(1);
    });
  });

  it("Notes button on a superset row opens the popover with title 'Superset Set N' and saves to every peer", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-A",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: 1,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
        {
          id: "se-B",
          sessionId: "local-1",
          exerciseId: "ex-row",
          exerciseName: "Row",
          sortOrder: 1,
          supersetGroup: 1,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("superset-1-set-1-notes"));

    // Title shows "Superset Set 1" — cosmetic per legacy.
    expect(getByText("Superset Set 1")).toBeTruthy();

    fireEvent.changeText(
      await findByTestId("exercise-notes-input"),
      "elbows in",
    );
    fireEvent.press(await findByTestId("exercise-notes-save"));

    await waitFor(() => {
      const cached = storage.getActiveSession("user-1");
      // Notes saved to BOTH peers (legacy stores per-superset-group).
      expect(cached?.exercises[0].notes).toBe("elbows in");
      expect(cached?.exercises[1].notes).toBe("elbows in");
    });
  });

  it("Add Exercise to Superset routes to the single-select AddExerciseToSupersetPopover (NOT the multi-select AddExercisePopover)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-A",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: 7,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
        {
          id: "se-B",
          sessionId: "local-1",
          exerciseId: "ex-row",
          exerciseName: "Row",
          sortOrder: 1,
          supersetGroup: 7,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId, queryByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("superset-7-add-exercise"));
    // The session screen stays mounted, and the *superset* popover is
    // the one that opened — not AddExercisePopover (whose close button
    // uses `close-button`). Two-popover routing must not let both
    // surface at once.
    expect(await findByTestId("active-session-screen")).toBeTruthy();
    expect(await findByTestId("superset-picker-close")).toBeTruthy();
    expect(queryByTestId("close-button")).toBeNull();
  });

  it("plain Add Exercise (non-superset) routes to AddExercisePopover, NOT the superset popover", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Push Day",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-A",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });

    const { findByTestId, queryByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    fireEvent.press(await findByTestId("active-session-add-exercise"));
    expect(await findByTestId("close-button")).toBeTruthy();
    expect(queryByTestId("superset-picker-close")).toBeNull();
  });

  it("multi-select picker's Superset CTA groups every picked row under a fresh supersetGroup (regression for the bug where it delegated to plain add)", async () => {
    // Surfaces Brad's device complaint: tapping "Superset" on the
    // multi-select picker used to add the rows with `supersetGroup:
    // null`, so the new exercises landed as independent rows in the
    // session — never grouped into a superset.
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-warmup",
          exerciseName: "Warmup",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });
    // Seed two library exercises so the picker has rows to pick.
    storage.cacheExercises([
      {
        id: "ex-bench",
        name: "Bench Press",
        description: null,
        instructions: null,
        category: "strength",
        difficulty: "intermediate",
        primaryMuscleGroups: [],
        secondaryMuscleGroups: [],
        equipment: [],
        primaryMuscleGroupLabels: [],
        secondaryMuscleGroupLabels: [],
        equipmentLabels: [],
        videoUrl: null,
        thumbnailUrl: null,
        isCustom: false,
        createdBy: null,
      },
      {
        id: "ex-row",
        name: "Bent-Over Row",
        description: null,
        instructions: null,
        category: "strength",
        difficulty: "intermediate",
        primaryMuscleGroups: [],
        secondaryMuscleGroups: [],
        equipment: [],
        primaryMuscleGroupLabels: [],
        secondaryMuscleGroupLabels: [],
        equipmentLabels: [],
        videoUrl: null,
        thumbnailUrl: null,
        isCustom: false,
        createdBy: null,
      },
    ]);

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    // Open the multi-select picker.
    fireEvent.press(await findByTestId("active-session-add-exercise"));
    // Select two rows.
    fireEvent.press(await findByTestId("exercise-row-ex-bench"));
    fireEvent.press(await findByTestId("exercise-row-ex-row"));
    // Hit "Superset" (NOT "Add").
    fireEvent.press(await findByTestId("add-superset-button"));

    // Both picked rows should now exist on the session with a shared
    // supersetGroup. With no pre-existing groups, the allocator starts
    // at 1.
    const cached = storage.getActiveSession("user-1");
    const added = cached?.exercises.filter((ex) =>
      ["ex-bench", "ex-row"].includes(ex.exerciseId),
    );
    expect(added).toHaveLength(2);
    expect(added?.[0].supersetGroup).toBe(1);
    expect(added?.[1].supersetGroup).toBe(1);
  });

  it("renders the empty-state Add CTA when the session has no exercises", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [],
    });

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    expect(await findByTestId("active-session-empty")).toBeTruthy();
    fireEvent.press(await findByTestId("active-session-empty-add"));
    // Picker opens — the screen still mounts.
    expect(await findByTestId("active-session-screen")).toBeTruthy();
  });

  it.each([false, true])(
    "hydrates only the active owner's non-skipped exercises (skipped=%s) without gating the workout",
    async (skipped) => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const workout = buildWorkout();
      storage.cacheWorkoutDetail("user-1", workout);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
      if (skipped)
        storage.cacheActiveSession("user-1", {
          id: "local-skipped",
          userId: "user-1",
          workoutId: workout.id,
          name: workout.name,
          status: "in_progress",
          startedAt: "2026-10-05T10:00:00Z",
          completedAt: null,
          notes: null,
          exercises: workout.exercises.map((exercise, index) => ({
            id: exercise.id,
            sessionId: "local-skipped",
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.exercise?.name ?? exercise.exerciseId,
            sortOrder: index,
            supersetGroup: null,
            isSubstituted: false,
            originalExerciseId: null,
            notes: null,
            sets: [],
            skipped: index === 0,
          })),
        });
      const adapters = makeAdapters(api, storage);
      adapters.netInfo = {
        isConnected: jest.fn(async () => true),
        subscribe: jest.fn(() => () => {}),
      };
      const snapshot = {
        phase: "hosting" as const,
        role: "host" as const,
        members: [],
        pending: [],
      };
      adapters.togetherLobby = {
        getSnapshot: () => snapshot,
        subscribe: () => () => {},
        host: jest.fn(),
        browse: jest.fn(),
        selectDiscovered: jest.fn(),
        selectInvite: jest.fn(),
        join: jest.fn(),
        approve: jest.fn(),
        decline: jest.fn(),
        reconnect: jest.fn(),
        cancel: jest.fn(async () => {}),
        setOnline: jest.fn(),
        setActive: jest.fn(),
        setAccount: jest.fn(),
        dispose: jest.fn(),
        invalidateAuthorization: jest.fn(),
      };
      let finish!: (
        value: Awaited<ReturnType<typeof api.getRecentSets>>,
      ) => void;
      const request = jest.spyOn(api, "getRecentSets").mockImplementation(
        () =>
          new Promise((r) => {
            finish = r;
          }),
      );
      storage.cacheProfilePage("user-1", {
        ...PROFILE_PAGE_FIXTURE,
        profile: {
          ...PROFILE_PAGE_FIXTURE.profile,
          fullName: "Mia Osei",
          avatarUrl: "https://x.test/m.jpg",
        },
      });
      mockUseLocalSearchParams.mockReturnValue({ workoutId: "w-1" });
      const r = renderWithTheme(
        withAdapters(adapters, <ActiveSessionContainer />),
      );
      expect(await r.findByTestId("active-session-screen")).toBeTruthy();
      // Your own Together seat is your profile's name and photo (PER-256).
      expect(r.UNSAFE_getByType(TogetherLobbyContainer).props).toMatchObject({
        displayName: "Mia Osei",
        avatarUrl: "https://x.test/m.jpg",
      });
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith({
          exerciseIds: skipped ? ["ex-row"] : ["ex-bench", "ex-row"],
          before: storage.getActiveSession("user-1")!.startedAt,
        }),
      );
      expect(storage.hasAnyRecentSets("user-1")).toBe(false);
      await act(async () =>
        finish(
          ok([
            {
              exerciseId: skipped ? "ex-row" : "ex-bench",
              setNumber: 1,
              weightKg: 60,
              reps: 8,
              recordedAt: "2026-01-01T00:00:00Z",
            },
          ]),
        ),
      );
      const expectedExercise = skipped ? "ex-row" : "ex-bench";
      expect(
        storage.getRecentSetsByExercise("user-1", ["ex-bench", "ex-row"]),
      ).toEqual({
        [expectedExercise]: { 1: { weightKg: 60, reps: 8 } },
      });
      expect(storage.hasAnyRecentSets("other")).toBe(false);
      r.unmount();
    },
  );

  it("shows PREV hints when the recent-sets backfill lands AFTER the screen has mounted (change-bus reactivity)", async () => {
    // Regression for the fresh-install "Previous" bug: the server backfill
    // (`hydrateRecentSetsCommand`) upserts `recent_sets` asynchronously, after
    // the active-session screen has already mounted and read an EMPTY cache.
    // The read must re-run when that write lands via the change bus — otherwise
    // the whole first post-install workout shows blank hints even though the
    // history is safe on the server. Without the `recentSetsRevision` dep on
    // the `previousSetsByExercise` memo, the chip below never appears.
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-1",
      userId: "user-1",
      workoutId: null,
      name: "Quick Workout",
      status: "in_progress",
      startedAt: "2026-05-05T10:00:00.000Z",
      completedAt: null,
      notes: null,
      exercises: [
        {
          id: "se-1",
          sessionId: "local-1",
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "set-1",
              sessionExerciseId: "se-1",
              setNumber: 1,
              weightKg: null,
              reps: null,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });

    const { findByTestId, findByText, queryByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <ActiveSessionContainer />),
    );

    // Screen mounts with an empty recent-sets cache → em-dash, no fill chip.
    expect(await findByTestId("active-session-screen")).toBeTruthy();
    expect(queryByTestId("set-logger-fill-previous")).toBeNull();

    // The backfill lands: write recent_sets, then tick the change bus for that
    // table (the in-memory fake requires explicit `emitChange`; the real
    // adapter's SQLite update hook does this automatically).
    act(() => {
      storage.upsertRecentSets("user-1", [
        {
          exerciseId: "ex-bench",
          setNumber: 1,
          weightKg: 60,
          reps: 8,
          recordedAt: "2026-08-07T14:25:28.838Z",
        },
      ]);
      storage.emitChange("recent_sets");
    });

    const chip = await findByTestId("set-logger-fill-previous");
    expect(chip).toBeTruthy();
    expect(await findByText("8 reps • 60 kg")).toBeTruthy();
  });
});

describe("Together active workout integration", () => {
  it.each(["cloud", "offline"] as const)(
    "keeps the normal empty-set completion guard for %s after paid access ends",
    async (transport) => {
      mockTogetherGate.allowed = false;
      mockTogetherGate.state = "locked";
      jest.clearAllMocks();
      mockUseLocalSearchParams.mockReturnValue({});
      useActiveWorkout.setState({ active: null, expanded: false });
      const storage = new InMemoryStorageAdapter();
      storage.cacheActiveSession("user-1", {
        id: "together-local",
        userId: "user-1",
        workoutId: null,
        name: "Together",
        status: "in_progress",
        startedAt: "2026-10-05T09:00:00Z",
        completedAt: null,
        notes: null,
        together: {
          sessionId: "shared",
          executionId: "own",
          ...(transport === "cloud" ? { transport: "cloud" as const } : {}),
        },
        exercises: [
          {
            id: "e",
            sessionId: "together-local",
            exerciseId: "ex-bench",
            exerciseName: "Bench Press",
            sortOrder: 0,
            supersetGroup: null,
            isSubstituted: false,
            originalExerciseId: null,
            notes: null,
            sets: [],
          },
        ],
      });
      const r = renderWithTheme(
        withAdapters(
          makeAdapters(new InMemoryApiAdapter(), storage),
          <ActiveSessionContainer />,
        ),
      );
      await r.findByTestId("active-session-screen");
      const presenter = () => r.UNSAFE_getByType(ActiveSessionPresenter).props;
      expect(presenter().onSkipExercise).toBeUndefined();
      const alert = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const save = jest.spyOn(storage, "cacheActiveSession");
      save.mockImplementationOnce(() => {
        throw new Error("disk full");
      });
      void act(() => presenter().onStartRest("e"));
      expect(storage.getActiveSession("user-1")!.restEndsAt).toBeUndefined();
      void act(() => presenter().onStartRest("e"));
      expect(
        Date.parse(storage.getActiveSession("user-1")!.restEndsAt!),
      ).toBeGreaterThan(Date.now());
      save.mockImplementationOnce(() => {
        throw new Error("disk full");
      });
      void act(() => presenter().restTimer.onDismiss());
      expect(storage.getActiveSession("user-1")!.restEndsAt).not.toBeNull();
      void act(() => presenter().restTimer.onSkip());
      save.mockRestore();
      alert.mockRestore();
      expect(storage.getActiveSession("user-1")!.restEndsAt).toBeNull();
      fireEvent.press(r.getByTestId("active-session-finish"));
      expect(mockRouterPush).not.toHaveBeenCalled();
      expect(storage.getPendingMutations()).toHaveLength(0);
      r.unmount();
    },
  );
});

describe("Together finish scope", () => {
  async function setupFinish(host = true, sharingActive = true) {
    jest.clearAllMocks();
    mockUseLocalSearchParams.mockReturnValue({});
    useActiveWorkout.setState({ active: null, expanded: false });
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", {
      id: "local-finish",
      userId: "user-1",
      workoutId: null,
      name: "Together",
      status: "in_progress",
      startedAt: "2026-10-07T09:00:00Z",
      completedAt: null,
      notes: null,
      together: {
        sessionId: "shared-finish",
        executionId: "own",
        transport: "cloud",
      },
      exercises: [
        {
          id: "e",
          sessionId: "local-finish",
          exerciseId: "ex-bench",
          exerciseName: "Bench",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "s",
              sessionExerciseId: "e",
              setNumber: 1,
              weightKg: 20,
              reps: 10,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    });
    const snapshot = {
      sessionId: "shared-finish",
      state: "active",
      sharingActive,
      hostId: host ? "user-1" : "other",
      participants: [],
    };
    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    adapters.togetherCloud = {
      getSnapshot: () => ({ snapshot }),
      subscribe: () => () => {},
    } as never;
    const r = renderWithTheme(
      withAdapters(adapters, <ActiveSessionContainer />),
    );
    fireEvent.press(await r.findByTestId("active-session-finish"));
    return { r, storage, snapshot };
  }
  it.each(["all", "own"])(
    "offers host the %s choice before rating without closing sharing",
    async (choice) => {
      const { r, storage } = await setupFinish();
      expect(mockRouterPush).not.toHaveBeenCalled();
      // Canvas row 3b: two choices and nothing else.
      expect(r.getByText("Finish workout?")).toBeTruthy();
      expect(r.queryByText("Discard without saving")).toBeNull();
      expect(r.queryByText("Keep training")).toBeNull();
      fireEvent.press(r.getByTestId(`together-finish-${choice}`));
      expect(mockRouterPush).toHaveBeenCalledWith({
        pathname: "/(app)/session/rate",
        params: {
          mode: choice === "all" ? "finish_all" : "save_own",
          localSessionId: "local-finish",
        },
      });
      expect(storage.getActiveSession("user-1")?.status).toBe("in_progress");
      r.unmount();
    },
  );
  it.each([
    [false, true],
    [true, false],
  ])(
    "only rates own result for guest or inactive sharing (%s,%s)",
    async (host, active) => {
      const { r } = await setupFinish(host, active);
      expect(mockRouterPush).toHaveBeenCalledWith({
        pathname: "/(app)/session/rate",
        params: { mode: "save_own", localSessionId: "local-finish" },
      });
      r.unmount();
    },
  );
  it("rechecks host authority when selecting finish for all", async () => {
    const { r, snapshot } = await setupFinish();
    snapshot.hostId = "other";
    mockTogetherFinishStop.mockClear();
    fireEvent.press(r.getByTestId("together-finish-all"));
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(mockTogetherFinishStop).toHaveBeenCalledWith(
      "finish-all-not-allowed",
      {
        mode: "finish_all",
        transport: "cloud",
        togetherSessionId: "shared-finish",
      },
    );
    r.unmount();
  });
  it("does not finish a replacement workout from an old choice", async () => {
    const { r, storage } = await setupFinish();
    storage.cacheActiveSession("user-1", {
      ...storage.getActiveSession("user-1")!,
      id: "replacement",
    });
    mockTogetherFinishStop.mockClear();
    fireEvent.press(r.getByTestId("together-finish-own"));
    expect(mockRouterPush).not.toHaveBeenCalled();
    // The screen shows nothing for this, so the report is the only trace.
    expect(mockTogetherFinishStop).toHaveBeenCalledWith(
      "choice-not-current",
      expect.objectContaining({
        mode: "save_own",
        hadChoice: true,
        sameAccount: true,
      }),
    );
    r.unmount();
  });
});

describe("one phone (PER-254)", () => {
  afterEach(() => useOnePhoneSessionStore.getState().reset());
  it("shows the partners on the workout screen, keeps Finish for everyone, and drops their sets with the workout", async () => {
    // Access ended mid-workout: what's being logged stays on screen.
    mockTogetherGate.allowed = false;
    const own = ownSession({ userId: "user-1" });
    const storage = new InMemoryStorageAdapter();
    storage.cacheActiveSession("user-1", own);
    const store = useOnePhoneSessionStore.getState();
    await store.load("user-1");
    await store.begin(
      "user-1",
      startOnePhone(own, [{ ...jo, sharesPrevious: false }], mintUuid),
    );
    const adapters = makeAdapters(new InMemoryApiAdapter(), storage);
    adapters.netInfo = {
      isConnected: jest.fn(async () => true),
      subscribe: jest.fn(() => () => {}),
    };
    mockUseLocalSearchParams.mockReturnValue({});
    const r = renderWithTheme(
      withAdapters(adapters, <ActiveSessionContainer />),
    );
    expect(await r.findByText("One phone · 2 people")).toBeTruthy();
    fireEvent.press(r.getByRole("tab", { name: "Show Jo Hart’s workout" }));
    expect(r.getByTestId("active-session-partner-list")).toBeTruthy();
    expect(r.getByTestId("active-session-finish")).toBeTruthy();
    fireEvent.press(r.getByTestId("session-end"));
    fireEvent.press(await r.findByTestId("end-confirm-dialog-end"));
    await waitFor(() =>
      expect(useOnePhoneSessionStore.getState().live).toBeNull(),
    );
    r.unmount();
    mockTogetherGate.allowed = true;
  });
});

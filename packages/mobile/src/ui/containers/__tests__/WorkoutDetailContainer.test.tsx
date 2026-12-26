import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { StyleSheet } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { noteSessionSynced } from "@/domain/services/programmeOrder.service";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { WorkoutSession } from "@/domain/models/session";
import type { TogetherLobbyPort } from "@/domain/ports/togetherLobby.port";
import type { Workout } from "@/domain/models/workout";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useLoadoutFlow } from "@/state/loadout-flow";
import { WorkoutDetailPresenter } from "@/ui/presenters/WorkoutDetailPresenter";
import { WorkoutDetailContainer } from "@/ui/containers/WorkoutDetailContainer";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { settle } from "../../../../__tests__/settle";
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

const mockTogetherGate = {
  allowed: true,
  state: "allowed" as "allowed" | "locked" | "pending" | "unavailable",
  onUpgrade: jest.fn(),
  retry: jest.fn(),
};
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => mockTogetherGate,
}));
beforeEach(() => {
  mockTogetherGate.allowed = true;
  mockTogetherGate.state = "allowed";
  mockTogetherGate.onUpgrade.mockClear();
  mockTogetherGate.retry.mockClear();
});

const buildWorkout = (overrides: Partial<Workout> = {}): Workout => ({
  id: overrides.id ?? "w-1",
  name: overrides.name ?? "Push Day",
  description: overrides.description ?? "Heavy chest session",
  createdBy: "user-1",
  visibility: "private",
  estimatedDurationMinutes: 60,
  exercises: overrides.exercises ?? [
    {
      id: "we-1",
      exerciseId: "ex-bench",
      sortOrder: 1,
      supersetGroup: null,
      targetSets: 4,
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
  ],
  createdAt: "2026-04-28T00:00:00Z",
  updatedAt: "2026-04-28T00:00:00Z",
  showInOwnerLibrary: overrides.showInOwnerLibrary ?? true,
  ...overrides,
});

function togetherLobby(): TogetherLobbyPort {
  return {
    getSnapshot: () => ({ phase: "idle", members: [], pending: [] }),
    subscribe: () => () => {},
    host: jest.fn(),
    browse: jest.fn(),
    selectDiscovered: jest.fn(),
    selectInvite: jest.fn(),
    join: jest.fn(),
    approve: jest.fn(),
    decline: jest.fn(),
    reconnect: jest.fn(),
    cancel: jest.fn(),
    invalidateAuthorization: jest.fn(),
    setOnline: jest.fn(),
    setActive: jest.fn(),
    setAccount: jest.fn(),
    dispose: jest.fn(),
  };
}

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
  return {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

/**
 * The container reads `useLoadoutGate` (spec-21 T-2.2), which is React Query
 * backed, so every render needs a client. Retries are off so a deliberately
 * failing adapter call resolves once instead of stalling the test.
 */
function withAdapters(adapters: Adapters, ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>
    </QueryClientProvider>
  );
}

const mockRouterBack = jest.fn();
const mockRouterPush = jest.fn();
const mockUseLocalSearchParams = jest.fn(
  () => ({ id: "w-1" }) as Record<string, string>,
);
const mockRedirect = jest.fn((_props: { href: string }) => null);
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    push: (...args: unknown[]) => mockRouterPush(...args),
  },
  useLocalSearchParams: () => mockUseLocalSearchParams(),
  Redirect: (props: { href: string }) => mockRedirect(props),
}));

describe("WorkoutDetailContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLocalSearchParams.mockReturnValue({ id: "w-1" });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders cached workout name + exercise rows", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", buildWorkout());

    const { findByText, findAllByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    // v3 renders the name in both the header AND the hero (prototype-faithful).
    expect((await findAllByText("Push Day")).length).toBeGreaterThanOrEqual(1);
    expect(await findByText("Bench Press")).toBeTruthy();
    expect(await findByText("Heavy chest session")).toBeTruthy();
  });

  it("back button calls router.back", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", buildWorkout());

    const { getByTestId, findByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    await findByText("Bench Press");
    fireEvent.press(getByTestId("workout-detail-back"));
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
    await settle();
  });

  it("tapping an exercise pushes the exercise detail route", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", buildWorkout());

    const { getByTestId, findByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    await findByText("Bench Press");
    fireEvent.press(getByTestId("workout-detail-exercise-ex-bench"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/exercises/ex-bench");
    await settle();
  });

  it.each([false, true])(
    "Together setup preserves existing personal workout=%s until explicit continuation",
    async (existing) => {
      const api = new InMemoryApiAdapter();
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
      const storage = new InMemoryStorageAdapter();
      storage.cacheWorkoutDetail("user-1", buildWorkout());
      const active: WorkoutSession | null = existing
        ? {
            id: "local-kept",
            userId: "user-1",
            workoutId: "other-template",
            name: "Evening Squats",
            status: "in_progress",
            startedAt: "2026-10-05T12:00:00Z",
            completedAt: null,
            notes: "Keep my work",
            exercises: [
              {
                id: "se-kept",
                sessionId: "local-kept",
                exerciseId: "squat",
                exerciseName: "Squat",
                sortOrder: 0,
                supersetGroup: null,
                isSubstituted: false,
                originalExerciseId: null,
                notes: null,
                sets: [
                  {
                    id: "set-kept",
                    sessionExerciseId: "se-kept",
                    setNumber: 1,
                    weightKg: 80,
                    reps: 8,
                    rpe: null,
                    durationSeconds: null,
                    distanceMeters: null,
                    isCompleted: true,
                    completedAt: "2026-10-05T12:02:00Z",
                  },
                ],
              },
            ],
          }
        : null;
      if (active) storage.cacheActiveSession("user-1", active);
      const adapters = makeAdapters(api, storage);
      adapters.togetherLobby = togetherLobby();
      const r = renderWithTheme(
        withAdapters(adapters, <WorkoutDetailContainer />),
      );
      await r.findByText("Bench Press");
      // PER-60: the row opens Start a shared session with this workout selected;
      // nothing is created or replaced here, whether or not a workout is open.
      // PER-261: the strip is flat here; the lobby's copy keeps its box.
      expect(
        StyleSheet.flatten(r.getByTestId("together-workout-strip").props.style)
          .backgroundColor,
      ).toBeUndefined();
      fireEvent.press(r.getByTestId("together-start"));
      expect(mockRouterPush).toHaveBeenCalledWith(
        "/(app)/together/start?workoutId=w-1",
      );
      expect(storage.getActiveSession("user-1")).toEqual(active);
      await settle();
    },
  );

  it("refuses a Together start callback while the account is signed out", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const adapters = makeAdapters(api, storage);
    adapters.togetherLobby = togetherLobby();
    jest.mocked(adapters.auth.getSession).mockResolvedValue(ok(null));
    jest
      .mocked(adapters.auth.onAuthStateChange)
      .mockImplementation((listener) => {
        listener(null, "SIGNED_OUT");
        return () => {};
      });
    const r = renderWithTheme(
      withAdapters(adapters, <WorkoutDetailContainer />),
    );
    await act(async () => {});
    // Exercise the container's action boundary even if a late UI event arrives
    // while auth is unresolved/signed out; the visible detail is loading.
    await act(async () => {
      await r
        .UNSAFE_getByType(WorkoutDetailPresenter)
        .props.onStartWorkout("w-1", "invite-only");
    });
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(adapters.togetherLobby.host).not.toHaveBeenCalled();
    expect(storage.getActiveSession("user-1")).toBeNull();
    await settle();
  });

  it("Start Workout opens the active-session modal seeded from the workout id (M3)", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", buildWorkout());

    const { getByTestId, findByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    await findByText("Bench Press");
    fireEvent.press(getByTestId("workout-detail-start"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/session?workoutId=w-1");
    await settle();
  });

  it("routes to the workout-limit-locked screen instead of starting a session when the caller is over the free workout-total limit", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
    api.mySubscription = {
      subscriptionId: null,
      tierName: "free",
      paymentStatus: "active",
      billingCycle: null,
      startsAt: "2026-01-01T00:00:00Z",
      expiresAt: null,
      cancelledAt: null,
      trialEndsAt: null,
      externalSubscriptionId: null,
      tierDisplayName: "Free",
      tierDescription: null,
      workoutLimit: 3,
      aiAccess: false,
      aiWorkoutLimit: 0,
      gymBuddyAccess: false,
      trainerClientLimit: null,
      isTrainerTier: false,
      role: "user",
      hasUsedUserTrial: false,
      hasUsedTrainerTrial: false,
      isEligibleForUserTrial: true,
      isEligibleForTrainerTrial: true,
      scheduledChange: null,
    };
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", buildWorkout());
    // Over the free limit — 4 total workouts, cap is 3 (from mySubscription
    // above). `useWorkoutTotalCapGate` reads this count, NOT the quota's own
    // `limit` field (which is unreliable for a genuinely-free user — see the
    // hook's docstring).
    storage.cacheWorkoutsList(
      "user-1",
      "mine",
      [
        buildWorkout({ id: "w-1" }),
        buildWorkout({ id: "w-2" }),
        buildWorkout({ id: "w-3" }),
        buildWorkout({ id: "w-4" }),
      ],
      { used: 4, limit: 3 },
    );
    // `assigned` / `default` also need a cache entry — a missing entry
    // reads as "stale" (`isWorkoutsListStale(null) === true`), which
    // triggers `useWorkouts()`'s one-shot auto-refresh and overwrites ALL
    // THREE sections (including `mine`'s seeded quota above) with the
    // in-memory adapter's default `getWorkouts()` response.
    storage.cacheWorkoutsList("user-1", "assigned", [], null);
    storage.cacheWorkoutsList("user-1", "default", [], null);

    const adapters = makeAdapters(api, storage);
    adapters.togetherLobby = togetherLobby();
    const { getByTestId, findByText } = renderWithTheme(
      withAdapters(adapters, <WorkoutDetailContainer />),
    );
    await findByText("Bench Press");
    // The subscription query settles asynchronously; re-press inside
    // `waitFor` (rather than a single fire-and-assert) so the test doesn't
    // race the gate's resolution — it presses on every poll until the query
    // has settled and the gate denies.
    await waitFor(() => {
      fireEvent.press(getByTestId("workout-detail-start"));
      expect(mockRouterPush).toHaveBeenCalledWith(
        "/(app)/workout-limit-locked",
      );
    });
    mockRouterPush.mockClear();
    fireEvent.press(getByTestId("together-start"));
    expect(mockRouterPush).toHaveBeenCalledTimes(1);
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/workout-limit-locked");
    expect(storage.getActiveSession("user-1")).toBeNull();
  });

  it("renders the loader on cold start when no cached detail", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getWorkout")
      .mockImplementation(() => new Promise(() => {}));
    const storage = new InMemoryStorageAdapter();

    const { getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    await waitFor(() =>
      expect(getByTestId("workout-detail-loading")).toBeTruthy(),
    );
    await settle();
  });

  it("renders empty placeholder when route param `id` is missing", async () => {
    mockUseLocalSearchParams.mockReturnValue({});
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { queryByText, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    // Header falls back to "Workout" when no name is loaded.
    expect(getByText("Workout")).toBeTruthy();
    // No Bench Press content because the workout id never resolved.
    expect(queryByText("Bench Press")).toBeNull();
    await settle();
  });

  it("renders the error state when fetch fails and no cache exists", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(
      fail({
        kind: "api",
        code: "not_found",
        message: "Workout not found",
      }),
    );
    const storage = new InMemoryStorageAdapter();

    const { findByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    expect(await findByTestId("workout-detail-error")).toBeTruthy();
  });

  describe("Loadout (spec-21 T-2.2 / T-2.8)", () => {
    beforeEach(() => {
      useLoadoutFlow.getState().reset();
      useLoadoutFlow.setState({ rev: 0 });
    });

    async function pressReadyLoadoutCard(
      findByTestId: ReturnType<typeof renderWithTheme>["findByTestId"],
    ) {
      const card = await findByTestId("loadout-entry-card");
      await waitFor(() =>
        expect(card.props.accessibilityState?.disabled).toBe(false),
      );
      fireEvent.press(card);
    }

    function subscription(tierName: "free" | "premium_plus") {
      return {
        subscriptionId: "sub-1",
        tierName,
        paymentStatus: "active",
        billingCycle: "monthly",
        startsAt: "2026-07-01T00:00:00Z",
        expiresAt: null,
        cancelledAt: null,
        trialEndsAt: null,
        externalSubscriptionId: null,
        tierDisplayName: tierName,
        tierDescription: null,
        workoutLimit: null,
        aiAccess: true,
        aiWorkoutLimit: 0,
        gymBuddyAccess: false,
        trainerClientLimit: null,
        isTrainerTier: false,
        role: "user" as const,
        hasUsedUserTrial: false,
        hasUsedTrainerTrial: false,
        isEligibleForUserTrial: true,
        isEligibleForTrainerTrial: true,
        scheduledChange: null,
      };
    }

    function seedOwnedWorkout(
      api: InMemoryApiAdapter,
      storage: InMemoryStorageAdapter,
      tierName: "free" | "premium_plus" = "free",
    ) {
      const workout = buildWorkout();
      storage.cacheWorkoutDetail("user-1", workout);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
      // ⚠ Always seeded. With no subscription the gate never RESOLVES, and the
      // card correctly renders neither locked nor unlocked — so a test that
      // omits this is asserting against the pending state by accident.
      api.mySubscription = subscription(tierName) as never;
      return workout;
    }

    it("renders the locked entry card for a user without Premium+", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      const { findByText } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      expect(
        await findByText(
          "Unlock to re-map this workout to whatever kit you have",
        ),
      ).toBeTruthy();
    });

    it("shows NEITHER state, and does nothing on tap, until the subscription resolves", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const workout = buildWorkout();
      storage.cacheWorkoutDetail("user-1", workout);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
      // Never resolves — the cold-start window.
      jest
        .spyOn(api, "getMySubscription")
        .mockReturnValue(new Promise(() => {}));

      const { findByTestId, queryByText } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      const card = await findByTestId("loadout-entry-card");
      // ⚠ A padlock here is shown to PAYING Premium+ users on every cold start,
      // because the verdict denies an unresolved subscription by design.
      expect(
        queryByText("Unlock to re-map this workout to whatever kit you have"),
      ).toBeNull();
      expect(card.props.accessibilityState.disabled).toBe(true);

      fireEvent.press(card);
      // And tapping must not sell the feature to someone who may already own it.
      expect(useLoadoutFlow.getState().upsellOpen).toBe(false);
      expect(useLoadoutFlow.getState().step).toBeNull();
      await settle();
    });

    it("opens the UPSELL — not the flow — when the user isn't entitled", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      const { findByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await pressReadyLoadoutCard(findByTestId);

      // design § 5.2 makes this a conversion surface with no taster behind it,
      // so a dead tap throws away the only pitch the feature gets.
      expect(useLoadoutFlow.getState().upsellOpen).toBe(true);
      expect(useLoadoutFlow.getState().step).toBeNull();
      expect(mockRouterPush).not.toHaveBeenCalledWith("/(app)/loadout");
    });

    /**
     * ⚠ The sheet is mounted in THIS screen's tree, not at the layout root, and
     * these tests live here for the same reason. This screen is
     * the workout-detail tree; a sibling mounted elsewhere can render behind it,
     * would make the locked card — the FREE user's only path into the feature —
     * appear to do nothing.
     */
    it("renders the upsell sheet inside its owning workout screen", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      const { findByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await pressReadyLoadoutCard(findByTestId);
      expect(await findByTestId("loadout-upsell-sheet")).toBeTruthy();
    });

    it("shows no price at all when the catalog has none (premium_plus is inactive pre-launch)", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      const { findByTestId, queryByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await pressReadyLoadoutCard(findByTestId);
      await findByTestId("loadout-upsell-sheet");

      // Never a literal. The prototype's £19.99 is retired and the real figure is
      // £29.99 in the catalog — a hardcoded fallback is exactly that drift.
      expect(queryByTestId("loadout-upsell-price")).toBeNull();
    });

    it("opens the FLOW, seeded with the workout, for an entitled user", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const workout = seedOwnedWorkout(api, storage, "premium_plus");
      const { findByTestId, getByText } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await waitFor(() =>
        getByText("Re-map this workout to whatever kit you have today"),
      );
      await pressReadyLoadoutCard(findByTestId);

      expect(useLoadoutFlow.getState().step).toBe("collect");
      expect(useLoadoutFlow.getState().workoutId).toBe(workout.id);
      expect(useLoadoutFlow.getState().workoutName).toBe(workout.name);
      expect(useLoadoutFlow.getState().upsellOpen).toBe(false);
      // Both happen: the store carries the workout, the router opens the flow.
      // (Their ORDER is not asserted — both are synchronous in one tick and the
      // route reads the store on mount, so it cannot matter.)
      expect(mockRouterPush).toHaveBeenCalledWith("/(app)/loadout");
    });

    it("lists saved setups and opens one as its own workout", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage, "premium_plus");
      await api.createWorkoutVariation("w-1", {
        name: "Push Day · Hotel gym",
        exercises: [{ exerciseId: "ex-bench", sortOrder: 1 }],
      });
      const { findByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      fireEvent.press(await findByTestId("loadout-variation-variation-1"));
      // A variation IS a workout, so it opens on this same screen.
      expect(mockRouterPush).toHaveBeenCalledWith(
        "/(app)/workouts/variation-1",
      );
    });

    it("re-adapts a saved setup from its ROOT against the linked gym", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const variation = buildWorkout({
        id: "v-1",
        name: "Push Day · Hotel gym",
        parentWorkoutId: "w-root",
        variationKind: "loadout",
        sourceGymId: "gym-1",
        sourceEquipmentTypeIds: ["eq-dumbbell"],
      });
      api.savedGyms = [
        {
          id: "gym-1",
          name: "Hotel gym",
          equipmentTypeIds: ["eq-dumbbell", "eq-cable"],
          createdAt: null,
          updatedAt: "2026-07-30T10:00:00Z",
        },
      ];
      api.mySubscription = subscription("premium_plus") as never;
      storage.cacheWorkoutDetail("user-1", variation);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(variation));
      mockUseLocalSearchParams.mockReturnValue({ id: "v-1" });

      const { findByTestId, findByText, queryByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await findByText("Re-adapt this setup");
      await findByText(
        "Your gym equipment has changed since this setup was made",
      );
      expect(queryByTestId("loadout-saved-setups")).toBeNull();

      await pressReadyLoadoutCard(findByTestId);

      expect(useLoadoutFlow.getState()).toMatchObject({
        workoutId: "w-root",
        replacementVariationId: "v-1",
        step: "adapting",
        context: {
          kind: "gym",
          gymId: "gym-1",
          gymName: "Hotel gym",
        },
      });
      expect(mockRouterPush).toHaveBeenCalledWith("/(app)/loadout");
    });

    it("derives the hero's muscle pills and equipment eyebrow from the cached library", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      // The workout DTO carries neither, so both come off the exercise cache.
      storage.cacheExercises([
        {
          id: "ex-bench",
          name: "Bench Press",
          description: null,
          instructions: null,
          category: "strength",
          difficulty: "intermediate",
          primaryMuscleGroups: ["chest"],
          secondaryMuscleGroups: [],
          equipment: ["barbell"],
          primaryMuscleGroupLabels: ["Chest"],
          secondaryMuscleGroupLabels: [],
          equipmentLabels: ["Barbell"],
          videoUrl: null,
          thumbnailUrl: null,
          isCustom: false,
          createdBy: null,
        },
      ]);
      const { findByText } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      expect(await findByText("Chest")).toBeTruthy();
      expect(await findByText("BARBELL · WORKOUT")).toBeTruthy();
    });

    it("leaves muscles and equipment out when the library has no names for them", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      storage.cacheExercises([
        {
          id: "ex-bench",
          name: "Bench Press",
          description: null,
          instructions: null,
          category: "strength",
          difficulty: "intermediate",
          primaryMuscleGroups: ["chest"],
          secondaryMuscleGroups: [],
          equipment: ["barbell"],
          videoUrl: null,
          thumbnailUrl: null,
          isCustom: false,
          createdBy: null,
        },
      ]);
      const { findByText, queryByTestId, queryByText } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      expect(await findByText("WORKOUT")).toBeTruthy();
      expect(queryByTestId("workout-detail-muscles")).toBeNull();
      expect(queryByText(/chest$|barbell/i)).toBeNull();
    });

    it("closes the upsell and goes to the plans when Upgrade is pressed", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      const { findByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );
      await pressReadyLoadoutCard(findByTestId);
      mockRouterPush.mockClear();

      fireEvent.press(await findByTestId("loadout-upsell-upgrade"));
      expect(useLoadoutFlow.getState().upsellOpen).toBe(false);
      expect(mockRouterPush).toHaveBeenCalledTimes(1);
      expect(mockRouterPush.mock.calls[0]![0]).toMatch(/subscription|plan/);
    });

    it.each([
      ["a saved setup", "Dumbbell Press", "loadout"],
      ["an ordinary workout", "Bench Press", null],
    ] as const)(
      "after a setup is saved over, %s shows %s",
      async (_name, shown, variationKind) => {
        const api = new InMemoryApiAdapter();
        const storage = new InMemoryStorageAdapter();
        const workout = buildWorkout({ variationKind });
        const saved = {
          ...workout,
          exercises: workout.exercises.map((e) => ({
            ...e,
            exercise: { ...e.exercise!, name: "Dumbbell Press" },
          })),
        };
        api.mySubscription = subscription("premium_plus") as never;
        storage.cacheWorkoutDetail("user-1", workout);
        const get = jest
          .spyOn(api, "getWorkout")
          .mockResolvedValue(ok(workout));
        const { findByText } = renderWithTheme(
          withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
        );
        await findByText("Bench Press");
        await settle();

        // The flow on top replaces the setup, then bumps the revision.
        get.mockResolvedValue(ok(saved));
        act(() => useLoadoutFlow.setState({ rev: 1 }));
        await settle();
        expect(await findByText(shown)).toBeTruthy();
      },
    );

    it("routes the owner's edit button to the editor", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      seedOwnedWorkout(api, storage);
      const { findByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      fireEvent.press(await findByTestId("workout-detail-edit"));
      expect(mockRouterPush).toHaveBeenCalledWith("/(app)/workouts/w-1/edit");
      await settle();
    });

    it("shows Loadout on any readable workout, not only an owned one", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const workout = buildWorkout({ createdBy: "someone-else" });
      storage.cacheWorkoutDetail("user-1", workout);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
      api.mySubscription = subscription("premium_plus") as never;
      const variations = jest.spyOn(api, "getWorkoutVariations");
      const { findByTestId, queryByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await findByTestId("workout-detail-start");
      expect(queryByTestId("loadout-entry-card")).toBeTruthy();
      // The list remains caller-scoped server-side even when the parent belongs
      // to a coach or template author.
      await waitFor(() => expect(variations).toHaveBeenCalledWith(workout.id));
    });

    it("does NOT list variations of a variation — not even on the first render", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const variation = buildWorkout({
        id: "w-1",
        parentWorkoutId: "w-root",
        variationKind: "loadout",
      });
      storage.cacheWorkoutDetail("user-1", variation);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(variation));
      api.mySubscription = subscription("premium_plus") as never;
      const variations = jest.spyOn(api, "getWorkoutVariations");

      const { findByTestId } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );
      await findByTestId("workout-detail-start");

      // `isVariation` is derived from `workout`, which is undefined on mount —
      // so a gate of `!isVariation` alone is TRUE for one render and fires a
      // request whose response is then discarded.
      await waitFor(() => expect(variations).not.toHaveBeenCalled());
    });

    it("redirects a retained adapted workout and fetches no Loadout data after entitlement loss", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const variation = buildWorkout({
        id: "v-locked",
        parentWorkoutId: "w-root",
        variationKind: "loadout",
      });
      storage.cacheWorkoutDetail("user-1", variation);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(variation));
      api.mySubscription = subscription("free") as never;
      const variations = jest.spyOn(api, "getWorkoutVariations");
      const gyms = jest.spyOn(api, "getSavedGyms");
      mockUseLocalSearchParams.mockReturnValue({ id: "v-locked" });

      renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await waitFor(() =>
        expect(mockRedirect).toHaveBeenCalledWith({
          href: "/(app)/workouts/w-root",
        }),
      );
      expect(variations).not.toHaveBeenCalled();
      expect(gyms).not.toHaveBeenCalled();
    });

    it("locks an orphaned Loadout variation by variationKind, not parentWorkoutId", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const orphan = buildWorkout({
        id: "v-orphan",
        parentWorkoutId: null,
        variationKind: "loadout",
      });
      storage.cacheWorkoutDetail("user-1", orphan);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(orphan));
      api.mySubscription = subscription("free") as never;
      mockUseLocalSearchParams.mockReturnValue({ id: "v-orphan" });

      renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      await waitFor(() =>
        expect(mockRedirect).toHaveBeenCalledWith({
          href: "/(app)/(tabs)/train",
        }),
      );
    });

    it("renders only the neutral pending guard for cached Loadout data while entitlement resolves", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      const variation = buildWorkout({
        id: "v-pending",
        name: "Private adapted plan",
        parentWorkoutId: "w-root",
        variationKind: "loadout",
      });
      storage.cacheWorkoutDetail("user-1", variation);
      jest.spyOn(api, "getWorkout").mockResolvedValue(ok(variation));
      jest
        .spyOn(api, "getMySubscription")
        .mockReturnValue(new Promise(() => {}));
      mockUseLocalSearchParams.mockReturnValue({ id: "v-pending" });

      const { findByTestId, queryByText } = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
      );

      expect(await findByTestId("adaptive-suite-route-pending")).toBeTruthy();
      expect(queryByText("Private adapted plan")).toBeNull();
      expect(mockRedirect).not.toHaveBeenCalled();
      await settle();
    });
  });
});

it("offers online partner discovery and explains local joining without a management detour", async () => {
  jest.clearAllMocks();
  mockUseLocalSearchParams.mockReturnValue({ id: "w-1" });
  const api = new InMemoryApiAdapter();
  jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
  const storage = new InMemoryStorageAdapter();
  storage.cacheWorkoutDetail("user-1", buildWorkout());
  const adapters = makeAdapters(api, storage);
  adapters.togetherLobby = togetherLobby();
  adapters.togetherCloud = {} as NonNullable<Adapters["togetherCloud"]>;
  const r = renderWithTheme(withAdapters(adapters, <WorkoutDetailContainer />));
  await r.findByText("Bench Press");
  expect(r.getByText(/Nearby or Online/)).toBeTruthy();
  fireEvent.press(r.getByTestId("together-start"));
  expect(mockRouterPush).toHaveBeenLastCalledWith(
    "/(app)/together/start?workoutId=w-1",
  );
  expect(r.queryByText("Start the session")).toBeNull();
  expect(r.queryByText("Add or manage training partners")).toBeNull();
  expect(storage.getActiveSession("user-1")).toBeNull();
  await settle();
});

it("Nearby off: the Train together row says Online only", async () => {
  mockNearby.enabled = false;
  jest.clearAllMocks();
  mockUseLocalSearchParams.mockReturnValue({ id: "w-1" });
  const api = new InMemoryApiAdapter();
  jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
  const storage = new InMemoryStorageAdapter();
  storage.cacheWorkoutDetail("user-1", buildWorkout());
  const adapters = makeAdapters(api, storage);
  adapters.togetherLobby = togetherLobby();
  adapters.togetherCloud = {} as NonNullable<Adapters["togetherCloud"]>;
  const r = renderWithTheme(withAdapters(adapters, <WorkoutDetailContainer />));
  await r.findByText("Bench Press");
  expect(r.getByText(/Online · up to 4 people/)).toBeTruthy();
  expect(r.queryByText(/Nearby/)).toBeNull();
  fireEvent.press(r.getByTestId("together-start"));
  expect(mockRouterPush).toHaveBeenLastCalledWith(
    "/(app)/together/start?workoutId=w-1",
  );
  await settle();
});

it.each(["locked", "pending", "unavailable"] as const)(
  "hides the Together start for %s access without blocking a personal workout",
  async (state) => {
    mockTogetherGate.allowed = false;
    mockTogetherGate.state = state;
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
    const storage = new InMemoryStorageAdapter();
    storage.cacheWorkoutDetail("user-1", buildWorkout());
    const adapters = makeAdapters(api, storage);
    adapters.togetherLobby = togetherLobby();
    mockUseLocalSearchParams.mockReturnValue({ id: "w-1" });
    mockRouterPush.mockClear();
    const r = renderWithTheme(
      withAdapters(adapters, <WorkoutDetailContainer />),
    );
    await r.findByText("Bench Press");
    expect(r.queryByTestId("together-start")).toBeNull();
    fireEvent.press(r.getByText("Start workout"));
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/session?workoutId=w-1");
    expect(adapters.togetherLobby.host).not.toHaveBeenCalled();
    await settle();
  },
);

it("closes setup and rejects its action when paid access is lost", async () => {
  const api = new InMemoryApiAdapter();
  jest.spyOn(api, "getWorkout").mockResolvedValue(ok(buildWorkout()));
  const storage = new InMemoryStorageAdapter();
  storage.cacheWorkoutDetail("user-1", buildWorkout());
  const adapters = makeAdapters(api, storage);
  adapters.togetherLobby = togetherLobby();
  mockUseLocalSearchParams.mockReturnValue({ id: "w-1" });
  mockRouterPush.mockClear();
  const tree = () => withAdapters(adapters, <WorkoutDetailContainer />);
  const r = renderWithTheme(tree());
  await r.findByText("Bench Press");
  fireEvent.press(r.getByTestId("together-start"));
  expect(mockRouterPush).toHaveBeenCalledWith(
    "/(app)/together/start?workoutId=w-1",
  );
  mockRouterPush.mockClear();
  mockTogetherGate.allowed = false;
  mockTogetherGate.state = "locked";
  r.rerender(tree());
  expect(r.queryByTestId("together-start")).toBeNull();
  expect(mockRouterPush).not.toHaveBeenCalled();
  expect(storage.getActiveSession("user-1")).toBeNull();
});

describe("a workout from a coach (PER-262, C15g, C15h)", () => {
  const COACH = "coach-1";
  const coachChange = {
    coachId: COACH,
    coachName: "Ellie Hart",
    exerciseIds: ["ex-bench"],
  };
  const open = async (
    o: {
      workout?: Partial<Workout>;
      coached?: boolean;
      thread?: "active" | "frozen" | null;
      doneAt?: string;
      from?: string;
    } = {},
  ) => {
    mockUseLocalSearchParams.mockReturnValue({
      id: "w-1",
      ...(o.from ? { from: o.from } : {}),
    });
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const workout = buildWorkout({ createdBy: COACH, ...o.workout });
    jest.spyOn(api, "getWorkout").mockResolvedValue(ok(workout));
    storage.cacheWorkoutDetail("user-1", workout);
    if (o.coached !== false) {
      api.myCoaching = {
        asOf: "2026-11-23T09:00:00Z",
        coaches: [
          {
            relationshipId: "rel-1",
            trainerId: COACH,
            name: "Ellie Hart",
            avatarUrl: null,
            since: null,
            features: {} as never,
            due: { forms: 0 },
            newPlans: 0,
            resources: 0,
          },
        ],
      };
      storage.cacheMyCoaches("user-1", api.myCoaching);
    }
    if (o.thread !== null) {
      storage.cacheChatThreads("user-1", [
        {
          relationshipId: "rel-1",
          channelId: "coach-rel-1",
          otherParty: { id: COACH, name: "Ellie Hart", avatarUrl: null },
          state: o.thread ?? "active",
          lastMessage: null,
          unread: 0,
          otherLastReadAt: null,
        },
      ]);
    }
    if (o.doneAt) {
      storage.saveTrainingLogEntry("user-1", {
        id: "s-1",
        userId: "user-1",
        workoutId: "w-1",
        name: "Push Day",
        status: "completed",
        startedAt: o.doneAt,
        completedAt: o.doneAt,
        exercises: [],
        notes: null,
      });
    }
    const v = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutDetailContainer />),
    );
    await v.findByText("Bench Press");
    await settle();
    return v;
  };

  beforeEach(() => mockRouterPush.mockClear());

  it("asks that coach about it, with the workout ready to send", async () => {
    const v = await open();
    fireEvent.press(v.getByTestId("workout-detail-ask-coach"));
    expect(v.getByText("Ask Ellie about this")).toBeTruthy();
    expect(mockRouterPush).toHaveBeenCalledTimes(1);
    expect(String(mockRouterPush.mock.calls[0]![0])).toMatch(
      /coach-rel-1\?ask=w-1$/,
    );
  });

  it.each([
    ["their own workout", { workout: { createdBy: "user-1" } }],
    ["a coach who no longer coaches them", { coached: false }],
    ["an ended thread", { thread: "frozen" as const }],
    ["no thread yet", { thread: null }],
    ["a workout opened from that chat", { from: "chat" }],
  ])("not for %s", async (_, o) => {
    const v = await open(o);
    expect(v.queryByTestId("workout-detail-ask-coach")).toBeNull();
  });

  it("marks what the coach changed until it has been done", async () => {
    const v = await open({ workout: { coachChange } });
    expect(v.getByText("Changed by Ellie")).toBeTruthy();
    v.unmount();
    const nameless = await open({
      workout: { coachChange: { ...coachChange, coachName: null } },
    });
    expect(nameless.getByText("Changed by your coach")).toBeTruthy();
    nameless.unmount();
    // Done before the change: still marked. Done since this copy was read
    // (no signal to read it again): not.
    const before = await open({
      workout: { coachChange },
      doneAt: "2026-01-01T10:00:00Z",
    });
    expect(before.getByText("Changed by Ellie")).toBeTruthy();
    before.unmount();
    const after = await open({
      workout: { coachChange },
      doneAt: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(after.queryByText("Changed by Ellie")).toBeNull();
    after.unmount();
    // Finished with no signal; this copy was read before the workout synced.
    noteSessionSynced("s-1", {
      at: new Date(Date.now() + 60_000).toISOString(),
    });
    const syncedLate = await open({
      workout: { coachChange },
      doneAt: "2026-01-01T10:00:00Z",
    });
    expect(syncedLate.queryByText("Changed by Ellie")).toBeNull();
  });
});

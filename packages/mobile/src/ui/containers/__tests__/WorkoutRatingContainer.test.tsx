import { fireEvent, waitFor } from "@testing-library/react-native";
import { Alert, AppState } from "react-native";
import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import React from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  togetherRoster,
  TOGETHER_FINISH_REPORT_MS,
  WorkoutRatingContainer,
} from "@/ui/containers/WorkoutRatingContainer";
import { useActiveWorkout } from "@/state/active-workout";
import {
  forgetRoster,
  rememberCloudRoster,
  rememberNearbyRoster,
} from "@/ui/state/togetherRosterSeen";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { settle } from "../../../../__tests__/settle";
import {
  safeAnswer,
  type PopUpButton,
} from "@/ui/components/foundation/popUpQueue";

function makeAdapters(storage: InMemoryStorageAdapter): Adapters {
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
    api: new InMemoryApiAdapter(),
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

let mockParams: {
  localSessionId?: string;
  mode?: string;
  groupFinish?: string;
} = {};
const mockRouterBack = jest.fn();
const mockRouterReplace = jest.fn();
const mockRouterDismissAll = jest.fn();
const mockCaptureTogetherFinishFailure = jest.fn();
const mockCaptureTogetherFinishStop = jest.fn();
jest.mock("@/lib/sentry", () => ({
  ...jest.requireActual("@/lib/sentry"),
  captureTogetherFinishStop: (...args: unknown[]) =>
    mockCaptureTogetherFinishStop(...args),
  captureTogetherFinishFailure: (...args: unknown[]) =>
    mockCaptureTogetherFinishFailure(...args),
}));
jest.mock("expo-router", () => ({
  __esModule: true,
  useLocalSearchParams: () => mockParams,
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
    dismissAll: (...args: unknown[]) => mockRouterDismissAll(...args),
  },
}));

// Submit triggers an inline `processSyncQueue` drain (the
// `useSyncWorker` hook only fires on mount + AppState→active, so
// without this kick the bulk-record POST sits in the queue forever
// while the user is on the Summary screen — bug Brad caught on
// device review of PR #62). Stub global fetch so the drain has
// deterministic behaviour: we mock a successful /sessions/record
// response so the entry transitions to "completed" cleanly.
const mockFetch = jest.fn();
(globalThis as Record<string, unknown>).fetch = mockFetch;

const seed = (storage: InMemoryStorageAdapter) => {
  storage.cacheActiveSession("user-1", {
    id: "local-1",
    userId: "user-1",
    workoutId: "wk-1",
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
};

describe("WorkoutRatingContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    // Default to a successful /sessions/record response so the
    // inline drain marks the queue entry completed. Individual tests
    // that need different behaviour override this.
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: "server-1",
          personalRecords: [],
          workoutsThisMonth: 1,
        },
      }),
    });
  });

  it("renders the rating screen when an in-progress session exists", async () => {
    const storage = new InMemoryStorageAdapter();
    seed(storage);

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    expect(await findByTestId("workout-rating-screen")).toBeTruthy();
  });

  it("Submit fires completeSessionCommand with the rating + notes and replaces with summary", async () => {
    const storage = new InMemoryStorageAdapter();
    seed(storage);

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    fireEvent.press(await findByTestId("workout-rating-7"));
    fireEvent.changeText(
      await findByTestId("workout-rating-notes"),
      "Felt strong on bench",
    );
    fireEvent.press(await findByTestId("workout-rating-submit"));

    // Inline drain fires after Submit; assert the POST went out with
    // the right payload. (Pre-fix, this would have asserted the
    // queue entry shape via `getPendingMutations`; post-fix, the
    // drain consumes the entry and the POST itself is the
    // observable signal.)
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/sessions/record"),
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, init] = mockFetch.mock.calls[0]!;
    const payload = JSON.parse((init as { body: string }).body);
    expect(payload.status).toBe("completed");
    expect(payload.sessionRating).toBe(7);
    expect(payload.difficultyRanking).toBe(7);
    expect(payload.userNotes).toBe("Felt strong on bench");
    // Replace, not push — so the back stack doesn't accumulate
    // /rate → /summary on subsequent finishes.
    expect(mockRouterReplace).toHaveBeenCalledWith({
      pathname: "/(app)/session/summary",
      params: { rating: "7" },
    });
  });

  it("Submit with empty notes sends userNotes=null", async () => {
    const storage = new InMemoryStorageAdapter();
    seed(storage);

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    fireEvent.press(await findByTestId("workout-rating-3"));
    fireEvent.press(await findByTestId("workout-rating-submit"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/sessions/record"),
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, init] = mockFetch.mock.calls[0]!;
    const payload = JSON.parse((init as { body: string }).body);
    expect(payload.sessionRating).toBe(3);
    expect(payload.userNotes).toBeNull();
  });

  it("Submit kicks off an inline sync drain so /sessions/record lands before the Summary screen polls (Brad on-device regression)", async () => {
    // Brad caught this on PR #62 device review: the Workouts Completed
    // tile + subtitle count stayed on the em-dash placeholder
    // because `useSyncWorker` only fires on mount / AppState → active.
    // After Submit, the bulk-record POST was queued but never sent
    // until the user backgrounded + foregrounded the app. Fix: kick
    // an inline drain right after `completeSessionCommand` so the
    // Summary container's 500ms cache poll catches the augmented
    // response within one tick.
    const storage = new InMemoryStorageAdapter();
    seed(storage);

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    fireEvent.press(await findByTestId("workout-rating-5"));
    fireEvent.press(await findByTestId("workout-rating-submit"));

    // Pre-fix this would have failed: fetch was NEVER called from
    // the rating screen — only on the next AppState-active event.
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/sessions/record"),
      expect.objectContaining({ method: "POST" }),
    );

    // End-to-end signal: after the drain completes, the cache slot
    // carries the server response so the Summary screen can render
    // the real `workoutsThisMonth` value instead of em-dash.
    await waitFor(() => {
      expect(storage.getRecordResponse("user-1")).not.toBeNull();
    });
    expect(storage.getRecordResponse("user-1")?.workoutsThisMonth).toBe(1);
  });

  it("Submit doesn't block on the drain — router.replace fires even if the network is unreachable", async () => {
    // Offline-first invariant: tapping Submit must navigate
    // immediately. If the network is down or the server is
    // unreachable, the queue entry stays pending and the Summary
    // screen falls back to local prediction — but the user is NOT
    // held on a spinner.
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    mockFetch.mockRejectedValue(new Error("network down"));

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    fireEvent.press(await findByTestId("workout-rating-5"));
    fireEvent.press(await findByTestId("workout-rating-submit"));

    // Routing must happen even though the fetch failed.
    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith(
        expect.objectContaining({ pathname: "/(app)/session/summary" }),
      );
    });
    // Entry stays in pendingMutations for the next drain attempt.
    expect(
      storage
        .getPendingMutations()
        .some((e) => e.endpoint === "/sessions/record"),
    ).toBe(true);
  });

  it("coach Start-live: routes the flush on-behalf, clears the session, and returns to Client Detail (no summary)", async () => {
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    // Seed the coach on-behalf context onto the pointer (as ActiveSessionContainer
    // does on a coach start).
    useActiveWorkout.getState().start({
      sessionId: "local-1",
      workoutId: "wk-1",
      name: "Push Day",
      startedAt: "2026-05-05T10:00:00.000Z",
      withClient: { id: "client-9", name: "Jordan", initials: "JB" },
      retroactive: false,
    });

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    fireEvent.press(await findByTestId("workout-rating-8"));
    fireEvent.press(await findByTestId("workout-rating-submit"));

    // The flush POSTs to the on-behalf record endpoint, not the self one.
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(
          "/trainers/me/clients/client-9/sessions/record",
        ),
        expect.objectContaining({ method: "POST" }),
      );
    });
    // Coach returns to Client Detail via dismissAll — NOT the athlete summary.
    await waitFor(() => expect(mockRouterDismissAll).toHaveBeenCalled());
    expect(mockRouterReplace).not.toHaveBeenCalled();
    // Local session cleared so no ghost bar lingers.
    expect(storage.getActiveSession("user-1")).toBeNull();

    // Cleanup the shared store so other tests start clean.
    await useActiveWorkout.getState().end();
  });

  it("Back button calls router.back", async () => {
    const storage = new InMemoryStorageAdapter();
    seed(storage);

    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );

    fireEvent.press(await findByTestId("workout-rating-back"));
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when no active session exists (race guard)", async () => {
    const storage = new InMemoryStorageAdapter();
    const { queryByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage)}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );
    expect(queryByTestId("workout-rating-screen")).toBeNull();
    await settle();
  });
});

it("shows the normal rating for Together without automatically entering recovery", async () => {
  jest.clearAllMocks();
  const storage = new InMemoryStorageAdapter();
  seed(storage);
  storage.cacheActiveSession("user-1", {
    ...storage.getActiveSession("user-1")!,
    together: { sessionId: "shared", executionId: "own" },
  });
  const { findByTestId } = renderWithTheme(
    <AdapterProvider adapters={makeAdapters(storage)}>
      <WorkoutRatingContainer />
    </AdapterProvider>,
  );
  expect(await findByTestId("workout-rating-submit")).toBeTruthy();
  expect(mockRouterReplace).not.toHaveBeenCalled();
  expect(storage.getActiveSession("user-1")?.together).toBeTruthy();
  expect(storage.getPendingMutations()).toHaveLength(0);
});

it("Together submit saves its own result, rating and closes the pointer before summary", async () => {
  jest.clearAllMocks();
  const storage = new InMemoryStorageAdapter();
  seed(storage);
  storage.cacheActiveSession("user-1", {
    ...storage.getActiveSession("user-1")!,
    together: { sessionId: "shared", executionId: "own" },
  });
  const adapters = makeAdapters(storage);
  const finish = jest.fn(async () => {
    storage.cacheActiveSession("user-1", {
      ...storage.getActiveSession("user-1")!,
      status: "completed",
    });
    return { status: "saved", historyId: "history" };
  });
  adapters.togetherLobby = {
    getSnapshot: () => ({ phase: "idle", members: [] }),
    workout: {
      status: () => null,
      subscribe: () => () => {},
      review: jest.fn(async () => ({ revision: 4, snapshotToken: "token" })),
      finish,
    },
    cancel: jest.fn(async () => {}),
  } as unknown as NonNullable<Adapters["togetherLobby"]>;
  useActiveWorkout.setState({
    active: {
      sessionId: "local-1",
      workoutId: "wk-1",
      name: "Push",
      startedAt: "2026-05-05T10:00:00Z",
    },
  });
  const end = jest.spyOn(useActiveWorkout.getState(), "end");
  const enqueue = jest.spyOn(storage, "enqueueMutation");
  const r = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <WorkoutRatingContainer />
    </AdapterProvider>,
  );
  fireEvent.press(await r.findByTestId("workout-rating-7"));
  fireEvent.press(r.getByTestId("workout-rating-submit"));
  fireEvent.press(r.getByTestId("workout-rating-submit"));
  await waitFor(() =>
    expect(mockRouterReplace).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: "/(app)/session/summary" }),
    ),
  );
  expect(finish).toHaveBeenCalledTimes(1);
  expect(end).toHaveBeenCalledTimes(1);
  expect(storage.getActiveSession("user-1")).toBeNull();
  expect(useActiveWorkout.getState().active).toBeNull();
  expect(enqueue).toHaveBeenCalledWith(
    expect.objectContaining({
      endpoint: "/sessions/history",
      payload: { sessionRating: 7, userNotes: "" },
    }),
  );
  expect(mockRouterBack).not.toHaveBeenCalled();
  end.mockRestore();
});

it("does not rate a newer active workout from an older Together completion route", async () => {
  jest.clearAllMocks();
  mockParams = { localSessionId: "older", mode: "finish_all" };
  const storage = new InMemoryStorageAdapter();
  seed(storage);
  const r = renderWithTheme(
    <AdapterProvider adapters={makeAdapters(storage)}>
      <WorkoutRatingContainer />
    </AdapterProvider>,
  );
  await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
  expect(r.queryByTestId("workout-rating-submit")).toBeNull();
  expect(storage.getActiveSession("user-1")?.id).toBe("local-1");
  expect(storage.getPendingMutations()).toHaveLength(0);
  // The screen opens and closes again at once; the report says why.
  expect(mockCaptureTogetherFinishStop).toHaveBeenCalledWith(
    "rating-without-workout",
    { mode: "finish_all", hadLocalSessionId: true },
  );
  mockParams = {};
});

it.each(["lan", "cloud"])(
  "shows named %s group context for finish-all without another athlete rating input",
  async (transport) => {
    mockParams = { localSessionId: "local-1", mode: "finish_all" };
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    storage.cacheActiveSession("user-1", {
      ...storage.getActiveSession("user-1")!,
      together: {
        sessionId: "shared",
        executionId: "own",
        ...(transport === "cloud" ? { transport: "cloud" as const } : {}),
      },
    });
    const adapters = makeAdapters(storage);
    adapters.togetherLobby = {
      getSnapshot: () => ({
        members: [
          { userId: "user-1", host: true },
          { userId: "mia", host: false },
        ],
      }),
      shared: { getSnapshot: () => ({ profiles: { mia: "Mia" } }) },
    } as unknown as Adapters["togetherLobby"];
    adapters.togetherCloud = {
      subscribe: () => () => {},
      getSnapshot: () => ({
        snapshot: {
          sessionId: "shared",
          participants: [
            { userId: "user-1" },
            { userId: "mia", displayName: "Mia" },
          ],
        },
      }),
    } as unknown as Adapters["togetherCloud"];
    const r = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );
    expect(await r.findByText("Finishing together")).toBeTruthy();
    expect(r.getByText("Mia")).toBeTruthy();
    expect(r.getByText("Your rating below")).toBeTruthy();
    expect(r.getByText("Rates on their phone")).toBeTruthy();
    expect(r.getAllByTestId("workout-rating-submit")).toHaveLength(1);
    expect(storage.getPendingMutations()).toHaveLength(0);
    mockParams = {};
  },
);

it.each(["lan", "cloud"])(
  "draws the athlete's own %s seat from their profile, still reading You (PER-256)",
  async (transport) => {
    mockParams = { localSessionId: "local-1", mode: "finish_all" };
    const show = async (profile?: {
      fullName: string | null;
      avatarUrl: string | null;
    }) => {
      const storage = new InMemoryStorageAdapter();
      seed(storage);
      if (profile)
        storage.cacheProfilePage("user-1", {
          ...PROFILE_PAGE_FIXTURE,
          profile: {
            ...PROFILE_PAGE_FIXTURE.profile,
            username: null,
            ...profile,
          },
        });
      storage.cacheActiveSession("user-1", {
        ...storage.getActiveSession("user-1")!,
        together: {
          sessionId: "shared",
          executionId: "own",
          ...(transport === "cloud" ? { transport: "cloud" as const } : {}),
        },
      });
      const adapters = makeAdapters(storage);
      adapters.togetherLobby = {
        getSnapshot: () => ({
          members: [{ userId: "user-1", host: true }, { userId: "sam" }],
        }),
        shared: { getSnapshot: () => ({ profiles: { sam: "Sam Lee" } }) },
      } as unknown as Adapters["togetherLobby"];
      adapters.togetherCloud = {
        subscribe: () => () => {},
        getSnapshot: () => ({
          snapshot: {
            sessionId: "shared",
            participants: [
              { userId: "user-1", displayName: null },
              { userId: "sam", displayName: "Sam Lee" },
            ],
          },
        }),
      } as unknown as Adapters["togetherCloud"];
      const r = renderWithTheme(
        <AdapterProvider adapters={adapters}>
          <WorkoutRatingContainer />
        </AdapterProvider>,
      );
      expect(await r.findByText("Finishing together")).toBeTruthy();
      expect(r.getByText("You")).toBeTruthy();
      expect(r.getByText("SL")).toBeTruthy();
      return r;
    };
    const named = await show({ fullName: "Mia Osei", avatarUrl: null });
    expect(named.getByText("MO")).toBeTruthy();
    named.unmount();
    const photo = await show({
      fullName: "Mia Osei",
      avatarUrl: "https://x.test/m.jpg",
    });
    expect(photo.queryByText("MO")).toBeNull();
    fireEvent(photo.getByTestId("image"), "error");
    expect(photo.getByText("MO")).toBeTruthy();
    photo.unmount();
    const neither = await show();
    expect(neither.getByTestId("together-avatar-icon")).toBeTruthy();
    expect(neither.queryByText("Y")).toBeNull();
    mockParams = {};
  },
);

it("replays a persisted finish-all closure after its failed delivery before leaving rating", async () => {
  mockParams = {
    localSessionId: "local-1",
    mode: "finish_all",
    groupFinish: "true",
  };
  const storage = new InMemoryStorageAdapter();
  seed(storage);
  const own = {
    ...storage.getActiveSession("user-1")!,
    together: { sessionId: "shared", executionId: "own" },
  };
  storage.cacheActiveSession("user-1", own);
  const adapters = makeAdapters(storage);
  let sharing = "active";
  const closures: { userId: string; mode: string }[] = [];
  let acknowledge!: () => void;
  const close = jest.fn(async () => {
    if (!closures.length) {
      closures.push({ userId: "user-1", mode: "finish_all" });
      sharing = "local-only";
      throw new Error("delivery failed");
    }
    await new Promise<void>((resolve) => {
      acknowledge = resolve;
    });
  });
  const cancel = jest.fn(async () => {});
  adapters.togetherLobby = {
    getSnapshot: () => ({
      phase: "hosting",
      role: "host",
      members: [{ userId: "user-1", host: true }],
      pending: [],
    }),
    shared: { getSnapshot: () => ({ profiles: {}, closures }), close },
    workout: {
      status: () => ({ sessionId: "shared", sharing }),
      subscribe: () => () => {},
      review: async () => ({ revision: 4, snapshotToken: "token" }),
      finish: async () => {
        storage.cacheActiveSession("user-1", { ...own, status: "completed" });
        return { status: "saved", historyId: "history" };
      },
    },
    cancel,
  } as unknown as Adapters["togetherLobby"];
  const r = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <WorkoutRatingContainer />
    </AdapterProvider>,
  );
  fireEvent.press(await r.findByTestId("workout-rating-submit"));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(
      r.getByTestId("workout-rating-submit").props.accessibilityState?.disabled,
    ).not.toBe(true),
  );
  expect(mockRouterReplace).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
  fireEvent.press(r.getByTestId("workout-rating-submit"));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(2));
  expect(mockRouterReplace).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
  acknowledge();
  await waitFor(() =>
    expect(mockRouterReplace).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: "/(app)/session/summary" }),
    ),
  );
  expect(cancel).toHaveBeenCalledTimes(1);
  r.unmount();
});

describe("Together finish that fails because the workout changed underneath it", () => {
  // Production, 28 Dec 2026: a host pressed Finish for all, nothing was sent
  // to the server and the screen said nothing. The command's own guard throws
  // "workout-changed" exactly when the screen's `isCurrent()` is false, so the
  // error was swallowed and the submit lock was never released.
  const submitThenLoseTheWorkout = async (heldChanges = false) => {
    jest.clearAllMocks();
    mockParams = { localSessionId: "local-1", mode: "finish_all" };
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    const own = {
      ...storage.getActiveSession("user-1")!,
      together: { sessionId: "shared", executionId: "own" },
    };
    storage.cacheActiveSession("user-1", own);
    const adapters = makeAdapters(storage);
    const review = jest.fn(async () => {
      // Another workout becomes this account's latest while the finish runs.
      if (!heldChanges)
        storage.cacheActiveSession("user-1", { ...own, id: "local-2" });
      return {
        revision: 4,
        snapshotToken: "token",
        retainedLocalChanges: heldChanges,
      };
    });
    const finish = jest.fn();
    adapters.togetherLobby = {
      getSnapshot: () => ({
        phase: "hosting",
        role: "host",
        members: [{ userId: "user-1", host: true }],
        pending: [],
      }),
      shared: { getSnapshot: () => ({ profiles: {}, closures: [] }) },
      workout: {
        status: () => ({ sessionId: "shared", sharing: "active" }),
        subscribe: () => () => {},
        review,
        finish,
      },
      cancel: jest.fn(async () => {}),
    } as unknown as Adapters["togetherLobby"];
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const r = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );
    fireEvent.press(await r.findByTestId("workout-rating-submit"));
    await waitFor(() => expect(review).toHaveBeenCalledTimes(1));
    await settle();
    return { r, alert, finish };
  };

  afterEach(() => {
    mockParams = {};
    jest.restoreAllMocks();
  });

  it("keeps OK as the safe answer beside Review changes", async () => {
    const { r, alert } = await submitThenLoseTheWorkout(true);
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls[0]![2]!;
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ["OK", "cancel"],
      ["Review changes", undefined],
    ]);
    // A tap outside presses OK, so it never opens the review by itself.
    expect(safeAnswer(buttons as PopUpButton[])?.text).toBe("OK");
    r.unmount();
  });

  it("tells the athlete instead of failing without a word", async () => {
    const { r, alert, finish } = await submitThenLoseTheWorkout();
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Workout kept on this device",
        "Could not confirm the save. Retry when connected, or go Back to end and discard this workout.",
        expect.anything(),
        expect.any(Object),
      ),
    );
    expect(finish).not.toHaveBeenCalled();
    expect(mockRouterReplace).not.toHaveBeenCalled();
    r.unmount();
  });

  it("reports the failure so the next one can be read", async () => {
    const { r } = await submitThenLoseTheWorkout();
    await waitFor(() =>
      expect(mockCaptureTogetherFinishFailure).toHaveBeenCalledWith(
        expect.objectContaining({ message: "workout-changed" }),
        "finish_all",
      ),
    );
    r.unmount();
  });

  it("leaves the screen, so a dead Submit button is never left behind", async () => {
    const { r } = await submitThenLoseTheWorkout();
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalledTimes(1));
    r.unmount();
  });

  it("stays quiet once the screen has gone", async () => {
    jest.clearAllMocks();
    mockParams = { localSessionId: "local-1", mode: "finish_all" };
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    const own = {
      ...storage.getActiveSession("user-1")!,
      together: { sessionId: "shared", executionId: "own" },
    };
    storage.cacheActiveSession("user-1", own);
    const adapters = makeAdapters(storage);
    let fail!: (error: Error) => void;
    const review = jest.fn(
      () =>
        new Promise<never>((_, reject) => {
          fail = reject;
        }),
    );
    adapters.togetherLobby = {
      getSnapshot: () => ({
        phase: "hosting",
        role: "host",
        members: [{ userId: "user-1", host: true }],
        pending: [],
      }),
      shared: { getSnapshot: () => ({ profiles: {}, closures: [] }) },
      workout: {
        status: () => ({ sessionId: "shared", sharing: "active" }),
        subscribe: () => () => {},
        review,
        finish: jest.fn(),
      },
      cancel: jest.fn(async () => {}),
    } as unknown as Adapters["togetherLobby"];
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const r = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );
    fireEvent.press(await r.findByTestId("workout-rating-submit"));
    await waitFor(() => expect(review).toHaveBeenCalledTimes(1));
    r.unmount();
    fail(new Error("delivery failed"));
    await settle();
    expect(alert).not.toHaveBeenCalled();
    expect(mockRouterBack).not.toHaveBeenCalled();
    // The athlete left a finish that then failed: silent on screen, reported.
    expect(mockCaptureTogetherFinishFailure).toHaveBeenCalledWith(
      expect.objectContaining({ message: "delivery failed" }),
      "finish_all",
    );
  });

  it("does not report the screen simply closing", async () => {
    jest.clearAllMocks();
    mockParams = { localSessionId: "local-1", mode: "finish_all" };
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    storage.cacheActiveSession("user-1", {
      ...storage.getActiveSession("user-1")!,
      together: { sessionId: "shared", executionId: "own" },
    });
    const adapters = makeAdapters(storage);
    let proceed!: (value: { revision: number; snapshotToken: string }) => void;
    const review = jest.fn(
      () =>
        new Promise<{ revision: number; snapshotToken: string }>((resolve) => {
          proceed = resolve;
        }),
    );
    adapters.togetherLobby = {
      getSnapshot: () => ({
        phase: "hosting",
        role: "host",
        members: [{ userId: "user-1", host: true }],
        pending: [],
      }),
      shared: { getSnapshot: () => ({ profiles: {}, closures: [] }) },
      workout: {
        status: () => ({ sessionId: "shared", sharing: "active" }),
        subscribe: () => () => {},
        review,
        finish: jest.fn(),
      },
      cancel: jest.fn(async () => {}),
    } as unknown as Adapters["togetherLobby"];
    const r = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );
    fireEvent.press(await r.findByTestId("workout-rating-submit"));
    await waitFor(() => expect(review).toHaveBeenCalledTimes(1));
    r.unmount();
    proceed({ revision: 4, snapshotToken: "token" });
    await settle();
    expect(mockCaptureTogetherFinishFailure).not.toHaveBeenCalled();
  });
});

describe("Together finish that stops without an error", () => {
  const host = (
    storage: InMemoryStorageAdapter,
    workout: Record<string, unknown>,
  ) => {
    const adapters = makeAdapters(storage);
    adapters.togetherLobby = {
      getSnapshot: () => ({ phase: "idle", members: [] }),
      workout: { status: () => null, subscribe: () => () => {}, ...workout },
      cancel: jest.fn(async () => {}),
    } as unknown as Adapters["togetherLobby"];
    return adapters;
  };
  const seedTogether = () => {
    jest.clearAllMocks();
    mockParams = { localSessionId: "local-1", mode: "save_own" };
    const storage = new InMemoryStorageAdapter();
    seed(storage);
    storage.cacheActiveSession("user-1", {
      ...storage.getActiveSession("user-1")!,
      together: { sessionId: "shared", executionId: "own" },
    });
    return { storage };
  };
  const stop = {
    mode: "save_own",
    transport: "nearby",
    togetherSessionId: "shared",
  };

  afterEach(() => {
    mockParams = {};
    jest.restoreAllMocks();
  });

  it("reports a finish that is still running after the limit, and not one that settled", async () => {
    const { storage } = seedTogether();
    let fail!: (error: Error) => void;
    const review = jest.fn(
      () =>
        new Promise<never>((_, reject) => {
          fail = reject;
        }),
    );
    const timers = jest.spyOn(globalThis, "setTimeout");
    const clears = jest.spyOn(globalThis, "clearTimeout");
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const r = renderWithTheme(
      <AdapterProvider adapters={host(storage, { review, finish: jest.fn() })}>
        <WorkoutRatingContainer />
      </AdapterProvider>,
    );
    fireEvent.press(await r.findByTestId("workout-rating-submit"));
    await waitFor(() => expect(review).toHaveBeenCalledTimes(1));
    const index = timers.mock.calls.findIndex(
      ([, delay]) => delay === TOGETHER_FINISH_REPORT_MS,
    );
    expect(index).toBeGreaterThanOrEqual(0);
    expect(mockCaptureTogetherFinishStop).not.toHaveBeenCalled();
    (timers.mock.calls[index]![0] as () => void)();
    expect(mockCaptureTogetherFinishStop).toHaveBeenCalledWith(
      "finish-not-settled",
      { ...stop, onScreen: true, appState: AppState.currentState },
    );
    // Once it settles the timer is cancelled, so a normal finish reports nothing.
    const handle = timers.mock.results[index]!.value;
    fail(new Error("delivery failed"));
    await waitFor(() => expect(clears).toHaveBeenCalledWith(handle));
    r.unmount();
  });
});

it("an empty group finish leaves once, with nothing reported (Inspector Brad, 28 Dec 2026)", async () => {
  // The real checkpoint notifies its subscribers when the workout is cancelled,
  // so the screen re-reads and finds no workout. Releasing the submit lock at
  // that point sent a second "go back" after dismissAll and a false report.
  jest.clearAllMocks();
  mockParams = { localSessionId: "local-1", groupFinish: "true" };
  const storage = new InMemoryStorageAdapter();
  seed(storage);
  const own = {
    ...storage.getActiveSession("user-1")!,
    together: { sessionId: "shared", executionId: "own" },
  };
  storage.cacheActiveSession("user-1", own);
  const adapters = makeAdapters(storage);
  const listeners = new Set<() => void>();
  const finish = jest.fn(async () => {
    storage.cacheActiveSession("user-1", {
      ...own,
      status: "cancelled",
    } as never);
    listeners.forEach((notify) => notify());
    return { status: "finished_empty", historyId: null };
  });
  adapters.togetherLobby = {
    getSnapshot: () => ({
      phase: "hosting",
      role: "host",
      members: [{ userId: "user-1", host: true }],
      pending: [],
    }),
    shared: {
      getSnapshot: () => ({ profiles: {}, closures: [] }),
      close: jest.fn(async () => {}),
    },
    workout: {
      status: () => ({ sessionId: "shared", sharing: "active" }),
      subscribe: (notify: () => void) => {
        listeners.add(notify);
        return () => listeners.delete(notify);
      },
      review: jest.fn(async () => ({ revision: 4, snapshotToken: "token" })),
      finish,
    },
    cancel: jest.fn(async () => {}),
  } as unknown as Adapters["togetherLobby"];
  const r = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <WorkoutRatingContainer />
    </AdapterProvider>,
  );
  fireEvent.press(await r.findByTestId("workout-rating-submit"));
  await waitFor(() => expect(mockRouterDismissAll).toHaveBeenCalledTimes(1));
  await settle();
  expect(mockRouterBack).not.toHaveBeenCalled();
  expect(mockCaptureTogetherFinishStop).not.toHaveBeenCalled();
  mockParams = {};
  r.unmount();
});

describe("togetherRoster", () => {
  it("names Online partners in seat order, with a fallback for no display name", () => {
    const cloud = {
      getSnapshot: () => ({
        snapshot: {
          participants: [
            { userId: "host", displayName: "Brad" },
            { userId: "user-1", displayName: "Mia" },
            { userId: "p3", displayName: null },
          ],
        },
      }),
    } as unknown as Adapters["togetherCloud"];
    expect(togetherRoster("user-1", true, undefined, cloud)).toEqual({
      self: "Mia",
      names: ["Brad", "Athlete 3"],
      connection: "Online",
    });
    const alone = {
      getSnapshot: () => ({
        snapshot: { participants: [{ userId: "user-1", displayName: null }] },
      }),
    } as unknown as Adapters["togetherCloud"];
    expect(togetherRoster("user-1", true, undefined, alone)).toBeNull();
    expect(togetherRoster("user-1", true, undefined, undefined)).toBeNull();
  });

  it("falls back to the roster seen live once an Online session has closed", () => {
    forgetRoster();
    rememberCloudRoster({
      sessionId: "together-1",
      participants: [
        { userId: "host", displayName: "Brad" },
        { userId: "user-1", displayName: "Mia" },
      ],
    } as never);
    const closed = {
      getSnapshot: () => ({
        snapshot: { participants: [{ userId: "user-1", displayName: "Mia" }] },
      }),
    } as unknown as Adapters["togetherCloud"];
    expect(
      togetherRoster("user-1", true, undefined, closed, "together-1"),
    ).toEqual({ self: "Mia", names: ["Brad"], connection: "Online" });
    expect(
      togetherRoster("user-1", true, undefined, closed, "together-2"),
    ).toBeNull();
    rememberCloudRoster({ sessionId: "solo", participants: [] } as never);
    rememberCloudRoster(undefined);
    expect(
      togetherRoster("user-1", true, undefined, closed, "together-1"),
    ).toEqual({ self: "Mia", names: ["Brad"], connection: "Online" });
  });

  it("names Nearby partners from their profiles, and seats when the engine is gone", () => {
    const lobby = (profiles: () => Record<string, string>) =>
      ({
        getSnapshot: () => ({
          members: [{ userId: "host" }, { userId: "user-1" }, { userId: "p3" }],
        }),
        shared: { getSnapshot: () => ({ profiles: profiles() }) },
      }) as unknown as Adapters["togetherLobby"];
    expect(
      togetherRoster(
        "user-1",
        false,
        lobby(() => ({ host: "Brad", "user-1": "Mia" })),
        undefined,
      ),
    ).toEqual({
      self: "Mia",
      names: ["Brad", "Athlete 3"],
      connection: "Nearby",
    });
    expect(
      togetherRoster(
        "user-1",
        false,
        lobby(() => {
          throw new Error("disposed");
        }),
        undefined,
      ),
    ).toEqual({
      self: "",
      names: ["Athlete 1", "Athlete 3"],
      connection: "Nearby",
    });
    expect(togetherRoster("user-1", false, undefined, undefined)).toBeNull();
  });

  it("falls back to the seats seen live once Leave or End cancelled the lobby", () => {
    forgetRoster();
    rememberNearbyRoster(
      "nearby-1",
      [{ userId: "host" }, { userId: "user-1" }, { userId: "p3" }],
      { host: "Brad", "user-1": "Mia" },
    );
    const cancelled = {
      getSnapshot: () => ({ members: [] }),
      shared: undefined,
    } as unknown as Adapters["togetherLobby"];
    expect(
      togetherRoster("user-1", false, cancelled, undefined, "nearby-1"),
    ).toEqual({
      self: "Mia",
      names: ["Brad", "Athlete 3"],
      connection: "Nearby",
    });
    expect(
      togetherRoster("user-1", false, cancelled, undefined, "nearby-2"),
    ).toBeNull();
    expect(togetherRoster("user-1", false, cancelled, undefined)).toBeNull();
    // Only seats with someone else in them are kept.
    rememberNearbyRoster("nearby-3", [{ userId: "user-1" }]);
    rememberNearbyRoster(undefined, [{ userId: "a" }, { userId: "b" }]);
    expect(
      togetherRoster("user-1", false, cancelled, undefined, "nearby-1"),
    ).toEqual({
      self: "Mia",
      names: ["Brad", "Athlete 3"],
      connection: "Nearby",
    });
    rememberNearbyRoster("nearby-4", [{ userId: "a" }, { userId: "b" }]);
    expect(
      togetherRoster("user-1", false, cancelled, undefined, "nearby-4"),
    ).toEqual({
      self: "",
      names: ["Athlete 1", "Athlete 2"],
      connection: "Nearby",
    });
  });
});

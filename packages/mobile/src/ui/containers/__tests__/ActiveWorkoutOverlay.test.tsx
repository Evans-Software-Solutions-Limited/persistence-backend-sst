import type { ReactNode } from "react";

// Mock expo-router — control the route segments + capture navigation.
const mockPush = jest.fn();
let mockSegments: string[] = [];
jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useSegments: () => mockSegments,
}));
const mockLoadoutGate = { allowed: true, isResolved: true };
jest.mock("@/ui/hooks/useLoadoutGate", () => ({
  useLoadoutGate: () => mockLoadoutGate,
}));

// eslint-disable-next-line import/first
import { renderWithTheme, waitFor } from "../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { act, fireEvent } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
// eslint-disable-next-line import/first
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
// eslint-disable-next-line import/first
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
// eslint-disable-next-line import/first
import { StubHealthAdapter } from "@/adapters/health";
// eslint-disable-next-line import/first
import { StubNotificationsAdapter } from "@/adapters/notifications";
// eslint-disable-next-line import/first
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
// eslint-disable-next-line import/first
import type { WorkoutSession } from "@/domain/models/session";
// eslint-disable-next-line import/first
import type { Workout } from "@/domain/models/workout";
// eslint-disable-next-line import/first
import type { Adapters } from "@/shared/types";
// eslint-disable-next-line import/first
import { AdapterProvider } from "@/ui/hooks/useAdapters";
// eslint-disable-next-line import/first
import { useActiveWorkout } from "@/state/active-workout";
// eslint-disable-next-line import/first
import { useDrawer } from "@/state/drawer";
// eslint-disable-next-line import/first
import { ActiveWorkoutOverlay } from "../ActiveWorkoutOverlay";

/**
 * <ActiveWorkoutOverlay> tests — Hybrid Option A: bar-only, SQLite-existence +
 * segment-gated visibility, tab-bar-aware positioning, expand + end wiring.
 *
 * Spec: specs/05-active-session/requirements.md STORY-006
 *       tasks.md T-05.2.2 / T-05.2.3 / T-05.2.4
 */

const USER = "u-1";

function makeAdapters() {
  const storage = new InMemoryStorageAdapter();
  const auth = new InMemoryAuthAdapter();
  const adapters: Adapters = {
    api: new InMemoryApiAdapter(),
    auth,
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  return { adapters, storage, auth };
}

function signIn(auth: InMemoryAuthAdapter) {
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: USER,
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
}

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: "local-abc",
    userId: USER,
    workoutId: "w-1",
    name: "Upper Body",
    status: "in_progress",
    startedAt: new Date(Date.now() - 65_000).toISOString(),
    completedAt: null,
    exercises: [
      {
        id: "se-1",
        sessionId: "local-abc",
        exerciseId: "ex-1",
        exerciseName: "Bench",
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
            weightKg: 60,
            reps: 8,
            rpe: null,
            durationSeconds: null,
            distanceMeters: null,
            isCompleted: true,
            completedAt: new Date().toISOString(),
          },
        ],
      },
    ],
    notes: null,
    ...overrides,
  };
}

function makeLoadoutWorkout(): Workout {
  return {
    id: "w-1",
    name: "Upper Body",
    description: null,
    createdBy: USER,
    visibility: "private",
    estimatedDurationMinutes: 45,
    showInOwnerLibrary: true,
    exercises: [],
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    parentWorkoutId: "w-root",
    variationKind: "loadout",
  };
}

function renderOverlay(adapters: Adapters) {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return renderWithTheme(
    <Wrapper>
      <ActiveWorkoutOverlay />
    </Wrapper>,
  );
}

beforeEach(() => {
  useActiveWorkout.setState({ active: null, expanded: false });
  useDrawer.setState({ open: false });
  mockPush.mockReset();
  mockSegments = ["(app)", "(tabs)", "train"];
  mockLoadoutGate.allowed = true;
  mockLoadoutGate.isResolved = true;
});

it("shows the bar on a tab screen when a session is live, floating above the tab bar", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });
  // tabBarHeight(34) + gap + glow clearance = 66 + 28 + 12 + 10 = 116
  const overlay = getByTestId("active-workout-overlay");
  expect(overlay.props.style.bottom).toBe(116);
});

it("keeps the same gap above the tab bar on an iPad (20pt inset)", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderWithTheme(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 820, height: 1180 },
        insets: { top: 24, left: 0, right: 0, bottom: 20 },
      }}
    >
      <AdapterProvider adapters={adapters}>
        <ActiveWorkoutOverlay />
      </AdapterProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });
  // tabBarHeight(20) + gap + glow clearance = 66 + 32 + 12 + 10 = 120
  expect(getByTestId("active-workout-overlay").props.style.bottom).toBe(120);
});

it("floats just above the home indicator on a pushed-over (non-tab) screen", async () => {
  mockSegments = ["(app)", "exercises", "[id]", "index"];
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-overlay")).toBeTruthy();
  });
  // insets.bottom (34) + gap (12) + glow clearance (10) = 56
  expect(getByTestId("active-workout-overlay").props.style.bottom).toBe(56);
});

it("floats above the coach tab bar on the client screen (PER-185)", async () => {
  mockSegments = ["(app)", "clients", "[id]"];
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-overlay")).toBeTruthy();
  });
  // Same lift as a tab screen: the client screen draws the tab bar.
  expect(getByTestId("active-workout-overlay").props.style.bottom).toBe(116);
});

it("sits above the home indicator on a client sub-screen, which has no tab bar (PER-185)", async () => {
  mockSegments = ["(app)", "clients", "[id]", "photos-compare"];
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-overlay")).toBeTruthy();
  });
  expect(getByTestId("active-workout-overlay").props.style.bottom).toBe(56);
});

it("hides on the session screen (expanded surface owns the view)", async () => {
  mockSegments = ["(app)", "session", "index"];
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { queryByTestId } = renderOverlay(adapters);
  // Give useAuth a tick to resolve, then assert it stays hidden.
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
  });
});

it.each([
  ["workout detail", ["(app)", "workouts", "[id]"]],
  ["workout edit", ["(app)", "workouts", "[id]", "edit"]],
  ["workout creator", ["(app)", "workouts", "create"]],
])("hides on the %s screen", async (_label, segments) => {
  // The pill floats over whatever is under it, and on these three it read as
  // sitting on top of the content — over the sticky Cancel/Save row on the
  // form screens. You are already looking at a workout there.
  mockSegments = segments;
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
  });
});

it("still shows on other create/edit screens, which have no sticky footer", async () => {
  // A bare `create`/`edit` segment also occurs under exercises and programs;
  // the match is a PAIR with `workouts` so those keep the bar.
  mockSegments = ["(app)", "exercises", "create"];
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });
});

it("hides while the profile drawer is open (drawer paints over the bar otherwise)", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  // Drawer closed by default (beforeEach) — wait until auth resolves and the
  // bar is actually showing, so the toggle below is the ONLY thing that can
  // hide it (guards against a vacuous pass before auth loads).
  const { queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeTruthy();
  });

  // Open the drawer → bar must hide (fails against the unfixed code).
  act(() => useDrawer.setState({ open: true }));
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
  });

  // Close the drawer → bar reappears.
  act(() => useDrawer.setState({ open: false }));
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeTruthy();
  });
});

it("hides in the auth flow", async () => {
  mockSegments = ["(auth)", "sign-in"];
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
  });
});

it("renders nothing when there's no active session", async () => {
  const { adapters, auth } = makeAdapters();
  signIn(auth); // no cached session
  const { queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
  });
});

it("recovers pre-migration provenance and hides the session without cancelling it", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheWorkoutDetail(USER, makeLoadoutWorkout());
  // No templateVariationKind: this is the on-device shape from before the
  // provenance column shipped.
  storage.cacheActiveSession(USER, makeSession());
  mockLoadoutGate.allowed = false;

  const { queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
    expect(queryByTestId("end-confirm-dialog")).toBeNull();
  });
  expect(storage.getActiveSession(USER)?.id).toBe("local-abc");
});

it("tapping the bar pushes the session route to expand", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });
  fireEvent.press(getByTestId("active-workout-bar"));
  expect(mockPush).toHaveBeenCalledWith("/(app)/session?sessionId=local-abc");
});

it("long-press → styled dialog → End discards the session (cancel + slice clear)", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());
  useActiveWorkout.setState({
    active: {
      sessionId: "local-abc",
      workoutId: "w-1",
      name: "Upper Body",
      startedAt: new Date().toISOString(),
    },
    expanded: false,
  });

  const { getByTestId, queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });

  // Long-press opens the styled end-confirm dialog (not an Alert).
  fireEvent(getByTestId("active-workout-bar"), "longPress");
  expect(getByTestId("end-confirm-dialog")).toBeTruthy();

  // Confirm "End" → cancel + slice clear.
  fireEvent.press(getByTestId("end-confirm-dialog-end"));
  await waitFor(() => {
    expect(useActiveWorkout.getState().active).toBeNull();
  });
  // cancelSessionCommand finalized the SQLite session → no longer active.
  expect(storage.getActiveSession(USER)).toBeNull();
  expect(queryByTestId("end-confirm-dialog")).toBeNull();
  // Bug fix (Inspector Brad 🔴 secondary symptom): the bar's own end path
  // triggers no navigation, so onConfirmEnd must re-read SQLite for the bar to
  // disappear. Before the fix the stale memo kept the cancelled session live
  // and the bar lingered.
  expect(queryByTestId("active-workout-bar")).toBeNull();
});

it("long-press dialog dismisses via 'Keep going' without ending the session", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());

  const { getByTestId, queryByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });
  fireEvent(getByTestId("active-workout-bar"), "longPress");
  expect(getByTestId("end-confirm-dialog")).toBeTruthy();

  fireEvent.press(getByTestId("end-confirm-dialog-keep-going"));
  expect(queryByTestId("end-confirm-dialog")).toBeNull();
  // Session untouched.
  expect(storage.getActiveSession(USER)).not.toBeNull();
});

it("falls back to 'Active Workout' when the session has no name", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession({ name: "" }));

  const { getByTestId } = renderOverlay(adapters);
  await waitFor(() => {
    expect(getByTestId("active-workout-bar-title").props.children).toBe(
      "Active Workout",
    );
  });
});

it("shows the bar when the session starts AFTER mount (Inspector Brad 🔴 repro)", async () => {
  // Reproduces the real-world flow the other tests masked by pre-caching the
  // session before render. Here the overlay mounts with NO session (user is
  // inside the session modal), the session is then written to SQLite, the user
  // minimises (segment change), and the bar must appear. Before the fix, the
  // overlay's cacheVersion-keyed memo kept its mount-time null and the bar
  // never showed.
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  mockSegments = ["(app)", "session", "index"];

  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  const { queryByTestId, getByTestId, rerender } = renderWithTheme(
    <Wrapper>
      <ActiveWorkoutOverlay />
    </Wrapper>,
  );

  // Nothing cached + on the session screen → no bar.
  await waitFor(() => {
    expect(queryByTestId("active-workout-bar")).toBeNull();
  });

  // startSessionCommand writes the session to SQLite while on the session
  // screen; then the user minimises → route changes back to a tab.
  storage.cacheActiveSession(USER, makeSession());
  mockSegments = ["(app)", "(tabs)", "train"];
  rerender(
    <Wrapper>
      <ActiveWorkoutOverlay />
    </Wrapper>,
  );

  // The segment-keyed re-read picks up the newly-cached session → bar appears.
  await waitFor(() => {
    expect(getByTestId("active-workout-bar")).toBeTruthy();
  });
});

it("keeps promoted workout and active pointer when ending from the minimized bar", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(
    USER,
    makeSession({ together: { sessionId: "shared", executionId: "own" } }),
  );
  useActiveWorkout.setState({
    active: {
      sessionId: "local-abc",
      workoutId: "w-1",
      name: "Upper Body",
      startedAt: new Date().toISOString(),
    },
    expanded: false,
  });
  const { findByTestId, getByTestId } = renderOverlay(adapters);
  fireEvent(await findByTestId("active-workout-bar"), "longPress");
  fireEvent.press(getByTestId("end-confirm-dialog-end"));
  expect(storage.getActiveSession(USER)?.together).toBeTruthy();
  expect(storage.getPendingMutations()).toHaveLength(0);
  expect(useActiveWorkout.getState().active?.sessionId).toBe("local-abc");
  expect(getByTestId("active-workout-bar")).toBeTruthy();
});

it.each(["cloud", "offline"] as const)(
  "explicitly discards a %s Together workout and closes its personal pointer",
  async (transport) => {
    const { adapters, storage, auth } = makeAdapters();
    signIn(auth);
    storage.cacheActiveSession(
      USER,
      makeSession({
        together: {
          sessionId: "shared",
          executionId: "own",
          ...(transport === "cloud" ? { transport: "cloud" as const } : {}),
        },
      }),
    );
    useActiveWorkout.setState({
      active: {
        sessionId: "local-abc",
        workoutId: "w-1",
        name: "Upper Body",
        startedAt: new Date().toISOString(),
      },
      expanded: false,
    });
    const discard = jest.fn(() =>
      storage.cacheActiveSession(USER, {
        ...storage.getActiveSession(USER)!,
        status: "cancelled",
      }),
    );
    if (transport === "cloud")
      adapters.togetherCloud = {
        discardDraft: discard,
        subscribe: () => () => {},
      } as unknown as NonNullable<Adapters["togetherCloud"]>;
    else
      adapters.togetherLobby = {
        workout: { discard, subscribe: () => () => {} },
        cancel: jest.fn(async () => {}),
      } as unknown as NonNullable<Adapters["togetherLobby"]>;
    const r = renderOverlay(adapters);
    await waitFor(() =>
      expect(r.getByTestId("active-workout-bar")).toBeTruthy(),
    );
    fireEvent(r.getByTestId("active-workout-bar"), "longPress");
    fireEvent.press(r.getByTestId("end-confirm-dialog-end"));
    expect(discard).toHaveBeenCalledWith(USER, "local-abc");
    expect(mockPush).not.toHaveBeenCalled();
    expect(storage.getActiveSession(USER)).toBeNull();
    expect(useActiveWorkout.getState().active).toBeNull();
    expect(storage.getPendingMutations()).toHaveLength(0);
  },
);

it("keeps the workout but hides its overlay throughout partner management", async () => {
  const { adapters, storage, auth } = makeAdapters();
  signIn(auth);
  storage.cacheActiveSession(USER, makeSession());
  const page = () => (
    <AdapterProvider adapters={adapters}>
      <ActiveWorkoutOverlay />
    </AdapterProvider>
  );
  const r = renderWithTheme(page());
  await waitFor(() => expect(r.getByTestId("active-workout-bar")).toBeTruthy());
  mockSegments = ["(app)", "together", "partners"];
  r.rerender(page());
  expect(r.queryByTestId("active-workout-bar")).toBeNull();
  expect(storage.getActiveSession(USER)?.status).toBe("in_progress");
  mockSegments = ["(app)", "(tabs)", "train"];
  r.rerender(page());
  await waitFor(() => expect(r.getByTestId("active-workout-bar")).toBeTruthy());
});

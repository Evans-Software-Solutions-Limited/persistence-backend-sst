let mockSegments: string[] = [];
jest.mock("expo-router", () => ({ useSegments: () => mockSegments }));

// eslint-disable-next-line import/first
import type { ReactElement } from "react";
// eslint-disable-next-line import/first
import { act, renderHook, waitFor } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import {
  cancelSessionCommand,
  completeSessionCommand,
} from "@/application/commands/session";
// eslint-disable-next-line import/first
import { withTogetherCloudWorkout } from "@/adapters/storage/withTogetherCloudWorkout";
// eslint-disable-next-line import/first
import { withTogetherWorkout } from "@/adapters/storage/withTogetherWorkout";
// eslint-disable-next-line import/first
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
// eslint-disable-next-line import/first
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
// eslint-disable-next-line import/first
import type { WorkoutSession } from "@/domain/models/session";
// eslint-disable-next-line import/first
import type { Adapters } from "@/shared/types";
// eslint-disable-next-line import/first
import { workoutInProgress } from "@/state/workout-in-progress";
// eslint-disable-next-line import/first
import {
  makeSession,
  USER,
} from "@/ui/containers/quickActions/__tests__/quickActionsKit";
// eslint-disable-next-line import/first
import { AdapterProvider } from "../useAdapters";
// eslint-disable-next-line import/first
import { useWorkoutInProgress } from "../useWorkoutInProgress";

/** PER-164: what the update gate hears when it asks about a workout. */

async function setup(
  session: WorkoutSession | null,
  wrapStorage: (s: Adapters["storage"]) => Adapters["storage"] = (s) => s,
) {
  const base = new InMemoryStorageAdapter();
  if (session) base.cacheActiveSession(USER, session);
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: USER,
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters = {
    auth,
    storage: wrapStorage(base),
  } as unknown as Adapters;
  const hook = renderHook(() => useWorkoutInProgress(), {
    wrapper: ({ children }: { children: ReactElement }) => (
      <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
    ),
  });
  await act(async () => {});
  const goTo = (...segments: string[]) => {
    mockSegments = segments;
    hook.rerender({});
  };
  return { base, goTo, ...hook };
}

beforeEach(() => {
  mockSegments = ["(app)", "(tabs)"];
});

it("counts a workout until it is saved and queued, but not its summary", async () => {
  const { base, goTo } = await setup(null);
  expect(workoutInProgress()).toBe(false);
  base.cacheActiveSession(USER, makeSession());
  // Minimised counts as much as open.
  expect(workoutInProgress()).toBe(true);

  goTo("(app)", "session", "rate");
  completeSessionCommand({ storage: base, userId: USER }, { rating: 5 });
  expect(base.getActiveSession(USER)).toBeNull();
  expect(base.getPendingMutations()).toHaveLength(1);
  // A Together save can still be waiting on this screen for its result.
  expect(workoutInProgress()).toBe(true);
  goTo("(app)", "session", "summary");
  expect(workoutInProgress()).toBe(false);
});

it("stops counting a workout as soon as it is discarded", async () => {
  const { base } = await setup(makeSession());
  await waitFor(() => expect(workoutInProgress()).toBe(true));
  cancelSessionCommand({ storage: base, userId: USER }, {});
  expect(workoutInProgress()).toBe(false);
});

it("counts a session a coach is logging for a client", async () => {
  await setup(
    makeSession({
      withClient: { id: "c-1", name: "Sam Patel", initials: "SP" },
    }),
  );
  expect(workoutInProgress()).toBe(true);
});

it.each(["nearby", "online"])(
  "counts a %s Together workout that only its own checkpoint knows about",
  async (kind) => {
    let draft = makeSession({
      together: { sessionId: "t-1", executionId: "e-1" },
    } as Partial<WorkoutSession>);
    await setup(null, (s) =>
      kind === "nearby"
        ? withTogetherWorkout(s, {
            getActive: () => (draft.status === "in_progress" ? draft : null),
            read: () => draft,
          } as never)
        : withTogetherCloudWorkout(s, { readDraft: () => draft } as never, s),
    );
    expect(workoutInProgress()).toBe(true);
    draft = { ...draft, status: "completed" };
    expect(workoutInProgress()).toBe(false);
  },
);

it("answers no once the app below the gate is gone, or its storage fails", async () => {
  const { base, unmount } = await setup(makeSession());
  expect(workoutInProgress()).toBe(true);
  const read = jest.spyOn(base, "getActiveSession").mockImplementation(() => {
    throw new Error("no such table");
  });
  expect(workoutInProgress()).toBe(false);
  read.mockRestore();
  expect(workoutInProgress()).toBe(true);
  unmount();
  expect(workoutInProgress()).toBe(false);
});

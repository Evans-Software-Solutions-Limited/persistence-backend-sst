let mockSegments: string[] = [];
jest.mock("expo-router", () => ({ useSegments: () => mockSegments }));
const mockGate = { allowed: true, isResolved: true };
const mockUseLoadoutGate = jest.fn();
jest.mock("@/ui/hooks/useLoadoutGate", () => ({
  useLoadoutGate: (enabled: boolean) => {
    mockUseLoadoutGate(enabled);
    return mockGate;
  },
}));

// eslint-disable-next-line import/first
import { act, renderHook, waitFor } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import type { ReactElement } from "react";
// eslint-disable-next-line import/first
import { useActiveWorkout } from "@/state/active-workout";
// eslint-disable-next-line import/first
import {
  makeHarness,
  makeSession,
  makeWorkout,
  USER,
} from "@/ui/containers/quickActions/__tests__/quickActionsKit";
// eslint-disable-next-line import/first
import { useRunningWorkout } from "../useRunningWorkout";

/** PER-242: the running workout P carries (specs/05 STORY-006). */

function setup(session?: ReturnType<typeof makeSession>) {
  const harness = makeHarness();
  if (session) harness.storage.cacheActiveSession(USER, session);
  const hook = renderHook(() => useRunningWorkout(), {
    wrapper: ({ children }: { children: ReactElement }) =>
      harness.wrap(children),
  });
  return { ...harness, ...hook };
}

beforeEach(() => {
  mockSegments = ["(app)", "(tabs)"];
  mockGate.allowed = true;
  mockGate.isResolved = true;
  mockUseLoadoutGate.mockClear();
});
afterEach(() => jest.useRealTimers());

it("is null with nothing running", async () => {
  const { result } = setup();
  await act(async () => {});
  expect(result.current).toBeNull();
});

it("describes your own workout", async () => {
  const { result } = setup(makeSession());
  await waitFor(() => expect(result.current).not.toBeNull());
  expect(result.current).toMatchObject({
    sessionId: "s-1",
    name: "Push A",
    client: null,
    exercisesDone: 2,
    exercisesTotal: 4,
  });
  // A plain workout never asks about the Loadout plan.
  expect(mockUseLoadoutGate).not.toHaveBeenCalledWith(true);
});

it("names the client, and falls back when a workout has no name", async () => {
  const { result } = setup(
    makeSession({
      name: "",
      withClient: { id: "c-1", name: "Sam Patel", initials: "SP" },
    }),
  );
  await waitFor(() => expect(result.current).not.toBeNull());
  expect(result.current).toMatchObject({
    name: "Active Workout",
    client: { name: "Sam Patel" },
  });
});

it("finds a workout started since, and drops an ended one, on a route change", async () => {
  const { result, rerender, storage } = setup();
  await act(async () => {});
  storage.cacheActiveSession(USER, makeSession());
  mockSegments = ["(app)", "(tabs)", "train"];
  rerender({});
  await waitFor(() => expect(result.current?.name).toBe("Push A"));

  storage.cacheActiveSession(
    USER,
    makeSession({ status: "cancelled", completedAt: new Date().toISOString() }),
  );
  mockSegments = ["(app)", "(tabs)"];
  rerender({});
  await waitFor(() => expect(result.current).toBeNull());
});

it("drops a workout discarded from the launch prompt, with no route change", async () => {
  useActiveWorkout.setState({
    active: {
      sessionId: "s-1",
      workoutId: "w-1",
      name: "Push A",
      startedAt: new Date().toISOString(),
    },
  });
  const { result, storage } = setup(makeSession());
  await waitFor(() => expect(result.current).not.toBeNull());
  storage.cacheActiveSession(USER, makeSession({ status: "cancelled" }));
  await act(async () => useActiveWorkout.getState().end());
  expect(result.current).toBeNull();
});

it("ticks each second while a tab bar shows, and not under a pushed page", async () => {
  const { result, rerender } = setup(makeSession());
  await waitFor(() => expect(result.current).not.toBeNull());
  jest.useFakeTimers();
  // Restart the interval on the fake clock.
  mockSegments = ["(app)", "session"];
  rerender({});
  const before = result.current!.elapsed;
  act(() => jest.advanceTimersByTime(5000));
  expect(result.current!.elapsed).toBe(before);

  mockSegments = ["(app)", "clients", "[id]"];
  rerender({});
  const seconds = (t: string) => {
    const [m, s] = t.split(":").map(Number);
    return m! * 60 + s!;
  };
  const back = seconds(result.current!.elapsed);
  act(() => jest.advanceTimersByTime(3000));
  expect(seconds(result.current!.elapsed)).toBe(back + 3);
});

describe("a Loadout workout", () => {
  it.each([
    ["the plan is still loading", false, false],
    ["the plan doesn't include it", false, true],
  ])("stays hidden while %s", async (_name, allowed, isResolved) => {
    mockGate.allowed = allowed;
    mockGate.isResolved = isResolved;
    const { result } = setup(makeSession({ templateVariationKind: "loadout" }));
    await waitFor(() => expect(mockUseLoadoutGate).toHaveBeenCalledWith(true));
    expect(result.current).toBeNull();
  });

  it("shows on a plan that includes it, known from the saved workout too", async () => {
    const harness = makeHarness();
    harness.storage.cacheWorkoutDetail(
      USER,
      makeWorkout("w-1", { variationKind: "loadout" }),
    );
    harness.storage.cacheActiveSession(USER, makeSession());
    const { result } = renderHook(() => useRunningWorkout(), {
      wrapper: ({ children }: { children: ReactElement }) =>
        harness.wrap(children),
    });
    await waitFor(() => expect(result.current?.name).toBe("Push A"));
    expect(mockUseLoadoutGate).toHaveBeenCalledWith(true);
  });
});

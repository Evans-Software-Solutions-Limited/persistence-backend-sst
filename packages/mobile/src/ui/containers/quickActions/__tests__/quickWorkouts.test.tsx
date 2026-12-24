const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useRouter: () => mockRouter,
  useSegments: () => ["(app)", "(tabs)"],
}));

// eslint-disable-next-line import/first
import { setCurrentLanguage } from "@persistence/i18n";
// eslint-disable-next-line import/first
import { act, fireEvent, waitFor } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { useRef } from "react";
// eslint-disable-next-line import/first
import { AccessibilityInfo, BackHandler, StyleSheet } from "react-native";
// eslint-disable-next-line import/first
import * as Reanimated from "react-native-reanimated";
// eslint-disable-next-line import/first
import { WORKOUT_TABLES } from "@/adapters/storage";
// eslint-disable-next-line import/first
import type { MySubscription } from "@/domain/models/subscription";
// eslint-disable-next-line import/first
import type { Workout } from "@/domain/models/workout";
// eslint-disable-next-line import/first
import { useActiveWorkout } from "@/state/active-workout";
// eslint-disable-next-line import/first
import { useUserMode } from "@/state/user-mode";
// eslint-disable-next-line import/first
import type { TabSpec } from "@/ui/components/foundation/TabBar";
// eslint-disable-next-line import/first
import { IconHome } from "@/ui/components/icons";
// eslint-disable-next-line import/first
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
// eslint-disable-next-line import/first
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { DOUBLE_TAP_MS } from "../QuickActionsPanel";
// eslint-disable-next-line import/first
import { QUICK_ACTIONS_MS, QuickActionsBar } from "../QuickActionsBar";
// eslint-disable-next-line import/first
import {
  makeHarness,
  makeSession,
  makeSub,
  makeWorkout,
  USER,
} from "./quickActionsKit";

/** PER-242: starting a saved workout without leaving the quick actions. */

const TABS: TabSpec[] = ["index", "train"].map((id) => ({
  id,
  icon: IconHome,
  label: id,
}));
const bar = (
  <QuickActionsBar
    tabs={TABS}
    active="index"
    mode="athlete"
    onChange={jest.fn()}
    testID="bar"
  />
);
const leaving = { includeHiddenElements: true };
const athlete = (over: Partial<MySubscription> = {}) =>
  makeHarness(makeSub({ tierName: "premium", isTrainerTier: false, ...over }));

type Harness = ReturnType<typeof makeHarness>;
function cache(
  { storage }: Pick<Harness, "storage">,
  mine: Workout[],
  assigned: Workout[] = [],
  quota: { used: number; limit: number | null } | null = null,
) {
  storage.cacheWorkoutsList(USER, "mine", mine, quota);
  storage.cacheWorkoutsList(USER, "assigned", assigned, null);
  storage.cacheWorkoutsList(USER, "default", [], null);
}

/** Moves the clock on, past the pause that stops a double tap starting one. */
let clock = 0;
const later = () => (clock += DOUBLE_TAP_MS);

async function setup(harness: Harness) {
  const v = {
    ...harness,
    ...renderWithTheme(harness.wrap(bar)),
  };
  await settle();
  return v;
}
type View = Awaited<ReturnType<typeof setup>>;
const press = async (v: View, id: string) => {
  fireEvent.press(v.getByTestId(id));
  await settle();
};
async function opened(harness: Harness) {
  const v = await setup(harness);
  await press(v, "p-button");
  await press(v, "quick-action-saved-workout");
  later();
  return v;
}
const ids = (v: View) =>
  v
    .getAllByTestId(/^quick-action-/)
    .map((r) => r.props.testID as string)
    .filter((id, i, all) => all.indexOf(id) === i)
    .map((id) => id.replace("quick-action-", ""));

let focus: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  clock = 0;
  const real = Date.now.bind(Date);
  jest.spyOn(Date, "now").mockImplementation(() => real() + clock);
  focus = jest
    .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
    .mockImplementation(() => {});
  useActiveWorkout.setState({ active: null });
  useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
  useTrainSegment.setState({ segment: "Training", pendingSegment: null });
});
afterEach(() => {
  jest.restoreAllMocks();
  setCurrentLanguage("en");
});

describe("the saved workouts in the panel", () => {
  it("take the actions' place, and don't go to Library", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1"), makeWorkout("2")], [makeWorkout("3")]);
    const v = await opened(h);
    expect(v.getByTestId("quick-actions-panel")).toBeTruthy();
    expect(v.getByRole("header", { name: "My workouts" })).toBeTruthy();
    expect(v.queryByText("Quick actions")).toBeNull();
    // Kit workouts are all this person's own: one assigned to themselves too.
    expect(ids(v)).toEqual(["start-1", "start-2", "start-3", "all-workouts"]);
    expect(v.getAllByText("0 exercises · about 45 min")).toHaveLength(3);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("puts the last one done first, then Library's order: assigned, then own", async () => {
    const h = athlete();
    cache(
      h,
      [makeWorkout("own-1"), makeWorkout("own-2")],
      [makeWorkout("set-1", { createdBy: "coach" })],
    );
    h.storage.saveTrainingLogEntry(
      USER,
      makeSession({
        workoutId: "own-2",
        status: "completed",
        completedAt: new Date().toISOString(),
      }),
    );
    const v = await opened(h);
    expect(ids(v).slice(0, 3)).toEqual([
      "start-own-2",
      "start-set-1",
      "start-own-1",
    ]);
  });

  it.each([
    ["premium", false],
    ["premium_plus", true],
  ] as const)("on %s, shows a Loadout copy: %s", async (tierName, shown) => {
    const h = athlete({ tierName });
    cache(h, [
      makeWorkout("1"),
      makeWorkout("2", { variationKind: "loadout" }),
    ]);
    const v = await opened(h);
    await waitFor(() => expect(ids(v).includes("start-2")).toBe(shown));
  });

  it("starts the one tapped, once, and closes the panel", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1"), makeWorkout("2")]);
    const v = await opened(h);
    const row = v.getByTestId("quick-action-start-1");
    expect(row.props.accessibilityLabel).toBe(
      "Start Workout 1, 0 exercises · about 45 min",
    );
    // Both taps land before the panel can redraw.
    act(() => {
      fireEvent.press(row);
      fireEvent.press(row);
      fireEvent.press(v.getByTestId("quick-action-start-2", leaving));
    });
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith("/(app)/session?workoutId=1");
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("a double tap on the action that opens them starts none", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await setup(h);
    await press(v, "p-button");
    await press(v, "quick-action-saved-workout");
    await press(v, "quick-action-start-1");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(v.getByTestId("quick-action-start-1")).toBeTruthy();
    later();
    await press(v, "quick-action-start-1");
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });

  describe("refreshed while it's showing", () => {
    const refreshed = (v: View, list: Workout[]) =>
      act(async () => {
        cache(v, list);
        v.storage.emitChange(...WORKOUT_TABLES);
        await new Promise((done) => setTimeout(done, 0));
      });
    const first = (v: View) => v.getByTestId(`quick-action-${ids(v)[0]}`);

    it("a tap as the rows move starts nothing; the next starts what's there", async () => {
      const h = athlete();
      cache(h, [makeWorkout("1"), makeWorkout("2")]);
      const v = await opened(h);
      await refreshed(v, [
        makeWorkout("new"),
        makeWorkout("1"),
        makeWorkout("2"),
      ]);
      expect(ids(v)[0]).toBe("start-new");
      fireEvent.press(first(v));
      expect(mockRouter.push).not.toHaveBeenCalled();
      later();
      fireEvent.press(first(v));
      expect(mockRouter.push).toHaveBeenCalledTimes(1);
      expect(mockRouter.push).toHaveBeenCalledWith(
        "/(app)/session?workoutId=new",
      );
    });

    it("so does one as a row goes", async () => {
      const h = athlete();
      cache(h, [makeWorkout("1"), makeWorkout("2")]);
      const v = await opened(h);
      await refreshed(v, [makeWorkout("2")]);
      fireEvent.press(first(v));
      expect(mockRouter.push).not.toHaveBeenCalled();
    });

    it("blocks no tap when nothing moved", async () => {
      const h = athlete();
      cache(h, [makeWorkout("1"), makeWorkout("2")]);
      const v = await opened(h);
      await refreshed(v, [
        makeWorkout("1", { name: "Renamed" }),
        makeWorkout("2"),
      ]);
      expect(v.getByText("Renamed")).toBeTruthy();
      fireEvent.press(first(v));
      expect(mockRouter.push).toHaveBeenCalledWith(
        "/(app)/session?workoutId=1",
      );
    });
  });

  it("has no mode switch, which still works once back at the actions", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    act(() => useUserMode.setState({ isTrainerEligible: true }));
    await settle();
    expect(v.queryByTestId("quick-actions-coach-mode")).toBeNull();
    await press(v, "quick-workouts-back");
    await press(v, "quick-actions-coach-mode");
    expect(useUserMode.getState().mode).toBe("coach");
    expect(mockRouter.dismissTo).toHaveBeenCalledTimes(1);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)");
    expect(v.getByTestId("p-button").props.accessibilityState.expanded).toBe(
      false,
    );
  });

  it("over the free limit, goes where Library's start goes", async () => {
    const h = athlete({ tierName: "free", workoutLimit: 3 });
    cache(h, [makeWorkout("1")], [], { used: 4, limit: 3 });
    const v = await opened(h);
    await press(v, "quick-action-start-1");
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith("/(app)/workout-limit-locked");
  });

  it("See all in Library opens Library's workouts", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    fireEvent.press(v.getByText("See all in Library"));
    expect(useTrainSegment.getState()).toMatchObject({
      segment: "Workouts",
      pendingSegment: "Workouts",
    });
    expect(mockRouter.navigate).toHaveBeenCalledWith("/(app)/(tabs)/train");
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });
});

describe("with nothing to show", () => {
  it("offers to create one", async () => {
    const h = athlete();
    cache(h, []);
    const v = await opened(h);
    expect(v.getByText("No workouts yet")).toBeTruthy();
    expect(ids(v)).toEqual(["create-workout", "all-workouts"]);
    await press(v, "quick-action-create-workout");
    expect(mockRouter.push).toHaveBeenCalledWith("/(app)/workouts/create");
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("doesn't offer it at the plan's limit, as Library doesn't", async () => {
    const h = athlete({ tierName: "free", workoutLimit: 3 });
    cache(h, [], [], { used: 3, limit: 3 });
    const v = await opened(h);
    expect(v.getByText("No workouts yet")).toBeTruthy();
    expect(ids(v)).toEqual(["all-workouts"]);
  });

  it("loads them, when this phone never has", async () => {
    const h = athlete();
    let answer = () => {};
    const list = h.api.getWorkouts.bind(h.api);
    h.api.workouts = [makeWorkout("1")];
    jest.spyOn(h.api, "getWorkouts").mockImplementation(async (params) => {
      await new Promise<void>((done) => {
        const before = answer;
        answer = () => (before(), done());
      });
      return list(params);
    });
    const v = await opened(h);
    expect(v.getByTestId("quick-workouts-loading")).toBeTruthy();
    expect(v.getByLabelText("Loading workouts...")).toBeTruthy();
    await act(async () => answer());
    await waitFor(() =>
      expect(v.getByTestId("quick-action-start-1")).toBeTruthy(),
    );
    expect(v.queryByTestId("quick-workouts-loading")).toBeNull();
    // They land where the loader was: a tap meant for the page before is lost.
    fireEvent.press(v.getByTestId("quick-action-start-1"));
    expect(mockRouter.push).not.toHaveBeenCalled();
    later();
    fireEvent.press(v.getByTestId("quick-action-start-1"));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });

  it("offline with none on the phone, says so and can try again", async () => {
    const h = athlete();
    h.api.shouldFail = true;
    const v = await opened(h);
    await waitFor(() =>
      expect(v.getByText("Failed to load workouts")).toBeTruthy(),
    );
    h.api.shouldFail = false;
    h.api.workouts = [makeWorkout("1")];
    await press(v, "quick-workouts-retry");
    await waitFor(() =>
      expect(v.getByTestId("quick-action-start-1")).toBeTruthy(),
    );
  });

  it("offline, shows and starts what the phone has", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    h.api.shouldFail = true;
    clock = 60 * 60 * 1000; // old enough to refresh, which fails
    const v = await opened(h);
    expect(v.queryByText("Failed to load workouts")).toBeNull();
    await press(v, "quick-action-start-1");
    expect(mockRouter.push).toHaveBeenCalledWith("/(app)/session?workoutId=1");
  });
});

describe("going back", () => {
  const back = () =>
    jest
      .spyOn(BackHandler, "addEventListener")
      .mockReturnValue({ remove: jest.fn() });

  it("the arrow returns to the actions, with nothing left to load", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    fireEvent.press(v.getByRole("button", { name: "Back" }));
    expect(v.getByText("Quick actions")).toBeTruthy();
    expect(v.getByText("Your 1 workout")).toBeTruthy();
    expect(v.queryByTestId("quick-action-start-1")).toBeNull();
  });

  it("Android back returns to the actions, then closes", async () => {
    const add = back();
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    act(() => void add.mock.calls.at(-1)![1]({} as never));
    expect(v.getByText("Quick actions")).toBeTruthy();
    act(() => void add.mock.calls.at(-1)![1]({} as never));
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("so does a screen reader's escape", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    const escape = () => {
      act(() => void v.getByTestId("bar").props.onAccessibilityEscape());
    };
    escape();
    expect(v.getByText("Quick actions")).toBeTruthy();
    escape();
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("P closes it, still showing the workouts, and opens at the actions", async () => {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    fireEvent.press(v.getByTestId("p-button"));
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    expect(v.getByTestId("quick-action-start-1", leaving)).toBeTruthy();
    await press(v, "p-button");
    expect(v.getByText("Quick actions")).toBeTruthy();
    expect(v.queryByTestId("quick-action-start-1")).toBeNull();
  });

  it("a workout that starts meanwhile puts the actions back, held", async () => {
    const add = back();
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await opened(h);
    await act(async () => {
      h.storage.cacheActiveSession(USER, makeSession());
      useActiveWorkout.setState({ active: { sessionId: "s-1" } as never });
    });
    await waitFor(() => expect(v.getByText("In progress")).toBeTruthy());
    expect(v.queryByTestId("quick-action-start-1")).toBeNull();
    expect(
      v.getByTestId("quick-action-saved-workout").props.accessibilityState
        .disabled,
    ).toBe(true);
    // One back closes it: there is no page behind this one.
    act(() => void add.mock.calls.at(-1)![1]({} as never));
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });
});

describe("the change of page", () => {
  const wait = (ms: number) =>
    act(async () => {
      await new Promise((done) => setTimeout(done, ms));
    });
  let timing: jest.SpyInstance;
  beforeEach(() => {
    jest
      .spyOn(Reanimated, "useSharedValue")
      .mockImplementation(
        (init: unknown) => useRef({ value: init }).current as never,
      );
    timing = jest.spyOn(Reanimated, "withTiming");
  });
  async function onActions() {
    const h = athlete();
    cache(h, [makeWorkout("1")]);
    const v = await setup(h);
    await press(v, "p-button");
    await wait(QUICK_ACTIONS_MS + 50);
    timing.mockClear();
    return v;
  }

  it("moves as the panel does, and takes the screen reader along", async () => {
    const v = await onActions();
    // Opening the panel moves no focus of its own.
    expect(focus).not.toHaveBeenCalled();
    await press(v, "quick-action-saved-workout");
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: QUICK_ACTIONS_MS }),
    );
    await wait(QUICK_ACTIONS_MS + 50);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]).toEqual([expect.anything(), "focus"]);
    const onTitle = focus.mock.calls[0]![0];
    await press(v, "quick-workouts-back");
    expect(timing).toHaveBeenCalledTimes(2);
    await wait(QUICK_ACTIONS_MS + 50);
    expect(focus).toHaveBeenCalledTimes(2);
    expect(focus.mock.calls[1]![0]).not.toBe(onTitle);
  });

  it("closed straight after, it moves no focus", async () => {
    const v = await onActions();
    await press(v, "quick-action-saved-workout");
    fireEvent.press(v.getByTestId("p-button"));
    await wait(QUICK_ACTIONS_MS + 50);
    expect(focus).not.toHaveBeenCalled();
  });

  it("opened again while leaving, the panel opens as it always does", async () => {
    const v = await onActions();
    await press(v, "quick-action-saved-workout");
    fireEvent.press(v.getByTestId("p-button"));
    timing.mockClear();
    await press(v, "p-button");
    expect(v.getByText("Quick actions")).toBeTruthy();
    // The panel's own rise, and no page sliding in.
    expect(timing).toHaveBeenCalledTimes(1);
    await wait(QUICK_ACTIONS_MS + 50);
    expect(focus).not.toHaveBeenCalled();
  });

  it("is just there with Reduce Motion on", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    const v = await onActions();
    await press(v, "quick-action-saved-workout");
    expect(timing).not.toHaveBeenCalled();
    await wait(0);
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

it("keeps to the panel's height and scrolls, however many there are", async () => {
  const h = athlete();
  cache(
    h,
    Array.from({ length: 20 }, (_, i) => makeWorkout(`${i}`)),
  );
  const v = await opened(h);
  const panel = () =>
    StyleSheet.flatten(v.getByTestId("quick-actions-panel").props.style)
      .maxHeight;
  const height = panel();
  expect(height).toEqual(expect.any(Number));
  expect(ids(v)).toHaveLength(21);
  await press(v, "quick-workouts-back");
  expect(panel()).toBe(height);
});

it("reads in German", async () => {
  setCurrentLanguage("de");
  const h = athlete();
  cache(h, [makeWorkout("1", { name: "Push" })]);
  const v = await opened(h);
  expect(v.getByText("Meine Workouts")).toBeTruthy();
  expect(v.getByText("Alle in der Bibliothek ansehen")).toBeTruthy();
  expect(v.getByLabelText("Zurück")).toBeTruthy();
  expect(v.getByLabelText(/^Push starten, 0 Übungen/)).toBeTruthy();
});

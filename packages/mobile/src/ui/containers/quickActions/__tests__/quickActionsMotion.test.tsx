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
import { act, fireEvent } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { useRef } from "react";
// eslint-disable-next-line import/first
import { BackHandler, StyleSheet } from "react-native";
// eslint-disable-next-line import/first
import * as Reanimated from "react-native-reanimated";
// eslint-disable-next-line import/first
import { WORKOUT_TABLES } from "@/adapters/storage";
// eslint-disable-next-line import/first
import { useQuickActions } from "@/state/quick-actions";
// eslint-disable-next-line import/first
import { useUserMode } from "@/state/user-mode";
// eslint-disable-next-line import/first
import type { TabSpec } from "@/ui/components/foundation/TabBar";
// eslint-disable-next-line import/first
import { IconHome } from "@/ui/components/icons";
// eslint-disable-next-line import/first
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { QUICK_ACTIONS_MS, QuickActionsBar } from "../QuickActionsBar";
// eslint-disable-next-line import/first
import { makeHarness, makeSession, makeWorkout, USER } from "./quickActionsKit";

/** PER-242: how the panel comes up out of P, and leaves. */

const TABS: TabSpec[] = ["index", "train"].map((id) => ({
  id,
  icon: IconHome,
  label: id,
}));
const bar = (mode: "athlete" | "coach") => (
  <QuickActionsBar
    tabs={TABS}
    active="index"
    mode={mode}
    onChange={jest.fn()}
    testID="bar"
  />
);
// A panel on its way out is hidden from screen readers, so from plain queries.
const leaving = { includeHiddenElements: true };
const frame = "quick-actions-panel-frame";
const wait = (ms: number) =>
  act(async () => {
    await new Promise((done) => setTimeout(done, ms));
  });

let timing: jest.SpyInstance;

async function setup(harness = makeHarness()) {
  const view = renderWithTheme(harness.wrap(bar("athlete")));
  await settle();
  return { ...harness, ...view };
}
type View = Awaited<ReturnType<typeof setup>>;
const pressP = (v: View) => fireEvent.press(v.getByTestId("p-button"));
async function opened(harness?: ReturnType<typeof makeHarness>) {
  const v = await setup(harness);
  pressP(v);
  await settle();
  timing.mockClear();
  return v;
}

beforeEach(() => {
  jest.clearAllMocks();
  useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
  // The suite's mock hands out a new value every render; the real one doesn't.
  jest
    .spyOn(Reanimated, "useSharedValue")
    .mockImplementation(
      (init: unknown) => useRef({ value: init }).current as never,
    );
  timing = jest.spyOn(Reanimated, "withTiming");
});
afterEach(() => jest.restoreAllMocks());

it("comes up over 250ms, and leaves the same way", async () => {
  const v = await setup();
  expect(v.queryByTestId(frame, leaving)).toBeNull();
  timing.mockClear();
  pressP(v);
  expect(timing).toHaveBeenCalledTimes(1);
  expect(timing).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ duration: 250 }),
  );
  timing.mockClear();
  pressP(v);
  expect(timing).toHaveBeenCalledWith(
    0,
    expect.objectContaining({ duration: 250 }),
  );
  expect(v.getByText("Quick actions", leaving)).toBeTruthy();
  await wait(QUICK_ACTIONS_MS + 50);
  expect(v.queryByTestId(frame, leaving)).toBeNull();
  expect(v.queryByTestId("quick-actions-scrim", leaving)).toBeNull();
});

it("gives the page back at once: nothing leaving takes a tap", async () => {
  const v = await opened();
  expect(v.getByTestId(frame).props.pointerEvents).toBe("box-none");
  pressP(v);
  expect(v.getByTestId(frame, leaving).props.pointerEvents).toBe("none");
  expect(
    v.getByTestId("quick-actions-scrim-frame", leaving).props.pointerEvents,
  ).toBe("none");
  const box = v.getByTestId("bar").props;
  expect(StyleSheet.flatten(box.style)).toMatchObject({
    marginTop: -28,
    paddingTop: 28,
  });
  expect(box.accessibilityViewIsModal).toBe(false);
  expect(useQuickActions.getState().panelOpen).toBe(false);
  // Drawn, but not there for a screen reader.
  expect(v.queryByTestId(frame)).toBeNull();
});

it("goes where an action leads without waiting to leave", async () => {
  const v = await opened();
  fireEvent.press(v.getByTestId("quick-action-empty-workout"));
  expect(mockRouter.push).toHaveBeenCalledWith("/(app)/session");
  expect(v.getByTestId(frame, leaving)).toBeTruthy();
});

it("opened again while it leaves, it stays", async () => {
  const v = await opened();
  pressP(v);
  await wait(QUICK_ACTIONS_MS / 2);
  pressP(v);
  await wait(QUICK_ACTIONS_MS + 50);
  expect(v.getByText("Quick actions")).toBeTruthy();
  expect(v.getByTestId(frame).props.pointerEvents).toBe("box-none");
});

it("leaves Android back to the page as soon as it is closing", async () => {
  const remove = jest.fn();
  const add = jest
    .spyOn(BackHandler, "addEventListener")
    .mockReturnValue({ remove });
  const v = await opened();
  act(() => void add.mock.calls.at(-1)![1]({} as never));
  expect(v.getByTestId(frame, leaving)).toBeTruthy();
  expect(remove).toHaveBeenCalledTimes(1);
});

it("stops reading when it closes, and leaves as it was", async () => {
  const v = await opened();
  const cacheOne = () =>
    act(async () => {
      v.storage.cacheWorkoutsList(USER, "mine", [makeWorkout("1")], null);
      v.storage.cacheWorkoutsList(USER, "assigned", [], null);
      v.storage.emitChange(...WORKOUT_TABLES);
    });
  pressP(v);
  v.rerender(v.wrap(bar("coach")));
  await cacheOne();
  expect(v.getByText("Your workouts", leaving)).toBeTruthy();
  expect(v.queryByText("Your 1 workout", leaving)).toBeNull();
  expect(v.queryByText("Train a client now", leaving)).toBeNull();
});

it("the workout's clock moves nothing", async () => {
  const harness = makeHarness();
  harness.storage.cacheActiveSession(USER, makeSession());
  const v = await opened(harness);
  const clock = () =>
    v.getByTestId("p-button-timer", leaving).props.children as string;
  pressP(v);
  await wait(QUICK_ACTIONS_MS + 50);
  timing.mockClear();
  const before = clock();
  await wait(1200);
  expect(clock()).not.toBe(before);
  expect(timing).not.toHaveBeenCalled();
});

it("with Reduce Motion on, it is just there, and just gone", async () => {
  jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
  const v = await opened();
  pressP(v);
  expect(timing).toHaveBeenCalledWith(
    0,
    expect.objectContaining({ duration: 0 }),
  );
  await wait(0);
  expect(v.queryByTestId(frame, leaving)).toBeNull();
});

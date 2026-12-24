const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  dismissTo: jest.fn(),
};
let mockSegments: string[] = [];
jest.mock("expo-router", () => ({
  router: {
    push: (...a: unknown[]) => mockRouter.push(...a),
    navigate: (...a: unknown[]) => mockRouter.navigate(...a),
    dismissTo: (...a: unknown[]) => mockRouter.dismissTo(...a),
  },
  useRouter: () => mockRouter,
  useSegments: () => mockSegments,
}));
let mockNearby = true;
jest.mock("@/domain/models/togetherNearby", () => ({
  get TOGETHER_NEARBY_ENABLED() {
    return mockNearby;
  },
}));

// eslint-disable-next-line import/first
import { act, fireEvent, waitFor } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { BackHandler, StyleSheet } from "react-native";
// eslint-disable-next-line import/first
import { WORKOUT_TABLES } from "@/adapters/storage";
// eslint-disable-next-line import/first
import { localDayISO } from "@/shared/utils/date";
// eslint-disable-next-line import/first
import { useFuelSheets } from "@/state/fuel-sheets";
// eslint-disable-next-line import/first
import { useHomeSheets } from "@/state/home-sheets";
// eslint-disable-next-line import/first
import { usePlanSheets } from "@/state/plan-sheets";
// eslint-disable-next-line import/first
import { useQuickActions } from "@/state/quick-actions";
// eslint-disable-next-line import/first
import { useUserMode } from "@/state/user-mode";
// eslint-disable-next-line import/first
import type { TabSpec } from "@/ui/components/foundation/TabBar";
// eslint-disable-next-line import/first
import { IconHome } from "@/ui/components/icons";
// eslint-disable-next-line import/first
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
// eslint-disable-next-line import/first
import { color } from "@/ui/theme";
// eslint-disable-next-line import/first
import { COACH_TABS } from "@/ui/navigation/coachTabs";
// eslint-disable-next-line import/first
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";
// eslint-disable-next-line import/first
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { QuickActionsBar } from "../QuickActionsBar";
// eslint-disable-next-line import/first
import {
  makeHarness,
  makeSession,
  makeSub,
  makeWorkout,
  USER,
} from "./quickActionsKit";

/** PER-242, canvas FA6–FA8 and FC5–FC7: P in the tab bar and what it opens. */

const ATHLETE_TABS: TabSpec[] = ["index", "train", "fuel", "you"].map((id) => ({
  id,
  icon: IconHome,
  label: id,
}));

const onChange = jest.fn();

function bar(mode: "athlete" | "coach", active = "index") {
  return (
    <QuickActionsBar
      tabs={mode === "coach" ? COACH_TABS : ATHLETE_TABS}
      active={active}
      mode={mode}
      onChange={onChange}
      testID="bar"
    />
  );
}

/** Renders the bar and lets its first loads finish. */
async function setup(
  mode: "athlete" | "coach",
  {
    harness = makeHarness(),
    active,
  }: { harness?: ReturnType<typeof makeHarness>; active?: string } = {},
) {
  const view = renderWithTheme(harness.wrap(bar(mode, active)));
  await settle();
  return { ...harness, ...view };
}

type View = Awaited<ReturnType<typeof setup>>;

/** Presses P and lets what the panel loads finish. */
async function openPanel(v: View) {
  fireEvent.press(v.getByTestId("p-button"));
  await settle();
}
// The clock is hidden from screen readers: P's own label says it.
const hidden = { includeHiddenElements: true };
const timer = (v: View) => v.queryByTestId("p-button-timer", hidden);
const textOf = (v: View, id: string): string => {
  const read = (n: unknown): string =>
    typeof n === "string"
      ? n
      : (n as { children: unknown[] }).children.map(read).join("");
  return read(v.getByTestId(id));
};
const label = (v: View) =>
  v.getByTestId("p-button").props.accessibilityLabel as string;

async function pressAction(v: View, id: string) {
  await act(async () => {
    fireEvent.press(v.getByTestId(`quick-action-${id}`));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSegments = ["(app)", "(tabs)"];
  useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
  useQuickActions.setState({ sheet: null });
  useFuelSheets.setState({ sheet: null, date: "2026-01-01" });
  useHomeSheets.setState({ sheet: null });
  usePlanSheets.setState({ fuelSection: null, fuelDate: null });
  useTrainSegment.setState({ segment: "Training", pendingSegment: null });
});

describe("P and the panel", () => {
  it("opens and closes on P", async () => {
    const v = await setup("athlete");
    expect(label(v)).toBe("Quick log");
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    await openPanel(v);
    expect(v.getByTestId("quick-actions-panel")).toBeTruthy();
    expect(label(v)).toBe("Close quick actions");
    expect(v.getByTestId("p-button").props.accessibilityState).toMatchObject({
      expanded: true,
    });
    await openPanel(v);
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("takes no extra room: what stands above the bar is cancelled out", async () => {
    const v = await setup("athlete");
    const box = () => StyleSheet.flatten(v.getByTestId("bar").props.style);
    expect(box()).toMatchObject({ marginTop: -28, paddingTop: 28 });
    await openPanel(v);
    // The whole 844pt screen but the 94pt bar.
    expect(box()).toMatchObject({ marginTop: -750, paddingTop: 750 });
  });

  it("closes from the page behind it, and on a screen reader's escape", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    fireEvent.press(v.getByTestId("quick-actions-scrim", hidden));
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    await openPanel(v);
    await act(async () => v.getByTestId("bar").props.onAccessibilityEscape());
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("Android's back button closes it, and only while it's open", async () => {
    const remove = jest.fn();
    const add = jest
      .spyOn(BackHandler, "addEventListener")
      .mockReturnValue({ remove });
    const v = await setup("athlete");
    expect(add).not.toHaveBeenCalled();
    await openPanel(v);
    const onBack = add.mock.calls[0]![1];
    act(() => {
      expect(onBack({} as never)).toBe(true);
    });
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    expect(remove).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });

  it("a tab tap closes it, even on the open tab, and still reaches the tabs", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    fireEvent.press(v.getByTestId("tabbar-tab-index"));
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    expect(onChange).toHaveBeenCalledWith("index");
  });

  it("closes when the app goes somewhere else or changes mode", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    mockSegments = ["(app)", "notifications"];
    v.rerender(v.wrap(bar("athlete")));
    await settle();
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    await openPanel(v);
    v.rerender(v.wrap(bar("coach")));
    await settle();
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });
});

describe("athlete actions (FA7)", () => {
  it("lists the five, with no water, sleep or Talk to log", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    const rows = v
      .getAllByTestId(/^quick-action-/)
      .map((r) => r.props.testID)
      .filter((id, i, all) => all.indexOf(id) === i);
    expect(rows).toEqual([
      "quick-action-empty-workout",
      "quick-action-saved-workout",
      "quick-action-train-together",
      "quick-action-log-food",
      "quick-action-weigh-in",
    ]);
    expect(v.queryByText(/water|sleep|talk to log|scoped/i)).toBeNull();
    expect(v.queryByTestId("quick-actions-athlete-mode")).toBeNull();
  });

  it("starts an empty workout", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    await pressAction(v, "empty-workout");
    expect(mockRouter.push).toHaveBeenCalledWith("/(app)/session");
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("opens Library's workouts, with the number Library shows", async () => {
    const harness = makeHarness(
      makeSub({ tierName: "premium", isTrainerTier: false }),
    );
    harness.storage.cacheWorkoutsList(
      USER,
      "mine",
      // A Loadout copy is hidden in Library on this plan, so it isn't counted.
      [makeWorkout("1"), makeWorkout("2", { variationKind: "loadout" })],
      null,
    );
    harness.storage.cacheWorkoutsList(
      USER,
      "assigned",
      [makeWorkout("3"), makeWorkout("4")],
      null,
    );
    const v = await setup("athlete", { harness });
    await openPanel(v);
    await waitFor(() => expect(v.getByText("Your 3 workouts")).toBeTruthy());
    await pressAction(v, "saved-workout");
    expect(useTrainSegment.getState()).toMatchObject({
      segment: "Workouts",
      pendingSegment: "Workouts",
    });
    expect(mockRouter.navigate).toHaveBeenCalledWith("/(app)/(tabs)/train");
  });

  it("gives no number it can't stand behind", async () => {
    const harness = makeHarness();
    const v = await setup("athlete", { harness });
    await openPanel(v);
    // Never loaded on this phone.
    expect(v.getByText("Your workouts")).toBeTruthy();
    // A full page of 20 may have more behind it.
    await act(async () => {
      harness.storage.cacheWorkoutsList(
        USER,
        "mine",
        Array.from({ length: 20 }, (_, i) => makeWorkout(`m${i}`)),
        null,
      );
      harness.storage.cacheWorkoutsList(USER, "assigned", [], null);
      harness.storage.emitChange(...WORKOUT_TABLES);
    });
    expect(v.getByText("Your workouts")).toBeTruthy();
    await act(async () => {
      harness.storage.cacheWorkoutsList(USER, "mine", [makeWorkout("1")], null);
      harness.storage.emitChange(...WORKOUT_TABLES);
    });
    await waitFor(() => expect(v.getByText("Your 1 workout")).toBeTruthy());
  });

  it.each([
    [true, "Nearby or online, up to 4 people"],
    [false, "Online, up to 4 people"],
  ])("Train together opens Together (Nearby on: %s)", async (on, line) => {
    mockNearby = on;
    const v = await setup("athlete");
    await openPanel(v);
    expect(v.getByText(line)).toBeTruthy();
    await pressAction(v, "train-together");
    expect(useTrainSegment.getState().segment).toBe("Together");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/train");
  });

  it("Log food logs to today, even with an older day open in Fuel", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    await pressAction(v, "log-food");
    const today = localDayISO();
    expect(useFuelSheets.getState()).toMatchObject({
      sheet: "quickAdd",
      date: today,
    });
    expect(usePlanSheets.getState()).toMatchObject({
      fuelSection: "log",
      fuelDate: today,
    });
  });

  it("Weigh in opens the weigh-in sheet", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    await pressAction(v, "weigh-in");
    expect(useHomeSheets.getState().sheet).toBe("weighIn");
  });
});

it.each([
  ["athlete", color.$primary],
  ["coach", color.$accentTrainer],
] as const)(
  "in %s mode every action's icon is the accent",
  async (mode, accent) => {
    useUserMode.setState({ mode, isTrainerEligible: true });
    const v = await setup(mode);
    await openPanel(v);
    const rows = v
      .getAllByTestId(/^quick-action-/)
      .filter((n) => typeof n.type === "string");
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const row of rows) {
      const [icon] = row.findAll(
        (n) => typeof n.props.strokeWidth === "number",
      );
      expect([row.props.testID, icon!.props.color]).toEqual([
        row.props.testID,
        accent,
      ]);
      // As drawn, not only as asked for.
      const drawn = row
        .findAll((n) => typeof n.type === "string")
        .map((n) => n.props.stroke)
        .find((stroke) => stroke !== undefined);
      expect(drawn).toBe(accent);
    }
  },
);

describe("Coach mode for an athlete who coaches", () => {
  it("isn't offered to an athlete who doesn't coach", async () => {
    const v = await setup("athlete");
    await openPanel(v);
    expect(v.getByText("Quick actions")).toBeTruthy();
    expect(v.queryByTestId("quick-actions-coach-mode")).toBeNull();
    expect(v.queryByText("Coach mode")).toBeNull();
  });

  it("switches, closes the panel and lands on the first tab", async () => {
    useUserMode.setState({ mode: "athlete", isTrainerEligible: true });
    const v = await setup("athlete", { active: "train" });
    await openPanel(v);
    expect(v.queryByText("Athlete mode")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByRole("button", { name: "Coach mode" }));
    });
    expect(useUserMode.getState().mode).toBe("coach");
    expect(mockRouter.dismissTo.mock.calls).toEqual([["/(app)/(tabs)"]]);
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("goes away if they stop coaching while the panel is open", async () => {
    useUserMode.setState({ mode: "athlete", isTrainerEligible: true });
    const v = await setup("athlete");
    await openPanel(v);
    expect(v.getByText("Coach mode")).toBeTruthy();
    act(() => useUserMode.getState().setEligibility(false));
    expect(v.queryByText("Coach mode")).toBeNull();
  });
});

describe("a workout running (FA8, FC7)", () => {
  async function running(
    mode: "athlete" | "coach",
    over: Parameters<typeof makeSession>[0] = {},
  ) {
    const harness = makeHarness();
    harness.storage.cacheActiveSession(USER, makeSession(over));
    const v = await setup(mode, { harness });
    await waitFor(() => expect(timer(v)).toBeTruthy());
    return v;
  }

  it("P carries the clock, and its label says so", async () => {
    const v = await running("athlete");
    expect(timer(v)!.props.children).toMatch(/^32:1\d$/);
    expect(v.getByTestId("p-button-ring")).toBeTruthy();
    expect(label(v)).toMatch(/^Workout in progress, 32:1\d\. Quick log$/);
    await openPanel(v);
    expect(timer(v)).toBeNull();
    expect(v.queryByTestId("p-button-ring")).toBeNull();
  });

  it("offers to open it, and holds only the start actions", async () => {
    const v = await running("athlete");
    await openPanel(v);
    expect(v.getByText("In progress")).toBeTruthy();
    expect(v.getByText("Push A")).toBeTruthy();
    expect(textOf(v, "quick-actions-running-detail")).toMatch(
      /^32:1\d · 2 of 4 exercises$/,
    );
    expect(v.getByText("Finish or discard it to start another.")).toBeTruthy();
    const disabled = (id: string) =>
      v.getByTestId(`quick-action-${id}`).props.accessibilityState?.disabled;
    for (const id of ["empty-workout", "saved-workout", "train-together"]) {
      expect(disabled(id)).toBe(true);
      await pressAction(v, id);
    }
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(disabled("log-food")).toBe(false);
    expect(disabled("weigh-in")).toBe(false);

    fireEvent.press(v.getByTestId("quick-actions-open-running"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/session?sessionId=s-1",
    );
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("a client's session names them, and holds only Train a client now", async () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const v = await running("coach", {
      name: "Lower Body B",
      withClient: { id: "c-1", name: "Sam Patel", initials: "SP" },
    });
    expect(label(v)).toMatch(
      /^Workout in progress, 32:1\d\. Coach quick actions$/,
    );
    await openPanel(v);
    expect(v.getByText("In session")).toBeTruthy();
    expect(v.getByText("Sam Patel · Lower Body B")).toBeTruthy();
    expect(textOf(v, "quick-actions-running-detail")).toMatch(
      /^32:1\d · logging for Sam$/,
    );
    expect(v.getByText("Open session")).toBeTruthy();
    const held = v
      .getAllByRole("button")
      .filter((b) => b.props.accessibilityState?.disabled)
      .map((b) => b.props.testID);
    expect(held).toEqual(["quick-action-train-client"]);
  });

  it("a client with no name yet still reads properly", async () => {
    const v = await running("coach", {
      name: "Lower Body B",
      withClient: { id: "c-1", name: "", initials: "?" },
    });
    await openPanel(v);
    expect(textOf(v, "quick-actions-running-title")).toBe("Lower Body B");
    expect(textOf(v, "quick-actions-running-detail")).toMatch(
      /logging for your client$/,
    );
  });
});

describe("coach actions (FC6)", () => {
  beforeEach(() =>
    useUserMode.setState({ mode: "coach", isTrainerEligible: true }),
  );

  async function coach(sub = makeSub(), active?: string) {
    const harness = makeHarness(sub);
    harness.api.trainerClients = makeTrainerClients();
    const v = await setup("coach", { harness, active });
    await openPanel(v);
    // The plan and the clients have loaded.
    await waitFor(() =>
      expect(harness.storage.getCachedTrainerClients(USER)).not.toBeNull(),
    );
    await act(async () => {});
    return v;
  }

  it("lists the five, and doesn't offer groups, which don't exist", async () => {
    const v = await coach();
    for (const text of [
      "Train a client now",
      "Schedule a session",
      "Message a client",
      "Add a client",
      "Log a client's weight",
    ]) {
      expect(v.getByText(text)).toBeTruthy();
    }
    expect(v.queryByText(/group/i)).toBeNull();
  });

  it.each([
    ["train-client", "train"],
    ["schedule-session", "schedule"],
    ["message-client", "message"],
    ["log-client-weight", "weight"],
  ])("%s opens its sheet", async (row, sheet) => {
    const v = await coach();
    await pressAction(v, row);
    expect(useQuickActions.getState().sheet).toBe(sheet);
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
  });

  it("Add a client opens the add flow", async () => {
    const v = await coach();
    await pressAction(v, "add-client");
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/(app)/coach-clients/add",
    });
  });

  it("with no seat left, Add a client goes to Clients, which says why", async () => {
    const v = await coach(makeSub({ trainerClientLimit: 1 }));
    await pressAction(v, "add-client");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/clients");
  });

  it("a plan without clients goes to Clients from every client action", async () => {
    const v = await coach(makeSub({ tierName: "free", isTrainerTier: false }));
    await pressAction(v, "train-client");
    expect(useQuickActions.getState().sheet).toBeNull();
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/clients");
  });

  it("Athlete mode switches, landing on the first tab", async () => {
    const v = await coach(makeSub(), "clients");
    expect(v.queryByText("Coach mode")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByTestId("quick-actions-athlete-mode"));
    });
    expect(useUserMode.getState().mode).toBe("athlete");
    expect(mockRouter.dismissTo.mock.calls).toEqual([["/(app)/(tabs)"]]);
  });
});

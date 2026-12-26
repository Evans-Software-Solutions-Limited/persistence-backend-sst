/**
 * Navigation acceptance-flow integration test (14-navigation Phase 14.9).
 *
 * Automates as much of the manual e2e acceptance gate as the jsdom test env
 * allows — the cross-cutting flow that no single phase's unit tests cover:
 *
 *   athlete: Home · Train (Workouts|Exercises) · Fuel · You
 *   trainer: open drawer → switch to coach → Today · Clients · Library · You
 *
 * Spec: specs/14-navigation/tasks.md T-14.9.4 + Acceptance gate
 *       specs/14-navigation/requirements.md STORY-001, STORY-002, STORY-003,
 *       STORY-005
 *
 * The TabsLayout + Train hub are exercised via their mode-driven specs; the
 * drawer + mode-switch via the slices + useModeSwitch handler. Per-screen
 * content (owned by 04/06/08/10/13) is out of scope and stubbed.
 */

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
// PER-242: P reads the phone's running workout; `QuickActionsBar` tests that.
jest.mock("@/ui/hooks/useRunningWorkout", () => ({
  useRunningWorkout: () => null,
}));
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react");
  function Tabs(props: {
    children: React.ReactNode;
    tabBar?: (p: unknown) => React.ReactNode;
  }) {
    const names = ["index", "you", "train", "fuel", "clients", "programs"];
    const navigation = { navigate: mockNavigate };
    const tabBarNode = props.tabBar
      ? props.tabBar({
          state: {
            index: 0,
            routes: names.map((name) => ({ name, key: name })),
          },
          descriptors: Object.fromEntries(
            names.map((name) => [name, { navigation }]),
          ),
          emitter: { emit: jest.fn(() => ({ defaultPrevented: false })) },
        })
      : null;
    return React.createElement(
      React.Fragment,
      null,
      tabBarNode,
      props.children,
    );
  }
  function TabsScreen() {
    return null;
  }
  Tabs.Screen = TabsScreen;
  return {
    Tabs,
    unstable_useIsNavigating: () => false,
    useSegments: () => ["(app)", "(tabs)"],
    router: { navigate: mockNavigate, replace: mockReplace },
  };
});

// eslint-disable-next-line import/first
import { act, render, within } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { TamaguiProvider } from "@tamagui/core";
// eslint-disable-next-line import/first
import config from "../../tamagui.config";
// eslint-disable-next-line import/first
import { useDrawer } from "../../src/state/drawer";
// PER-242: the header's own data (name, unread counts) has its own test.
jest.mock("../../src/ui/navigation/TabChrome", () => ({
  TabChromeProvider: ({ children }: { children: unknown }) => children,
}));
// PER-126: no coaches here, so the athlete IA stays four tabs.
jest.mock("../../src/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: () => ({ coaches: [] }),
}));
// PER-130: Train's badge's due forms (none read here).
jest.mock("../../src/ui/hooks/useAthleteForms", () => ({
  useAthleteForms: () => ({ data: null, requests: [], locals: [] }),
}));
// PER-136: no chat connection or threads here.
jest.mock("../../src/ui/hooks/useChatSession", () => ({
  useChatSession: () => undefined,
}));
jest.mock("../../src/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: [] }),
}));
jest.mock("../../src/ui/hooks/useOnePhoneWaiting", () => ({
  useOnePhoneWaitingCount: () => 0,
}));
// eslint-disable-next-line import/first
import { useUserMode } from "../../src/state/user-mode";
// eslint-disable-next-line import/first
import TabsLayout from "../(app)/(tabs)/_layout";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function renderTabs() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <TamaguiProvider config={config} defaultTheme="dark">
        <TabsLayout />
      </TamaguiProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  mockNavigate.mockReset();
  mockReplace.mockReset();
  useUserMode.setState({
    mode: "athlete",
    isTrainerEligible: false,
    isEligibilityKnown: true,
  });
  useDrawer.setState({ open: false });
});

describe("navigation acceptance flow", () => {
  it("athlete sees Home / Train / Fuel / You", () => {
    const { getByTestId } = renderTabs();
    const bar = within(getByTestId("nav-tab-bar"));
    for (const label of ["Home", "Train", "Fuel", "You"]) {
      expect(bar.getByText(label)).toBeTruthy();
    }
    expect(bar.queryByText("Clients")).toBeNull();
  });

  it("the avatar trigger contract: openDrawer flips the drawer slice", () => {
    // The avatar in every screen header calls useDrawer().openDrawer (the
    // slot + hook this spec ships). The drawer body is 08's.
    expect(useDrawer.getState().open).toBe(false);
    act(() => {
      useDrawer.getState().openDrawer();
    });
    expect(useDrawer.getState().open).toBe(true);
  });

  it("an eligible trainer switching to coach sees Today / Clients / Library / You", async () => {
    // Eligibility resolved (trainer tier) → switchTo('coach') takes effect.
    await act(async () => {
      useUserMode.setState({ isTrainerEligible: true });
      await useUserMode.getState().switchTo("coach");
    });

    const { getByTestId } = renderTabs();
    const bar = within(getByTestId("nav-tab-bar"));
    for (const label of ["Today", "Clients", "Library", "You"]) {
      expect(bar.getByText(label)).toBeTruthy();
    }
    expect(bar.queryByText("Train")).toBeNull();
    expect(bar.queryByText("Fuel")).toBeNull();
    // The mode pill says COACH.
    expect(
      within(getByTestId("tabbar-mode-pill")).getByText("COACH"),
    ).toBeTruthy();
  });

  it("a non-eligible athlete cannot switch to coach (stays athlete IA)", async () => {
    await act(async () => {
      await useUserMode.getState().switchTo("coach");
    });
    expect(useUserMode.getState().mode).toBe("athlete");

    const { getByTestId } = renderTabs();
    const bar = within(getByTestId("nav-tab-bar"));
    expect(bar.getByText("Train")).toBeTruthy();
    expect(bar.queryByText("Clients")).toBeNull();
  });
});

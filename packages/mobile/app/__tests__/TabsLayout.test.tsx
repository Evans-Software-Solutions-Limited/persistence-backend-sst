/**
 * Tabs layout tests — Option 3 mode-aware routing (14-navigation Phase 14.4).
 *
 * Two concerns:
 *  1. Route registration: all six tab routes stay registered as
 *     <Tabs.Screen>; the active mode decides which are VISIBLE via
 *     `options.href` (null hides while keeping the route navigable).
 *  2. The visible tab spec: athlete → Home/Train/Fuel/You,
 *     coach → Today/Clients/Library/Messages/You (PER-129 K shell) — driven
 *     by useUserMode().mode.
 *
 * Spec: specs/14-navigation/design.md § <TabsLayout> + § Route registration
 *       specs/14-navigation/requirements.md STORY-001, STORY-002, STORY-003
 *       specs/14-navigation/tasks.md T-14.4.1, T-14.4.4 (STORY-009 AC 9.3)
 */

// Capture every <Tabs.Screen> mounted under <Tabs> so we can assert on the
// per-tab `options.href` (the visibility hinge). Also capture the `tabBar`
// render prop so we can render the custom NavTabBar in isolation.
type CapturedScreen = {
  name: string;
  href: string | null | undefined;
  title: string;
  options: unknown;
};

const capturedScreens: CapturedScreen[] = [];
const capturedNavigatorConfigs: {
  screenOptions: unknown;
  tabBar: unknown;
}[] = [];

jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react");
  function Tabs(props: {
    children: React.ReactNode;
    tabBar?: (p: unknown) => React.ReactNode;
    screenOptions?: unknown;
  }) {
    capturedNavigatorConfigs.push({
      screenOptions: props.screenOptions,
      tabBar: props.tabBar,
    });
    // Render the custom tabBar with a minimal navigation state so the
    // visible-tab assertions can exercise it. The route names mirror the
    // registered screens; index 0 is active.
    const names = [
      "index",
      "you",
      "train",
      "fuel",
      "clients",
      "programs",
      "library",
      "messages",
    ];
    const navigation = { navigate: jest.fn() };
    const tabBarNode = props.tabBar
      ? props.tabBar({
          state: {
            index: 0,
            routes: names.map((name) => ({ name, key: name })),
          },
          descriptors: Object.fromEntries(
            names.map((name) => [name, { navigation }]),
          ),
          emitter: { emit: jest.fn() },
        })
      : null;
    return React.createElement(
      React.Fragment,
      null,
      tabBarNode,
      props.children,
    );
  }
  function TabsScreen(props: {
    name: string;
    options?: { href?: string | null; title?: string };
  }) {
    capturedScreens.push({
      name: props.name,
      href: props.options?.href,
      title: props.options?.title ?? "",
      options: props.options,
    });
    return null;
  }
  Tabs.Screen = TabsScreen;
  return { Tabs };
});

// Drive the mode by hand.
type MockModeReturn = "athlete" | "coach";
const mockMode = jest.fn<MockModeReturn, []>();
jest.mock("../../src/state/user-mode", () => ({
  useUserMode: (
    selector: (s: {
      mode: MockModeReturn;
      isTrainerEligible: boolean;
    }) => unknown,
  ) =>
    selector({ mode: mockMode(), isTrainerEligible: mockMode() === "coach" }),
}));

// PER-242: the header's own data (name, unread counts) has its own test.
jest.mock("../../src/ui/navigation/TabChrome", () => ({
  TabChromeProvider: ({ children }: { children: unknown }) => children,
}));

// PER-126: the athlete's coaches decide whether the Coach tab shows.
type MockCoach = { relationshipId: string; due: { forms: number } };
const mockCoaches: { list: MockCoach[] } = { list: [] };
const mockUseMyCoaches = jest.fn((_opts?: { enabled?: boolean }) => ({
  coaches: mockCoaches.list,
}));
jest.mock("../../src/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: (opts?: { enabled?: boolean }) => mockUseMyCoaches(opts),
}));

// PER-130: the athlete's due forms (null until read → the server's count).
type MockForms = {
  data: object | null;
  requests: { id: string }[];
  locals: {
    requestId: string;
    closed: boolean;
    submittedAt: string | null;
    rejected: unknown;
  }[];
};
const mockForms: { value: MockForms } = {
  value: { data: null, requests: [], locals: [] },
};
jest.mock("../../src/ui/hooks/useAthleteForms", () => ({
  useAthleteForms: () => mockForms.value,
}));

// PER-136: the chat session and the cached threads (Messages badge).
const mockChatSession = jest.fn();
const mockChat: { threads: { unread: number }[] } = { threads: [] };
jest.mock("../../src/ui/hooks/useChatSession", () => ({
  useChatSession: (opts: unknown) => mockChatSession(opts),
}));
jest.mock("../../src/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: mockChat.threads }),
}));

// eslint-disable-next-line import/first
import { fireEvent, render, within } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { TamaguiProvider } from "@tamagui/core";
// eslint-disable-next-line import/first
import config from "../../tamagui.config";
// eslint-disable-next-line import/first
import TabsLayout, {
  ACTIVE_WORKOUT_BAR_GAP,
  ATHLETE_TABS,
  COACH_TABS,
  NavTabBar,
  athleteTabsWithCoach,
  coachTabsWithUnread,
  TAB_BAR_BOTTOM_GAP,
  TAB_BAR_CONTENT_HEIGHT,
  tabBarHeight,
} from "../(app)/(tabs)/_layout";

const safeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function renderLayout() {
  return render(
    <SafeAreaProvider initialMetrics={safeAreaMetrics}>
      <TamaguiProvider config={config} defaultTheme="dark">
        <TabsLayout />
      </TamaguiProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  capturedScreens.length = 0;
  capturedNavigatorConfigs.length = 0;
  mockMode.mockReset();
  mockMode.mockReturnValue("athlete");
  mockCoaches.list = [];
  mockUseMyCoaches.mockClear();
});

describe("TabsLayout — route registration", () => {
  it("keeps navigator configuration identities stable across unrelated renders", () => {
    const view = renderLayout();
    const firstNavigator = capturedNavigatorConfigs.at(-1)!;
    const firstScreens = new Map(
      capturedScreens.slice(-9).map((screen) => [screen.name, screen]),
    );

    view.rerender(
      <SafeAreaProvider initialMetrics={safeAreaMetrics}>
        <TamaguiProvider config={config} defaultTheme="dark">
          <TabsLayout />
        </TamaguiProvider>
      </SafeAreaProvider>,
    );

    const secondNavigator = capturedNavigatorConfigs.at(-1)!;
    const secondScreens = new Map(
      capturedScreens.slice(-9).map((screen) => [screen.name, screen]),
    );
    expect(secondNavigator.screenOptions).toBe(firstNavigator.screenOptions);
    expect(secondNavigator.tabBar).toBe(firstNavigator.tabBar);
    for (const name of [
      "index",
      "you",
      "train",
      "fuel",
      "clients",
      "programs",
      "library",
      "messages",
      "coach",
    ]) {
      expect(secondScreens.get(name)?.options).toBe(
        firstScreens.get(name)?.options,
      );
    }
  });

  it("registers all nine tab routes regardless of mode", () => {
    renderLayout();
    const names = capturedScreens.map((s) => s.name).sort();
    expect(names).toEqual(
      [
        "index",
        "you",
        "train",
        "fuel",
        "clients",
        "programs",
        "library",
        "messages",
        "coach",
      ].sort(),
    );
  });

  it("athlete mode: athlete tabs visible, coach tabs hidden (href: null)", () => {
    mockMode.mockReturnValue("athlete");
    renderLayout();
    const byName = Object.fromEntries(
      capturedScreens.map((s) => [s.name, s.href]),
    );
    // Visible (href undefined → default route).
    expect(byName.index).toBeUndefined();
    expect(byName.train).toBeUndefined();
    expect(byName.fuel).toBeUndefined();
    expect(byName.you).toBeUndefined();
    // Hidden (href null).
    expect(byName.clients).toBeNull();
    expect(byName.programs).toBeNull();
    // PER-129: the K shell's Library and Messages are coach-only.
    expect(byName.library).toBeNull();
    expect(byName.messages).toBeNull();
    // Not coached: no Coach tab (PER-126).
    expect(byName.coach).toBeNull();
  });

  it("coach mode: coach tabs visible, athlete-only tabs hidden (href: null)", () => {
    mockMode.mockReturnValue("coach");
    renderLayout();
    const byName = Object.fromEntries(
      capturedScreens.map((s) => [s.name, s.href]),
    );
    // Visible (PER-129 K shell).
    expect(byName.index).toBeUndefined();
    expect(byName.clients).toBeUndefined();
    expect(byName.library).toBeUndefined();
    expect(byName.messages).toBeUndefined();
    expect(byName.you).toBeUndefined();
    // Hidden: the old Programs tab redirects to Library → Programmes.
    expect(byName.programs).toBeNull();
    expect(byName.train).toBeNull();
    expect(byName.fuel).toBeNull();
    expect(byName.coach).toBeNull();
  });

  it("coach mode hides the athlete Coach tab even when coached, and doesn't fetch coaches", () => {
    mockMode.mockReturnValue("coach");
    mockCoaches.list = [{ relationshipId: "r1", due: { forms: 0 } }];
    renderLayout();
    const coach = capturedScreens.find((s) => s.name === "coach");
    expect(coach?.href).toBeNull();
    expect(mockUseMyCoaches).toHaveBeenCalledWith({ enabled: false });
  });
});

describe("TabsLayout — Coach tab (PER-126, C2e)", () => {
  it("appears while coached: Home · Train · Fuel · Coach · You", () => {
    mockCoaches.list = [{ relationshipId: "r1", due: { forms: 0 } }];
    const { getByTestId } = renderLayout();
    const coach = capturedScreens.find((s) => s.name === "coach");
    expect(coach?.href).toBeUndefined();
    const bar = within(getByTestId("nav-tab-bar"));
    for (const label of ["Home", "Train", "Fuel", "Coach", "You"]) {
      expect(bar.getByText(label)).toBeTruthy();
    }
    expect(mockUseMyCoaches).toHaveBeenCalledWith({ enabled: true });
  });

  it("goes when the last coach ends coaching", () => {
    mockCoaches.list = [{ relationshipId: "r1", due: { forms: 0 } }];
    const view = renderLayout();
    expect(
      within(view.getByTestId("nav-tab-bar")).getByText("Coach"),
    ).toBeTruthy();
    mockCoaches.list = [];
    view.rerender(
      <SafeAreaProvider initialMetrics={safeAreaMetrics}>
        <TamaguiProvider config={config} defaultTheme="dark">
          <TabsLayout />
        </TamaguiProvider>
      </SafeAreaProvider>,
    );
    expect(
      within(view.getByTestId("nav-tab-bar")).queryByText("Coach"),
    ).toBeNull();
    expect(
      capturedScreens.filter((s) => s.name === "coach").at(-1)?.href,
    ).toBeNull();
  });

  it("badges the forms due across every coach (C11k), none at zero", () => {
    expect(athleteTabsWithCoach(0).map((t) => t.id)).toEqual([
      "index",
      "train",
      "fuel",
      "coach",
      "you",
    ]);
    expect(athleteTabsWithCoach(0)[3]!.badge).toBeUndefined();
    expect(athleteTabsWithCoach(3)[3]!.badge).toBe("3");

    mockCoaches.list = [
      { relationshipId: "r1", due: { forms: 2 } },
      { relationshipId: "r2", due: { forms: 1 } },
    ];
    const { getByTestId } = renderLayout();
    expect(within(getByTestId("nav-tab-bar")).getByText("3")).toBeTruthy();
  });

  it("once the forms are read, the badge counts those still to fill in on this phone (PER-130)", () => {
    mockCoaches.list = [{ relationshipId: "r1", due: { forms: 0 } }];
    mockForms.value = {
      data: {},
      requests: [{ id: "a" }, { id: "b" }, { id: "c" }],
      // "c" was sent offline: it no longer counts.
      locals: [
        {
          requestId: "c",
          closed: false,
          submittedAt: "2026-11-26T08:00:00Z",
          rejected: null,
        },
      ],
    };
    try {
      const { getByTestId } = renderLayout();
      expect(within(getByTestId("nav-tab-bar")).getByText("2")).toBeTruthy();
    } finally {
      mockForms.value = { data: null, requests: [], locals: [] };
    }
  });
});

describe("TabsLayout — visible tab spec (STORY-009 AC 9.3)", () => {
  it("renders exactly the four athlete tabs with their labels", () => {
    mockMode.mockReturnValue("athlete");
    const { getByTestId } = renderLayout();
    const bar = within(getByTestId("nav-tab-bar"));
    for (const label of ["Home", "Train", "Fuel", "You"]) {
      expect(bar.getByText(label)).toBeTruthy();
    }
    // The athlete-only labels Clients/Programs are absent.
    expect(bar.queryByText("Clients")).toBeNull();
    expect(bar.queryByText("Programs")).toBeNull();
  });

  it("renders the five K-shell coach tabs with their labels (PER-129)", () => {
    mockMode.mockReturnValue("coach");
    const { getByTestId } = renderLayout();
    const bar = within(getByTestId("nav-tab-bar"));
    for (const label of ["Today", "Clients", "Library", "Messages", "You"]) {
      expect(bar.getByText(label)).toBeTruthy();
    }
    expect(COACH_TABS.map((t) => t.label)).toEqual([
      "Today",
      "Clients",
      "Library",
      "Messages",
      "You",
    ]);
    expect(bar.queryByText("Home")).toBeNull();
    expect(bar.queryByText("Programs")).toBeNull();
    expect(bar.queryByText("Train")).toBeNull();
    expect(bar.queryByText("Fuel")).toBeNull();
  });

  it("athlete mode is unchanged by the K shell", () => {
    mockMode.mockReturnValue("athlete");
    const { getByTestId } = renderLayout();
    const bar = within(getByTestId("nav-tab-bar"));
    expect(ATHLETE_TABS.map((t) => t.label)).toEqual([
      "Home",
      "Train",
      "Fuel",
      "You",
    ]);
    for (const label of ["Library", "Messages", "Today"]) {
      expect(bar.queryByText(label)).toBeNull();
    }
  });

  it("shows the COACH chrome dot only in coach mode", () => {
    mockMode.mockReturnValue("coach");
    const coach = renderLayout();
    expect(coach.getByTestId("tabbar-coach-dot")).toBeTruthy();

    capturedScreens.length = 0;
    mockMode.mockReturnValue("athlete");
    const athlete = renderLayout();
    expect(athlete.queryByTestId("tabbar-coach-dot")).toBeNull();
  });
});

describe("tab-bar safe-area contract (Phase 14.8)", () => {
  it("tabBarHeight = content (60) + inset + gap (8)", () => {
    expect(tabBarHeight(0)).toBe(TAB_BAR_CONTENT_HEIGHT + TAB_BAR_BOTTOM_GAP);
    expect(tabBarHeight(34)).toBe(
      TAB_BAR_CONTENT_HEIGHT + 34 + TAB_BAR_BOTTOM_GAP,
    );
  });

  it("exposes the documented contract constants for 05-active-session", () => {
    expect(TAB_BAR_CONTENT_HEIGHT).toBe(60);
    expect(TAB_BAR_BOTTOM_GAP).toBe(8);
    expect(ACTIVE_WORKOUT_BAR_GAP).toBe(12);
  });

  function renderNavTabBar(insetBottom: number) {
    const props = {
      state: { index: 0, routes: [{ name: "index", key: "index-key" }] },
      descriptors: { "index-key": { navigation: { navigate: jest.fn() } } },
      emitter: { emit: jest.fn() },
    } as never;
    return render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, left: 0, right: 0, bottom: insetBottom },
        }}
      >
        <TamaguiProvider config={config} defaultTheme="dark">
          <NavTabBar props={props} tabs={ATHLETE_TABS} mode="athlete" />
        </TamaguiProvider>
      </SafeAreaProvider>,
    );
  }

  it("pads the tab bar by insets.bottom + 8 on a home-indicator device", () => {
    const { getByTestId } = renderNavTabBar(34);
    const safeArea = getByTestId("nav-tab-bar-safe-area");
    expect(safeArea.props.style.paddingBottom).toBe(34 + TAB_BAR_BOTTOM_GAP);
    expect(getByTestId("nav-tab-bar")).toBeTruthy();
  });

  it("pads naturally (no artificial inflation) on a no-home-indicator device", () => {
    const { getByTestId } = renderNavTabBar(0);
    const safeArea = getByTestId("nav-tab-bar-safe-area");
    // bottom inset 0 → just the float gap, no inflation.
    expect(safeArea.props.style.paddingBottom).toBe(TAB_BAR_BOTTOM_GAP);
  });
});

describe("NavTabBar — tabPress contract + stranded-route guard (review #87)", () => {
  type NavMock = {
    navigate: jest.Mock;
    emit: jest.Mock;
  };

  function renderNavTabBar({
    activeIndex,
    routeNames,
    tabs,
    mode,
    emitResult = { defaultPrevented: false },
  }: {
    activeIndex: number;
    routeNames: string[];
    tabs: typeof ATHLETE_TABS;
    mode: "athlete" | "coach";
    emitResult?: { defaultPrevented: boolean };
  }) {
    const navigation: NavMock = {
      navigate: jest.fn(),
      emit: jest.fn(() => emitResult),
    };
    const props = {
      state: {
        index: activeIndex,
        routes: routeNames.map((name) => ({ name, key: `${name}-key` })),
      },
      descriptors: {
        [`${routeNames[activeIndex]}-key`]: {
          navigation: { navigate: navigation.navigate },
        },
      },
      emitter: { emit: navigation.emit },
    } as never;
    const utils = render(
      <SafeAreaProvider initialMetrics={safeAreaMetrics}>
        <TamaguiProvider config={config} defaultTheme="dark">
          <NavTabBar props={props} tabs={tabs} mode={mode} />
        </TamaguiProvider>
      </SafeAreaProvider>,
    );
    return { ...utils, navigation };
  }

  const ATHLETE_ROUTES = [
    "index",
    "you",
    "train",
    "fuel",
    "clients",
    "programs",
  ];

  it("emits a cancellable tabPress then navigates on tapping a non-focused tab", () => {
    const { getByTestId, navigation } = renderNavTabBar({
      activeIndex: 0, // index
      routeNames: ATHLETE_ROUTES,
      tabs: ATHLETE_TABS,
      mode: "athlete",
    });
    fireEvent.press(getByTestId("tabbar-tab-train"));
    expect(navigation.emit).toHaveBeenCalledWith({
      type: "tabPress",
      target: "train-key",
      canPreventDefault: true,
    });
    expect(navigation.navigate).toHaveBeenCalledWith("train");
  });

  it("does NOT navigate when tabPress is defaultPrevented", () => {
    const { getByTestId, navigation } = renderNavTabBar({
      activeIndex: 0,
      routeNames: ATHLETE_ROUTES,
      tabs: ATHLETE_TABS,
      mode: "athlete",
      emitResult: { defaultPrevented: true },
    });
    fireEvent.press(getByTestId("tabbar-tab-train"));
    expect(navigation.emit).toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("re-tapping the focused tab emits but does not navigate", () => {
    const { getByTestId, navigation } = renderNavTabBar({
      activeIndex: 0, // index is focused
      routeNames: ATHLETE_ROUTES,
      tabs: ATHLETE_TABS,
      mode: "athlete",
    });
    fireEvent.press(getByTestId("tabbar-tab-index"));
    expect(navigation.emit).toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("redirects to index when the focused route is filtered out by the active mode", () => {
    // Watchdog demoted coach→athlete while parked on /clients: clients is no
    // longer in ATHLETE_TABS, so the guard redirects to Home.
    const { navigation } = renderNavTabBar({
      activeIndex: 4, // clients
      routeNames: ATHLETE_ROUTES,
      tabs: ATHLETE_TABS,
      mode: "athlete",
    });
    expect(navigation.navigate).toHaveBeenCalledWith("index");
  });

  it("does not redirect when the focused route exists in the active mode", () => {
    const { navigation } = renderNavTabBar({
      activeIndex: 4, // clients
      routeNames: ATHLETE_ROUTES,
      tabs: COACH_TABS, // coach mode — clients is valid
      mode: "coach",
    });
    expect(navigation.navigate).not.toHaveBeenCalledWith("index");
  });

  it("leaves the old Programs route to its own Library redirect in coach mode (PER-129)", () => {
    const { navigation } = renderNavTabBar({
      activeIndex: 5, // programs
      routeNames: ATHLETE_ROUTES,
      tabs: COACH_TABS,
      mode: "coach",
    });
    expect(navigation.navigate).not.toHaveBeenCalledWith("index");
  });

  it("still sends an athlete parked on the old Programs route Home", () => {
    const { navigation } = renderNavTabBar({
      activeIndex: 5, // programs
      routeNames: ATHLETE_ROUTES,
      tabs: ATHLETE_TABS,
      mode: "athlete",
    });
    expect(navigation.navigate).toHaveBeenCalledWith("index");
  });
});

describe("PER-136 Messages badge and chat session", () => {
  afterEach(() => {
    mockChat.threads = [];
  });

  it("the badge counts threads with unread messages, hidden at zero", () => {
    expect(coachTabsWithUnread(0)).toBe(COACH_TABS);
    expect(coachTabsWithUnread(3).find((t) => t.id === "messages")?.badge).toBe(
      "3",
    );
    expect(
      coachTabsWithUnread(3).find((t) => t.id === "today")?.badge,
    ).toBeUndefined();
  });

  it("coach: one chat session, no Stream push, badge on Messages", () => {
    mockMode.mockReturnValue("coach");
    mockChat.threads = [{ unread: 2 }, { unread: 0 }, { unread: 1 }];
    const { getByTestId } = renderLayout();
    expect(mockChatSession).toHaveBeenLastCalledWith({
      enabled: true,
      registerPush: false,
    });
    expect(within(getByTestId("nav-tab-bar")).getByText("2")).toBeTruthy();
  });

  it("athlete with no coach: no session; coached athlete registers push", () => {
    mockMode.mockReturnValue("athlete");
    mockCoaches.list = [];
    renderLayout();
    expect(mockChatSession).toHaveBeenLastCalledWith({
      enabled: false,
      registerPush: true,
    });
    mockCoaches.list = [{ relationshipId: "r", due: { forms: 0 } }];
    renderLayout();
    expect(mockChatSession).toHaveBeenLastCalledWith({
      enabled: true,
      registerPush: true,
    });
    mockCoaches.list = [];
  });
});

/**
 * Tabs layout tests — Option 3 mode-aware routing (14-navigation Phase 14.4).
 *
 * Two concerns:
 *  1. Route registration: all six tab routes stay registered as
 *     <Tabs.Screen>; the active mode decides which are VISIBLE via
 *     `options.href` (null hides while keeping the route navigable).
 *  2. The visible tab spec: athlete → Home/Train/Fuel/You,
 *     coach → Today/Clients/Library/You (PER-242) — driven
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
  return {
    Tabs,
    unstable_useIsNavigating: () => false,
    useSegments: () => ["(app)", "(tabs)"],
  };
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

// The athlete's coaches: whose messages count on Train.
type MockCoach = {
  relationshipId: string;
  trainerId: string;
  features?: { messages: boolean };
};
const mockCoaches: { list: MockCoach[] } = { list: [] };
const mockUseMyCoaches = jest.fn((_opts?: { enabled?: boolean }) => ({
  coaches: mockCoaches.list,
}));
jest.mock("../../src/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: (opts?: { enabled?: boolean }) => mockUseMyCoaches(opts),
}));

// PER-136: the chat session and the cached threads (Train's badge).
const mockChatSession = jest.fn();
type MockThread = { unread: number; otherParty: { id: string } };
const mockChat: { threads: MockThread[] } = { threads: [] };
jest.mock("../../src/ui/hooks/useChatSession", () => ({
  useChatSession: (opts: unknown) => mockChatSession(opts),
}));
jest.mock("../../src/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: mockChat.threads }),
}));

// PER-130: the forms a coach has sent (counted on Train).
const mockForms: { requests: { id: string; coach: { id: string } }[] | null } =
  { requests: null };
const mockUseAthleteForms = jest.fn((_opts?: { enabled?: boolean }) => ({
  data: mockForms.requests ? {} : null,
  requests: mockForms.requests ?? [],
  locals: [],
}));
jest.mock("../../src/ui/hooks/useAthleteForms", () => ({
  useAthleteForms: (opts?: { enabled?: boolean }) => mockUseAthleteForms(opts),
}));

// PER-254: workouts a partner logged, waiting to be saved.
const mockWaiting = { count: 0 };
jest.mock("../../src/ui/hooks/useOnePhoneWaiting", () => ({
  useOnePhoneWaitingCount: () => mockWaiting.count,
}));

// eslint-disable-next-line import/first
import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, render, within } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { StyleSheet } from "react-native";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { TamaguiProvider } from "@tamagui/core";
// eslint-disable-next-line import/first
import config from "../../tamagui.config";
// eslint-disable-next-line import/first
import TabsLayout, {
  ATHLETE_TABS,
  COACH_TABS,
  NavTabBar,
  athleteTabsWithCount,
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

describe("the tabs' language (PER-246, canvas L5)", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it.each([
    [
      "athlete",
      ["Home", "Train", "Fuel", "You"],
      ["Start", "Training", "Ernährung", "Du"],
    ],
    [
      "coach",
      ["Today", "Clients", "Library", "You"],
      ["Heute", "Kunden", "Bibliothek", "Du"],
    ],
  ] as const)("switches the open %s tabs at once", (mode, english, german) => {
    mockMode.mockReturnValue(mode);
    const view = renderLayout();
    for (const label of english) expect(view.getByText(label)).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    for (const label of german) expect(view.getByText(label)).toBeTruthy();
    expect(view.queryByText(english[1])).toBeNull();
    // The navigator's own titles, which screen readers use.
    expect(capturedScreens.at(-9)?.title).toBe("Start");
  });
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
    // PER-242: the old Coach tab only redirects.
    expect(byName.coach).toBeNull();
  });

  it("coach mode: coach tabs visible, athlete-only tabs hidden (href: null)", () => {
    mockMode.mockReturnValue("coach");
    renderLayout();
    const byName = Object.fromEntries(
      capturedScreens.map((s) => [s.name, s.href]),
    );
    // Visible (PER-242).
    expect(byName.index).toBeUndefined();
    expect(byName.clients).toBeUndefined();
    expect(byName.library).toBeUndefined();
    expect(byName.you).toBeUndefined();
    // Hidden: the old Programs and Messages tabs go to their new places.
    expect(byName.messages).toBeNull();
    expect(byName.programs).toBeNull();
    expect(byName.train).toBeNull();
    expect(byName.fuel).toBeNull();
    expect(byName.coach).toBeNull();
  });

  it("coach mode doesn't fetch the athlete's coaches", () => {
    mockMode.mockReturnValue("coach");
    renderLayout();
    expect(mockUseMyCoaches).toHaveBeenCalledWith({ enabled: false });
  });
});

describe("TabsLayout — a coached athlete (PER-242, D1–D8)", () => {
  const coach = (id: string, messages = true): MockCoach => ({
    relationshipId: `rel-${id}`,
    trainerId: id,
    features: { messages },
  });
  const thread = (id: string, unread: number): MockThread => ({
    unread,
    otherParty: { id },
  });
  afterEach(() => {
    mockChat.threads = [];
    mockForms.requests = null;
    mockWaiting.count = 0;
  });

  it("has the same four tabs, with no Coach tab", () => {
    mockCoaches.list = [coach("ellie")];
    const { getByTestId, queryByTestId } = renderLayout();
    for (const id of ["index", "train", "fuel", "you"]) {
      expect(getByTestId(`tabbar-tab-${id}`)).toBeTruthy();
    }
    expect(queryByTestId("tabbar-tab-coach")).toBeNull();
  });

  it("Train counts unread messages from every coach they have now", () => {
    mockCoaches.list = [coach("ellie"), coach("marcus"), coach("jo", false)];
    mockChat.threads = [
      thread("ellie", 2),
      thread("marcus", 1),
      // Messages off, and a coach who has gone: neither can be opened.
      thread("jo", 4),
      thread("old", 8),
    ];
    const { getByTestId } = renderLayout();
    expect(
      within(getByTestId("tabbar-tab-train-badge")).getByText("3"),
    ).toBeTruthy();
  });

  it("Train adds the workouts waiting on Together to the unread messages", () => {
    mockCoaches.list = [coach("ellie")];
    mockChat.threads = [thread("ellie", 2)];
    mockWaiting.count = 3;
    const { getByTestId } = renderLayout();
    expect(
      within(getByTestId("tabbar-tab-train-badge")).getByText("5"),
    ).toBeTruthy();
  });

  it("an athlete with no coach still gets the count of workouts waiting", () => {
    mockCoaches.list = [];
    mockWaiting.count = 1;
    const { getByTestId } = renderLayout();
    expect(
      within(getByTestId("tabbar-tab-train-badge")).getByText("1"),
    ).toBeTruthy();
  });

  it("Train adds forms to fill in, and says what the number is made of", () => {
    mockCoaches.list = [coach("ellie")];
    mockChat.threads = [thread("ellie", 2)];
    mockForms.requests = [{ id: "a", coach: { id: "ellie" } }];
    mockWaiting.count = 3;
    const { getByTestId, getByLabelText } = renderLayout();
    expect(
      within(getByTestId("tabbar-tab-train-badge")).getByText("6"),
    ).toBeTruthy();
    expect(
      getByLabelText("Train, 2 unread, 1 form to fill in, 3 workouts waiting"),
    ).toBeTruthy();
    expect(mockUseAthleteForms).toHaveBeenLastCalledWith({ enabled: true });
  });

  it("no coach: no forms are read or counted, and Train is just Train", () => {
    mockCoaches.list = [];
    mockForms.requests = [{ id: "a", coach: { id: "ellie" } }];
    const { queryByTestId, getByLabelText } = renderLayout();
    expect(queryByTestId("tabbar-tab-train-badge")).toBeNull();
    expect(getByLabelText("Train")).toBeTruthy();
    expect(mockUseAthleteForms).toHaveBeenLastCalledWith({ enabled: false });
  });

  it("no badge at zero, capped at 99+", () => {
    expect(athleteTabsWithCount(0)).toBe(ATHLETE_TABS);
    expect(athleteTabsWithCount(120).map((t) => [t.id, t.badge])).toEqual([
      ["index", undefined],
      ["train", "99+"],
      ["fuel", undefined],
      ["you", undefined],
    ]);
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

  it("renders the four coach tabs with their labels (PER-242)", () => {
    mockMode.mockReturnValue("coach");
    const { getByTestId } = renderLayout();
    const bar = within(getByTestId("nav-tab-bar"));
    for (const label of ["Today", "Clients", "Library", "You"]) {
      expect(bar.getByText(label)).toBeTruthy();
    }
    expect(COACH_TABS.map((t) => t.label)).toEqual([
      "Today",
      "Clients",
      "Library",
      "You",
    ]);
    expect(bar.queryByText("Messages")).toBeNull();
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

  it("names the mode on the tab bar", () => {
    mockMode.mockReturnValue("coach");
    const coach = renderLayout();
    expect(coach.getByText("COACH")).toBeTruthy();
    expect(coach.queryByText("ATHLETE")).toBeNull();

    capturedScreens.length = 0;
    mockMode.mockReturnValue("athlete");
    const athlete = renderLayout();
    expect(athlete.getByText("ATHLETE")).toBeTruthy();
    expect(athlete.queryByText("COACH")).toBeNull();
  });
});

describe("tab-bar safe-area contract (Phase 14.8)", () => {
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

  it.each([
    ["a home indicator", 34, 28],
    ["no home indicator", 0, 16],
    ["an iPad's home indicator", 20, 32],
  ])("floats the bar clear of the edge with %s", (_name, inset, gap) => {
    const { getByTestId } = renderNavTabBar(inset);
    expect(
      StyleSheet.flatten(getByTestId("nav-tab-bar-safe-area").props.style)
        .paddingBottom,
    ).toBe(gap);
    expect(getByTestId("nav-tab-bar")).toBeTruthy();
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

  it.each([
    ["programs", "coach", COACH_TABS],
    ["messages", "coach", COACH_TABS],
    ["coach", "athlete", ATHLETE_TABS],
  ] as const)(
    "leaves the old %s route (%s) to its own redirect",
    (route, mode, tabs) => {
      const { navigation } = renderNavTabBar({
        activeIndex: 0,
        routeNames: [route, "index"],
        tabs,
        mode,
      });
      expect(navigation.navigate).not.toHaveBeenCalled();
    },
  );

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

describe("PER-136 chat session", () => {
  afterEach(() => {
    mockChat.threads = [];
  });

  it("coach: one chat session, no Stream push, and no count on the bar", () => {
    mockMode.mockReturnValue("coach");
    mockChat.threads = [{ unread: 2, otherParty: { id: "client" } }];
    const { getByTestId } = renderLayout();
    expect(mockChatSession).toHaveBeenLastCalledWith({
      enabled: true,
      registerPush: false,
    });
    expect(within(getByTestId("nav-tab-bar")).queryByText("2")).toBeNull();
  });

  it("athlete with no coach: no session; coached athlete registers push", () => {
    mockMode.mockReturnValue("athlete");
    mockCoaches.list = [];
    renderLayout();
    expect(mockChatSession).toHaveBeenLastCalledWith({
      enabled: false,
      registerPush: true,
    });
    mockCoaches.list = [{ relationshipId: "r", trainerId: "t" }];
    renderLayout();
    expect(mockChatSession).toHaveBeenLastCalledWith({
      enabled: true,
      registerPush: true,
    });
    mockCoaches.list = [];
  });
});

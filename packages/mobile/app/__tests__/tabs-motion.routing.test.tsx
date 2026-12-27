/**
 * PER-242: how a page changes when the tab does, in the real router. The
 * navigator animates one value per tab, so its `Animated.timing` calls say
 * which page moved, from which side and for how long.
 */

// See coach-client-tab-bar.routing.test.tsx for these three.
jest.mock("@testing-library/react-native", () =>
  jest.requireActual("testing-library-react-native-14"),
);
jest.mock("react-native/Libraries/Core/Devtools/getDevServer", () => () => ({
  url: "http://localhost:8081/",
  fullBundleUrl: "http://localhost:8081/index.bundle?platform=ios",
  bundleLoadedFromServer: true,
}));
let mockReduced = false;
jest.mock("react-native-reanimated/mock", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View, Text } = require("react-native");
  const Animated = {
    View,
    Text,
    call: () => {},
    createAnimatedComponent: <T,>(component: T) => component,
  };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    Easing: { bezier: () => (t: number) => t },
    interpolateColor: (_p: number, _in: number[], out: string[]) => out[1],
    useAnimatedStyle: (fn: () => object) => fn(),
    useReducedMotion: () => mockReduced,
    useSharedValue: (value: number) => ({ value }),
    withTiming: (value: number) => value,
  };
});
// PER-242: the header's own data (name, unread counts) has its own test.
jest.mock("@/ui/navigation/TabChrome", () => ({
  TabChromeProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: [] }),
}));
jest.mock("@/ui/hooks/useAthleteForms", () => ({
  useAthleteForms: () => ({ data: null, requests: [], locals: [] }),
}));
jest.mock("@/ui/hooks/useOnePhoneWaiting", () => ({
  useOnePhoneWaitingCount: () => 0,
}));
jest.mock("@/ui/hooks/useChatSession", () => ({ useChatSession: () => {} }));
const mockCoaches = { coaches: [{ relationshipId: "r-1" }] };
jest.mock("@/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: () => mockCoaches,
}));
jest.mock("@/ui/components/ScreenBackground", () => ({
  screenBackgroundLayout:
    () =>
    ({ children }: { children: unknown }) =>
      children,
}));

// PER-242: P reads the phone's running workout; `QuickActionsBar` tests that.
jest.mock("@/ui/hooks/useRunningWorkout", () => ({
  useRunningWorkout: () => null,
}));

// eslint-disable-next-line import/first
import { router, Stack } from "expo-router";
// eslint-disable-next-line import/first
import {
  act,
  fireEvent,
  renderRouter,
  screen,
} from "expo-router/testing-library";
// eslint-disable-next-line import/first
import { Animated, Pressable, Text } from "react-native";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { TamaguiProvider } from "@tamagui/core";
// eslint-disable-next-line import/first
import config from "../../tamagui.config";
// eslint-disable-next-line import/first
import { useUserMode } from "../../src/state/user-mode";
// eslint-disable-next-line import/first
import TabsLayout from "../(app)/(tabs)/_layout";
// eslint-disable-next-line import/first
import ProgramsTab from "../(app)/(tabs)/programs";
// eslint-disable-next-line import/first
import CoachTab from "../(app)/(tabs)/coach";
// eslint-disable-next-line import/first
import MessagesTab from "../(app)/(tabs)/messages";
// eslint-disable-next-line import/first
import { useEffect } from "react";
// eslint-disable-next-line import/first
import { useModeSwitch } from "../../src/ui/hooks/useModeSwitch";

// eslint-disable-next-line import/first
import {
  TAB_SHIFT,
  TAB_SHIFT_MS,
  tabOptions,
} from "../../src/ui/navigation/tabMotion";
// eslint-disable-next-line import/first
import { PALETTES } from "../../src/ui/theme/palette";

const MOVING_TABS = tabOptions(TAB_SHIFT_MS, PALETTES.dark);
const STILL_TABS = tabOptions(0, PALETTES.dark);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function Root() {
  switchMode = useModeSwitch().switchMode;
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <TamaguiProvider config={config} defaultTheme="dark">
        <Stack screenOptions={{ headerShown: false }} />
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

let switchMode: ReturnType<typeof useModeSwitch>["switchMode"];
const mounts: string[] = [];
const pressed: string[] = [];
const page = (label: string) =>
  function Page() {
    useEffect(() => void mounts.push(label), []);
    return (
      <Pressable testID={`page-${label}`} onPress={() => pressed.push(label)}>
        <Text>{label}</Text>
      </Pressable>
    );
  };

const TREE = {
  _layout: Root,
  "(app)/_layout": () => <Stack screenOptions={{ headerShown: false }} />,
  "(app)/(tabs)/_layout": TabsLayout,
  "(app)/(tabs)/index": page("index"),
  "(app)/(tabs)/you": page("you"),
  "(app)/(tabs)/train": page("train"),
  "(app)/(tabs)/fuel": page("fuel"),
  "(app)/(tabs)/coach": CoachTab,
  "(app)/(tabs)/clients": page("clients"),
  "(app)/(tabs)/library": page("library"),
  "(app)/(tabs)/messages": MessagesTab,
  "(app)/chat/index": page("messages"),
  "(app)/(tabs)/programs": ProgramsTab,
};

const setMode = (mode: "athlete" | "coach") =>
  useUserMode.setState({ mode, isTrainerEligible: mode === "coach" });

const tap = (tab: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(`tabbar-tab-${tab}`));
  });

const ROUTES = Object.keys(TREE)
  .filter((r) => r.startsWith("(app)/(tabs)/") && !r.endsWith("_layout"))
  .map((r) => r.split("/")[2]!);

let timing: jest.SpyInstance;
/** Where the navigator last sent the open page, and how long it took. */
function lastMove() {
  const calls = timing.mock.calls.slice(-ROUTES.length);
  const open = calls.findIndex(([, c]) => c.toValue === 0);
  return {
    ms: calls[open]![1].duration as number,
    // The pages left of the open one wait on the left: the bar's order.
    before: open,
  };
}

beforeEach(() => {
  mounts.length = 0;
  pressed.length = 0;
  mockReduced = false;
  timing = jest.spyOn(Animated, "timing");
});
afterEach(() => {
  timing.mockRestore();
  setMode("athlete");
});

it.each([
  ["athlete", ["train", "fuel", "you"]],
  ["coach", ["clients", "library", "you"]],
] as const)("%s pages move in the bar's order", async (mode, tabs) => {
  setMode(mode);
  await renderRouter(TREE, { initialUrl: "/" });
  let before = 0;
  for (const tab of tabs) {
    await tap(tab);
    expect(lastMove().ms).toBe(TAB_SHIFT_MS);
    expect(lastMove().before).toBeGreaterThan(before);
    before = lastMove().before;
  }
  await tap("index");
  expect(lastMove()).toEqual({ ms: TAB_SHIFT_MS, before: 0 });
});

it("the first page is just there", async () => {
  await renderRouter(TREE, { initialUrl: "/fuel" });
  const [first] = timing.mock.calls.filter(([, c]) => c.toValue === 0);
  expect(first![1].duration).toBe(0);
});

it("a page a redirect leads to is just there, and the next tap moves", async () => {
  const app = await renderRouter(TREE, { initialUrl: "/" });
  await act(async () => router.push("/coach?sessionId=s-1"));
  expect(app.getPathname()).toBe("/train");
  expect(lastMove().ms).toBe(0);
  await tap("fuel");
  expect(lastMove().ms).toBe(TAB_SHIFT_MS);
});

it.each([
  ["lands on Home", () => setMode("athlete"), "/"],
  ["goes Home in the same step", () => void switchMode("athlete"), "/"],
])(
  "leaving a tab the new mode hasn't got %s with no fade",
  async (_n, go, to) => {
    setMode("coach");
    const app = await renderRouter(TREE, { initialUrl: "/" });
    await tap("clients");
    await act(async () => go());
    expect(app.getPathname()).toBe(to);
    expect(lastMove().ms).toBe(0);
  },
);

it.each([
  ["athlete", "coach", ["train", "fuel", "you"]],
  ["coach", "athlete", ["clients", "library", "you"]],
] as const)(
  "from any %s tab, or a page over it, a switch to %s lands on the first tab",
  async (from, to, tabs) => {
    for (const tab of tabs) {
      for (const over of [false, true]) {
        useUserMode.setState({ mode: from, isTrainerEligible: true });
        const app = await renderRouter(TREE, { initialUrl: `/${tab}` });
        if (over) {
          await act(async () => router.push("/chat"));
          expect(app.getPathname()).toBe("/chat");
        }
        await act(async () => void switchMode(to));
        expect(app.getPathname()).toBe("/");
        // One set of tabs, with nothing left on top of it or under it.
        expect(router.canDismiss()).toBe(false);
        expect(app.getByTestId("tabbar-tab-index")).toBeTruthy();
        await app.unmount();
      }
    }
  },
);

it("quick taps end on the last tab, with each page mounted once", async () => {
  const app = await renderRouter(TREE, { initialUrl: "/" });
  // Each tap lands well inside the 200ms the one before it takes.
  for (const tab of ["train", "fuel", "you", "train"]) await tap(tab);
  expect(app.getPathname()).toBe("/train");
  await tap("index");
  await tap("train");
  expect(mounts.filter((m) => m === "train")).toHaveLength(1);
  expect(mounts.filter((m) => m === "index")).toHaveLength(1);
});

it("the page being left doesn't take a tap meant for the new one", async () => {
  await renderRouter(TREE, { initialUrl: "/you" });
  const press = (label: string) =>
    act(async () => {
      fireEvent.press(
        screen.getByTestId(`page-${label}`, { includeHiddenElements: true }),
      );
    });
  await press("you");
  await tap("index");
  await press("you");
  await press("index");
  expect(pressed).toEqual(["you", "index"]);
});

it("news for the layout doesn't start the change of page over", async () => {
  await renderRouter(TREE, { initialUrl: "/" });
  await tap("train");
  timing.mockClear();
  await act(async () => useUserMode.setState({ isTrainerEligible: true }));
  expect(timing).not.toHaveBeenCalled();
});

it("doesn't move with Reduce Motion on", async () => {
  mockReduced = true;
  const app = await renderRouter(TREE, { initialUrl: "/" });
  await tap("train");
  expect(app.getPathname()).toBe("/train");
  expect(lastMove().ms).toBe(0);
});

it("turning it on or off never takes the pages' native view away", () => {
  // `none` on every tab would: see useTabOptions.
  expect(STILL_TABS.animation).toBe(MOVING_TABS.animation);
  const styleAt = (value: number) =>
    MOVING_TABS.sceneStyleInterpolator!({
      current: { progress: new Animated.Value(value) },
    } as never).sceneStyle as unknown as {
      opacity: { __getValue(): number };
      transform: { translateX: { __getValue(): number } }[];
    };
  const read = (value: number) => {
    const s = styleAt(value);
    return [s.opacity.__getValue(), s.transform[0]!.translateX.__getValue()];
  };
  expect([read(-1), read(0), read(1)]).toEqual([
    [0, -TAB_SHIFT],
    [1, 0],
    [0, TAB_SHIFT],
  ]);
});

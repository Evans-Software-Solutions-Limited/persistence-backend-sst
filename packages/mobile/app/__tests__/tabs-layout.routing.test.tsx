/**
 * PER-164: the tab layout on SDK 58's router.
 *
 * Expo Router 58 changed what it hands a custom `tabBar` (no `navigation`, no
 * `state.routeNames`). TabsLayout.test.tsx drives <NavTabBar> with hand-made
 * props; this drives the real layout in a real router, so a change to that
 * contract fails here.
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
    useReducedMotion: () => true,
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
import { router, Stack, useLocalSearchParams } from "expo-router";
// eslint-disable-next-line import/first
import {
  act,
  fireEvent,
  renderRouter,
  screen,
} from "expo-router/testing-library";
// eslint-disable-next-line import/first
import { Text } from "react-native";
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
import { useTrainSegment } from "../../src/ui/hooks/useTrainSegment";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function Root() {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <TamaguiProvider config={config} defaultTheme="dark">
        <Stack screenOptions={{ headerShown: false }} />
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

const page = (label: string) =>
  function Page() {
    const params = useLocalSearchParams();
    return <Text testID={`page-${label}`}>{JSON.stringify(params)}</Text>;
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

afterEach(() => setMode("athlete"));

it("switches tabs from the bar", async () => {
  setMode("athlete");
  const app = await renderRouter(TREE, { initialUrl: "/" });
  expect(app.getPathname()).toBe("/");
  await tap("train");
  expect(app.getPathname()).toBe("/train");
  expect(screen.getByTestId("page-train")).toBeTruthy();
  await tap("you");
  expect(app.getPathname()).toBe("/you");
});

it("a tab tap opens the tab without the params of an earlier link", async () => {
  setMode("athlete");
  const app = await renderRouter(TREE, { initialUrl: "/" });
  await act(async () => router.push("/train?sessionId=s-1"));
  expect(app.getSearchParams()).toEqual({ sessionId: "s-1" });
  await tap("index");
  await tap("train");
  expect(app.getPathname()).toBe("/train");
  expect(app.getSearchParams()).toEqual({});
});

it("the hidden Programs route still lands on Library → Programmes", async () => {
  setMode("coach");
  const app = await renderRouter(TREE, { initialUrl: "/programs" });
  expect(app.getPathname()).toBe("/library");
  expect(app.getSearchParams()).toEqual({ segment: "programmes" });
});

it("the old athlete Coach tab opens Train › Plan, keeping what the link named", async () => {
  setMode("athlete");
  useTrainSegment.getState().setSegment("Exercises");
  const app = await renderRouter(TREE, {
    initialUrl: "/coach?coachId=r-1&nav=7&sessionId=s-1",
  });
  expect(app.getPathname()).toBe("/train");
  expect(app.getSearchParams()).toEqual({
    coachId: "r-1",
    nav: "7",
    sessionId: "s-1",
  });
  expect(useTrainSegment.getState().segment).toBe("Training");
  // And again from another tab, with the redirect already mounted.
  await tap("index");
  useTrainSegment.getState().setSegment("Gyms");
  await act(async () => router.push("/coach?sessionId=s-2"));
  expect(app.getPathname()).toBe("/train");
  expect(app.getSearchParams()).toMatchObject({ sessionId: "s-2" });
  expect(useTrainSegment.getState().segment).toBe("Training");
});

it("a coach following an old Coach-tab link lands on Today", async () => {
  setMode("coach");
  const app = await renderRouter(TREE, { initialUrl: "/coach" });
  expect(app.getPathname()).toBe("/");
});

it("the old Messages tab opens the Messages page, with Today to go back to", async () => {
  setMode("coach");
  const app = await renderRouter(TREE, { initialUrl: "/messages" });
  expect(app.getPathname()).toBe("/chat");
  await act(async () => router.back());
  expect(app.getPathname()).toBe("/");
});

it("an athlete following an old Messages link lands on Home", async () => {
  setMode("athlete");
  const app = await renderRouter(TREE, { initialUrl: "/messages" });
  expect(app.getPathname()).toBe("/");
});

it("leaves a tab the new mode does not have for Home", async () => {
  setMode("coach");
  const app = await renderRouter(TREE, { initialUrl: "/clients" });
  expect(app.getPathname()).toBe("/clients");
  await act(async () => setMode("athlete"));
  expect(app.getPathname()).toBe("/");
});

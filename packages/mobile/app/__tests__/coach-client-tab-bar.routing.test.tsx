/**
 * PER-185 (canvas C3b, C3.xb): the client screen keeps the coach tab bar,
 * and still opens from every way in.
 *
 * A real expo-router tree (expo-router/testing-library), shaped like the app:
 * an (app) stack holding the (tabs) navigator, with `clients/[id]` a stack
 * route outside the tabs. The client screen here is the real route's shape
 * (container + <CoachStackTabBar>); the screens' content is stubbed.
 */

// expo-router 58's testing library needs RNTL 14 (async render). The rest of the
// suite is on RNTL 12, so 14 is installed under an alias for the router tests.
jest.mock("@testing-library/react-native", () =>
  jest.requireActual("testing-library-react-native-14"),
);
// jest-expo has no dev server; expo's message socket reads its URL on import.
jest.mock("react-native/Libraries/Core/Devtools/getDevServer", () => () => ({
  url: "http://localhost:8081/",
  fullBundleUrl: "http://localhost:8081/index.bundle?platform=ios",
  bundleLoadedFromServer: true,
}));
// expo-router's test mocks swap reanimated for `react-native-reanimated/mock`,
// which can't load under jest-expo here (it falls back to `{}`). Hand it the
// little the tab bar uses.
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

// PER-242: P reads the phone's running workout; `QuickActionsBar` tests that.
jest.mock("@/ui/hooks/useRunningWorkout", () => ({
  useRunningWorkout: () => null,
}));
jest.mock("@/ui/containers/quickActions/useCoachQuickActions", () => ({
  useCoachQuickActions: () => [],
}));

// eslint-disable-next-line import/first
import { router, Stack, Tabs } from "expo-router";
// eslint-disable-next-line import/first
import {
  act,
  fireEvent,
  renderRouter,
  screen,
} from "expo-router/testing-library";
// eslint-disable-next-line import/first
import { Text, View } from "react-native";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { TamaguiProvider } from "@tamagui/core";
// eslint-disable-next-line import/first
import config from "../../tamagui.config";
// eslint-disable-next-line import/first
import { useUserMode } from "../../src/state/user-mode";
// eslint-disable-next-line import/first
import { CoachStackTabBar } from "../../src/ui/containers/CoachStackTabBar";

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
    return <Text testID={`page-${label}`}>{label}</Text>;
  };

function ClientScreen() {
  return (
    <View style={{ flex: 1 }}>
      <Text testID="page-client">client</Text>
      <CoachStackTabBar />
    </View>
  );
}

const TREE = {
  _layout: Root,
  "(app)/_layout": () => <Stack screenOptions={{ headerShown: false }} />,
  // Declared like the real layout: the router only shows declared tabs.
  "(app)/(tabs)/_layout": () => (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="clients" />
      <Tabs.Screen name="train" />
      <Tabs.Screen name="library" />
      <Tabs.Screen name="you" />
    </Tabs>
  ),
  "(app)/(tabs)/index": page("today"),
  "(app)/(tabs)/clients": page("clients"),
  "(app)/(tabs)/train": page("train"),
  "(app)/(tabs)/library": page("library"),
  "(app)/(tabs)/you": page("you"),
  "(app)/clients/[id]/index": ClientScreen,
  "(app)/clients/[id]/habits": page("habits"),
};

type NavState = { routes?: { name: string; state?: NavState }[] };

/** Every route name still in the navigation state, nested ones included. */
function routeNames(state: NavState | undefined): string[] {
  return (state?.routes ?? []).flatMap((r) => [r.name, ...routeNames(r.state)]);
}

it("opens from Clients, shows the bar, and Library goes to the Library tab", async () => {
  const app = await renderRouter(TREE, { initialUrl: "/clients" });
  expect(screen.getByTestId("page-clients")).toBeTruthy();

  await act(async () => router.push("/clients/c-1"));
  expect(routeNames(app.getRouterState())).toContain("clients/[id]/index");
  expect(app.getPathname()).toBe("/clients/c-1");
  expect(screen.getByTestId("page-client")).toBeTruthy();
  expect(screen.getByTestId("coach-stack-tab-bar")).toBeTruthy();

  await act(async () => {
    fireEvent.press(screen.getByTestId("tabbar-tab-library"));
  });
  expect(app.getPathname()).toBe("/library");
  expect(screen.getByTestId("page-library")).toBeTruthy();
  // The client screen was popped, not left underneath.
  expect(routeNames(app.getRouterState())).not.toContain("clients/[id]/index");
});

it("opens from Today, and Clients goes to the client list", async () => {
  const app = await renderRouter(TREE, { initialUrl: "/" });
  expect(screen.getByTestId("page-today")).toBeTruthy();

  await act(async () => router.push("/clients/c-2"));
  expect(app.getPathname()).toBe("/clients/c-2");

  await act(async () => {
    fireEvent.press(screen.getByTestId("tabbar-tab-clients"));
  });
  expect(app.getPathname()).toBe("/clients");
  expect(screen.getByTestId("page-clients")).toBeTruthy();
});

it("opens from a deep link, and Today replaces it with the Today tab", async () => {
  const app = await renderRouter(TREE, { initialUrl: "/clients/c-3" });
  expect(app.getPathname()).toBe("/clients/c-3");
  expect(screen.getByTestId("page-client")).toBeTruthy();
  expect(screen.getByTestId("coach-stack-tab-bar")).toBeTruthy();

  await act(async () => {
    fireEvent.press(screen.getByTestId("tabbar-tab-index"));
  });
  expect(app.getPathname()).toBe("/");
  expect(screen.getByTestId("page-today")).toBeTruthy();
});

it("a client sub-screen still pushes over the client screen, and back returns", async () => {
  const app = await renderRouter(TREE, { initialUrl: "/clients" });
  await act(async () => router.push("/clients/c-4"));
  await act(async () => router.push("/clients/c-4/habits"));
  expect(app.getPathname()).toBe("/clients/c-4/habits");
  expect(screen.getByTestId("page-habits")).toBeTruthy();
  await act(async () => router.back());
  expect(app.getPathname()).toBe("/clients/c-4");
});

it("Athlete mode from a client leaves them, and lands on the one set of tabs (PER-242)", async () => {
  useUserMode.setState({ mode: "coach", isTrainerEligible: true });
  const app = await renderRouter(TREE, { initialUrl: "/clients" });
  await act(async () => router.push("/clients/c-5"));
  await act(async () => {
    fireEvent.press(screen.getByTestId("p-button"));
  });
  await act(async () => {
    fireEvent.press(screen.getByTestId("quick-actions-athlete-mode"));
  });
  expect(useUserMode.getState().mode).toBe("athlete");
  expect(app.getPathname()).toBe("/train");
  const names = routeNames(app.getRouterState());
  expect(names).not.toContain("clients/[id]/index");
  expect(names.filter((n) => n === "(tabs)")).toHaveLength(1);
});

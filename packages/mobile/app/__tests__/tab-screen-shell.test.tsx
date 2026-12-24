/**
 * PER-242: every tab root is a `<ScreenShell template="tab">`, in athlete and
 * coach mode.
 *
 * The routes are read from the `(tabs)` folder, so a new tab is checked
 * without anyone adding it here. Each renders its real container and
 * presenter over in-memory adapters: a tab that draws its own header, or
 * drops the shell in the state it opens in, fails.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { act, within } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { useUserMode } from "@/state/user-mode";
import { chatHarness } from "@/ui/containers/__tests__/chatTestKit";

// The chat harness has no health store; You asks whether there is one.
jest.mock("@/ui/hooks/useHealthData", () => ({
  useHealthData: () => ({
    isAvailable: false,
    permissionStatus: null,
    stepsHistory: [],
    read: async () => {},
    refresh: async () => {},
  }),
}));
jest.mock("@/ui/hooks/useHealthWeightSync", () => ({
  useHealthWeightSync: () => {},
}));
jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  const router = {
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    setParams: jest.fn(),
    back: jest.fn(),
  };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useIsFocused: () => true,
    useNavigation: () => ({ addListener: () => () => {} }),
    useFocusEffect: (cb: () => void | (() => void)) =>
      React.useEffect(() => cb(), [cb]),
    Redirect: () => null,
  };
});

const TABS_DIR = join(__dirname, "../(app)/(tabs)");

/** Draw nothing: old tabs whose links go to their new place. */
const REDIRECTS = ["programs", "coach", "messages"];

const routes = readdirSync(TABS_DIR)
  .filter((file) => file.endsWith(".tsx") && !file.startsWith("_"))
  .map((file) => file.replace(/\.tsx$/, ""))
  .filter((route) => !REDIRECTS.includes(route));

// Loaded up front: the first screen pulls in most of the app, which on a cold
// cache can outlast a test's timeout.
const screens = new Map(
  routes.map((route) => [
    route,
    (jest.requireActual(join(TABS_DIR, route)) as { default: ComponentType })
      .default,
  ]),
);

afterEach(() => useUserMode.setState({ mode: "athlete" }));

it("finds the tab routes", () => {
  expect(routes).toEqual(
    expect.arrayContaining(["index", "train", "fuel", "you"]),
  );
});

describe.each(["athlete", "coach"] as const)("in %s mode", (mode) => {
  it.each(routes)("%s opens in the shared tab layout", async (route) => {
    useUserMode.setState({ mode });
    const Route = screens.get(route)!;
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const view = chatHarness().render(
      <QueryClientProvider client={client}>
        <Route />
      </QueryClientProvider>,
    );
    await act(async () => {});

    // One shell, so one header, with the menu and the bell in it.
    const shell = view.getByTestId("screen-shell-tab");
    expect(within(shell).getByTestId("header-avatar")).toBeTruthy();
    expect(within(shell).getByTestId("header-bell")).toBeTruthy();

    view.unmount();
    client.clear();
  });
});

it("Messages at /chat opens over the tabs, with Back and no menu", async () => {
  useUserMode.setState({ mode: "coach" });
  const Messages = (
    jest.requireActual("../(app)/chat/index") as { default: ComponentType }
  ).default;
  const view = chatHarness().render(<Messages />);
  await act(async () => {});
  expect(view.getByTestId("chat-inbox")).toBeTruthy();
  expect(view.getByLabelText("Back")).toBeTruthy();
  expect(view.queryByTestId("header-avatar")).toBeNull();
});

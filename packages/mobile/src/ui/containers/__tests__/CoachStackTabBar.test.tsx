const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ dismissTo: mockDismissTo }),
}));

type MockThread = { unread: number };
let mockThreads: MockThread[] = [];
jest.mock("@/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: mockThreads }),
}));
jest.mock("@/domain/services/chat.service", () => ({
  unreadThreadCount: (threads: MockThread[]) =>
    threads.filter((t) => t.unread > 0).length,
}));

// The real bar, plus a stray id, to prove an unknown id goes nowhere.
jest.mock("@/ui/components/foundation/TabBar", () => {
  const actual = jest.requireActual("@/ui/components/foundation/TabBar");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require("react-native");
  return {
    ...actual,
    TabBar: (props: { onChange: (id: string) => void }) => (
      <>
        <actual.TabBar {...props} />
        <Pressable testID="stray-tab" onPress={() => props.onChange("train")} />
      </>
    ),
  };
});

// eslint-disable-next-line import/first
import { fireEvent, within } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { SafeAreaProvider } from "react-native-safe-area-context";
// eslint-disable-next-line import/first
import { renderWithTheme } from "../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { CoachStackTabBar } from "../CoachStackTabBar";

/**
 * PER-185 (canvas C3b, C3.xb): the coach tab bar on the client screen, a
 * stack route outside the tabs.
 */

beforeEach(() => {
  mockDismissTo.mockReset();
  mockThreads = [];
});

it("shows the coach tabs with Clients lit", () => {
  const { getByTestId } = renderWithTheme(<CoachStackTabBar />);
  const bar = within(getByTestId("nav-tab-bar"));
  for (const label of ["Today", "Clients", "Library", "Messages", "You"]) {
    expect(bar.getByText(label)).toBeTruthy();
  }
  expect(
    getByTestId("tabbar-tab-clients").props.accessibilityState,
  ).toMatchObject({ selected: true });
  expect(
    getByTestId("tabbar-tab-index").props.accessibilityState,
  ).toMatchObject({ selected: false });
});

it.each([
  // 28 on a 34pt inset, as on the tab layout; an iPad's 20pt is cleared whole.
  ["iPhone", 34, 28],
  ["iPad", 20, 32],
])("floats clear of the home indicator on an %s", (_device, inset, gap) => {
  const { getByTestId } = renderWithTheme(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 820, height: 1180 },
        insets: { top: 24, left: 0, right: 0, bottom: inset },
      }}
    >
      <CoachStackTabBar />
    </SafeAreaProvider>,
  );
  const wrap = getByTestId("coach-stack-tab-bar");
  // Tamagui may hand style as an object or an array.
  const style = [wrap.props.style].flat().reduce(
    (acc: Record<string, unknown>, s: Record<string, unknown> | undefined) => ({
      ...acc,
      ...s,
    }),
    {},
  );
  expect(style).toMatchObject({ position: "absolute", bottom: 0 });
  expect(style.paddingBottom).toBe(gap);
});

it("badges Messages with the unread thread count", () => {
  mockThreads = [{ unread: 3 }, { unread: 0 }, { unread: 1 }];
  const { getByTestId } = renderWithTheme(<CoachStackTabBar />);
  expect(
    within(getByTestId("tabbar-tab-messages")).getByText("2"),
  ).toBeTruthy();
});

it.each([
  ["index", "/(app)/(tabs)"],
  ["clients", "/(app)/(tabs)/clients"],
  ["library", "/(app)/(tabs)/library"],
  ["messages", "/(app)/(tabs)/messages"],
  ["you", "/(app)/(tabs)/you"],
])("tapping %s goes back to that tab", (id, href) => {
  const { getByTestId } = renderWithTheme(<CoachStackTabBar />);
  fireEvent.press(getByTestId(`tabbar-tab-${id}`));
  expect(mockDismissTo).toHaveBeenCalledTimes(1);
  expect(mockDismissTo).toHaveBeenCalledWith(href);
});

it("can light another tab", () => {
  const { getByTestId } = renderWithTheme(<CoachStackTabBar active="index" />);
  expect(
    getByTestId("tabbar-tab-index").props.accessibilityState,
  ).toMatchObject({ selected: true });
});

it("ignores an id that isn't a coach tab", () => {
  const { getByTestId } = renderWithTheme(<CoachStackTabBar />);
  fireEvent.press(getByTestId("stray-tab"));
  expect(mockDismissTo).not.toHaveBeenCalled();
});

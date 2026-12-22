const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ dismissTo: mockDismissTo }),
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
import { renderWithTheme } from "../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { CoachStackTabBar } from "../CoachStackTabBar";

/**
 * PER-185 (canvas C3b, C3.xb): the coach tab bar on the client screen, a
 * stack route outside the tabs.
 */

beforeEach(() => {
  mockDismissTo.mockReset();
});

it("shows the coach tabs with Clients lit", () => {
  const { getByTestId } = renderWithTheme(<CoachStackTabBar />);
  const bar = within(getByTestId("nav-tab-bar"));
  for (const label of ["Today", "Clients", "Library", "You"]) {
    expect(bar.getByText(label)).toBeTruthy();
  }
  expect(
    getByTestId("tabbar-tab-clients").props.accessibilityState,
  ).toMatchObject({ selected: true });
  expect(
    getByTestId("tabbar-tab-index").props.accessibilityState,
  ).toMatchObject({ selected: false });
});

it("floats clear of the home indicator, pinned to the bottom", () => {
  const { getByTestId } = renderWithTheme(<CoachStackTabBar />);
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
  // 28 on a 34pt inset, as on the tab layout.
  expect(style.paddingBottom).toBe(28);
});

it("has the four coach tabs, with no Messages (PER-242)", () => {
  const { getByTestId, queryByTestId } = renderWithTheme(<CoachStackTabBar />);
  for (const id of ["index", "clients", "library", "you"]) {
    expect(getByTestId(`tabbar-tab-${id}`)).toBeTruthy();
  }
  expect(queryByTestId("tabbar-tab-messages")).toBeNull();
});

it.each([
  ["index", "/(app)/(tabs)"],
  ["clients", "/(app)/(tabs)/clients"],
  ["library", "/(app)/(tabs)/library"],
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

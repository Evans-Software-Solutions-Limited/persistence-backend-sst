import { act, fireEvent } from "@testing-library/react-native";
import {
  BackHandler,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
} from "react-native";
import { Gesture } from "react-native-gesture-handler";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  SIDE_MENU_MS,
  SideMenu,
  sideMenuWidth,
  swipeCloses,
} from "../SideMenu";

type PanEvent = { translationX: number; velocityX: number };
type Handlers = Record<"update" | "end", (e: PanEvent) => void>;

const menu = (visible: boolean, onClose: () => void = jest.fn()) => (
  <SideMenu visible={visible} onClose={onClose} testID="menu">
    <Text>Profile details</Text>
  </SideMenu>
);

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("draws nothing until it is opened", () => {
  const view = renderWithTheme(menu(false));
  expect(view.queryByText("Profile details")).toBeNull();
  view.rerender(menu(true));
  expect(view.getByText("Profile details")).toBeTruthy();
});

it("is a full-height panel on the left edge, over the page", () => {
  const view = renderWithTheme(menu(true));
  const panel = StyleSheet.flatten(
    view.getByTestId("side-menu-panel").props.style,
  );
  expect(panel).toMatchObject({ left: 0, top: 0, bottom: 0, width: 334 });
  expect(view.getByTestId("menu").props.accessibilityViewIsModal).toBe(true);
});

it("leaves some page showing on a narrow phone", () => {
  expect(sideMenuWidth(402)).toBe(334);
  expect(sideMenuWidth(320)).toBe(264);
});

it.each([
  [
    "the phone's safe areas",
    { top: 59, bottom: 34, left: 0, right: 0 },
    71,
    34,
  ],
  ["no safe areas", null, 12, 22],
])("keeps its rows clear of %s", (_name, insets, top, bottom) => {
  const view = renderWithTheme(
    <SafeAreaInsetsContext.Provider value={insets}>
      {menu(true)}
    </SafeAreaInsetsContext.Provider>,
  );
  expect(
    view.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
  ).toMatchObject({ paddingTop: top, paddingBottom: bottom });
});

it("puts the keyboard away when it opens", () => {
  const dismiss = jest.spyOn(Keyboard, "dismiss");
  const view = renderWithTheme(menu(false));
  expect(dismiss).not.toHaveBeenCalled();
  view.rerender(menu(true));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it("closes on a tap outside and on the screen reader's escape", () => {
  const onClose = jest.fn();
  const view = renderWithTheme(menu(true, onClose));
  fireEvent.press(view.getByLabelText("Close menu"));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent(view.getByTestId("menu"), "accessibilityEscape");
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("stays drawn while it slides out, without taking taps, then goes", () => {
  const view = renderWithTheme(menu(true));
  view.rerender(menu(false));
  act(() => jest.advanceTimersByTime(SIDE_MENU_MS - 1));
  expect(view.getByText("Profile details")).toBeTruthy();
  expect(view.getByTestId("menu").props.pointerEvents).toBe("none");
  act(() => jest.advanceTimersByTime(1));
  expect(view.queryByText("Profile details")).toBeNull();
});

it("stays open when reopened before it has slid out", () => {
  const view = renderWithTheme(menu(true));
  view.rerender(menu(false));
  act(() => jest.advanceTimersByTime(SIDE_MENU_MS / 2));
  view.rerender(menu(true));
  act(() => jest.advanceTimersByTime(SIDE_MENU_MS * 2));
  expect(view.getByText("Profile details")).toBeTruthy();
});

it("goes at once with Reduce Motion on", () => {
  jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
  const view = renderWithTheme(menu(true));
  view.rerender(menu(false));
  act(() => jest.advanceTimersByTime(0));
  expect(view.queryByText("Profile details")).toBeNull();
});

it("Android back closes it, and is left alone while it is shut", () => {
  const remove = jest.fn();
  const add = jest
    .spyOn(BackHandler, "addEventListener")
    .mockReturnValue({ remove });
  const onClose = jest.fn();
  const view = renderWithTheme(menu(false, onClose));
  expect(add).not.toHaveBeenCalled();

  view.rerender(menu(true, onClose));
  const onBack = add.mock.calls[0]![1] as () => boolean;
  expect(onBack()).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);

  view.rerender(menu(false, onClose));
  expect(remove).toHaveBeenCalledTimes(1);
});

it.each([
  ["a long pull left", -120, 0, true],
  ["a quick flick left", -30, -900, true],
  ["a short, slow pull left", -40, -100, false],
  ["a pull right", 120, 900, false],
  ["a flick that ends right of where it began", 10, -900, false],
])("%s", (_name, translationX, velocityX, closes) => {
  expect(swipeCloses(translationX, velocityX)).toBe(closes);

  const pan = jest.spyOn(Gesture, "Pan");
  const onClose = jest.fn();
  renderWithTheme(menu(true, onClose));
  const { update, end } = (
    pan.mock.results[0]!.value as unknown as { __mockHandlers: Handlers }
  ).__mockHandlers;
  update({ translationX, velocityX });
  end({ translationX, velocityX });
  expect(onClose).toHaveBeenCalledTimes(closes ? 1 : 0);
});

import { act, fireEvent } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  ModeSwitchCardPresenter,
  STACK_FROM_FONT_SCALE,
} from "../ModeSwitchCardPresenter";
import {
  ProfileDrawerPresenter,
  type ProfileDrawerPresenterProps,
} from "../ProfileDrawerPresenter";

/** PER-242: the profile menu's rows sit straight on the panel, with no tiles. */

const props: ProfileDrawerPresenterProps = {
  visible: true,
  onClose: jest.fn(),
  profile: {
    name: "Sam Patel",
    email: "sam@example.com",
    initials: "SP",
    age: 30,
  },
  subscription: {
    tier: "premium",
    inTrial: false,
    planDescription: "Unlimited workouts",
  },
  achievementsCount: 3,
  healthConnected: true,
  mode: "coach",
  isTrainerEligible: true,
  onSwitchMode: jest.fn(),
  onOpenProfile: jest.fn(),
  onOpenAchievements: jest.fn(),
  onOpenHealth: jest.fn(),
  onOpenSubscription: jest.fn(),
  onOpenNotifications: jest.fn(),
  onOpenSettings: jest.fn(),
  onOpenLanguage: jest.fn(),
  onOpenFoodMarket: jest.fn(),
  onDeleteAccount: jest.fn(),
  onSignOut: jest.fn(),
};
const drawer = (over: Partial<ProfileDrawerPresenterProps> = {}) =>
  renderWithTheme(<ProfileDrawerPresenter {...props} {...over} />);

type View = ReturnType<typeof renderWithTheme>;
type Node = ReturnType<View["getByTestId"]>;
const styleOf = (n: Node) => StyleSheet.flatten(n.props.style) ?? {};
const isHost = (n: Node) => typeof n.type === "string";

/**
 * Filled or edged boxes round a whole row, in plain words. A row has at least
 * two lines of text; a pill, a button or an icon's square has one or none.
 */
const boxes = (root: Node): string[] =>
  root
    .findAll((n) => {
      const s = isHost(n) ? styleOf(n) : {};
      if (!s.backgroundColor && !s.borderLeftWidth && !s.borderWidth) {
        return false;
      }
      return n.findAll((c) => String(c.type) === "Text").length > 1;
    })
    .map((n) => `${String(n.type)} ${styleOf(n).backgroundColor}`);
/** The width of the line above a row, drawn by the section around it. */
const lineAbove = (row: Node) => {
  for (let n = row.parent; n; n = n.parent) {
    const width = isHost(n) ? styleOf(n).borderTopWidth : undefined;
    if (width !== undefined) return width;
  }
  return undefined;
};

const ROWS = [
  "mode-switch-card",
  "row-profile-details",
  "row-achievements",
  "row-health",
  "subscription-card-pressable",
  "row-notifications",
  "row-settings",
  "row-language",
  "row-food-market",
  "row-delete-account",
];

it("draws no box round any row", () => {
  const v = drawer();
  for (const id of ROWS)
    expect([id, boxes(v.getByTestId(id))]).toEqual([id, []]);
});

it("puts a line between the rows of a section, and none above its first", () => {
  const v = drawer();
  const lines = Object.fromEntries(
    ROWS.slice(1).map((id) => [id, lineAbove(v.getByTestId(id))]),
  );
  expect(lines).toEqual({
    "row-profile-details": 0,
    "row-achievements": 1,
    "row-health": 1,
    "subscription-card-pressable": 0,
    "row-notifications": 0,
    "row-settings": 1,
    "row-language": 1,
    "row-food-market": 1,
    "row-delete-account": 0,
  });
});

it("keeps the order, the marks beside rows and the Sign out outline", () => {
  const v = drawer();
  const ids = v
    .getAllByTestId(/^(row-|mode-switch-card$|subscription-card-p|sign-out)/)
    .filter(isHost)
    .map((n) => n.props.testID as string)
    .filter((id, i, all) => all.indexOf(id) === i);
  expect(ids).toEqual([...ROWS, "sign-out-row"]);
  expect(v.getByTestId("health-connected-dot")).toBeTruthy();
  expect(v.getByText("3")).toBeTruthy();
  expect(v.getAllByText("PREMIUM")).toHaveLength(2);
  expect(styleOf(v.getByTestId("sign-out-row")).borderWidth).toBe(1);
  fireEvent.press(v.getByRole("button", { name: "Manage subscription" }));
  expect(props.onOpenSubscription).toHaveBeenCalledTimes(1);
});

it("keeps Delete account, flat too, when the profile didn't load", () => {
  const v = drawer({ profile: undefined, profileErrored: true });
  const row = v.getByTestId("row-delete-account");
  expect(boxes(row)).toEqual([]);
  fireEvent.press(row);
  expect(props.onDeleteAccount).toHaveBeenCalledTimes(1);
});

describe("the mode row at large text", () => {
  const before = Dimensions.get("window");
  const textSize = (fontScale: number) =>
    act(() => Dimensions.set({ window: { ...before, fontScale } }));
  afterEach(() => act(() => Dimensions.set({ window: before })));

  /** Whether the button shares the title's column. */
  const under = (v: View) => {
    let column = v.getByText("Trainer Mode").parent!;
    while (!isHost(column)) column = column.parent!;
    return column.findAll((n) => n.props.testID === "card-cta").length > 0;
  };

  it.each([
    [1, false],
    [1.35, false],
    [STACK_FROM_FONT_SCALE, true],
    [3, true],
  ])("at %s the button is under the title: %s", (scale, stacked) => {
    textSize(scale);
    const onSwitch = jest.fn();
    const v = renderWithTheme(
      <ModeSwitchCardPresenter
        mode="athlete"
        onSwitch={onSwitch}
        testID="card"
      />,
    );
    expect(under(v)).toBe(stacked);
    // One button, wherever it is.
    expect(v.getAllByRole("button")).toHaveLength(1);
    fireEvent.press(v.getByTestId("card-cta"));
    expect(onSwitch).toHaveBeenCalledWith("coach");
  });
});

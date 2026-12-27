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
  },
  healthConnected: true,
  mode: "coach",
  appearance: "dark" as const,
  onOpenAppearance: jest.fn(),
  isTrainerEligible: true,
  onSwitchMode: jest.fn(),
  onOpenProfile: jest.fn(),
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
  "row-health",
  "row-subscription",
  "row-notifications",
  "row-language",
  "row-appearance",
  "row-food-market",
  "row-settings",
  "row-delete-account",
  "sign-out-row",
];

it("draws no box round any row", () => {
  const v = drawer();
  for (const id of ROWS)
    expect([id, boxes(v.getByTestId(id))]).toEqual([id, []]);
});

it("is one list, with a line above every row but the first", () => {
  const v = drawer();
  expect(ROWS.slice(1).map((id) => [id, lineAbove(v.getByTestId(id))])).toEqual(
    ROWS.slice(1).map((id, i) => [id, i === 0 ? 0 : 1]),
  );
  for (const heading of ["Account", "Subscription", "Preferences"])
    expect(v.queryByText(heading)).toBeNull();
  expect(v.queryByText("Achievements")).toBeNull();
});

it("keeps the rows in order", () => {
  const v = drawer();
  const ids = v
    .getAllByTestId(/^(row-|mode-switch-card$|sign-out)/)
    .filter(isHost)
    .map((n) => n.props.testID as string)
    .filter((id, i, all) => all.indexOf(id) === i);
  expect(ids).toEqual(ROWS);
  expect(v.getByTestId("health-connected-dot")).toBeTruthy();
});

/** Every colour in the open menu, on text, boxes and icons. */
const colours = (root: Node) =>
  root.findAll(isHost).flatMap((n) => {
    const s = styleOf(n);
    return [
      n.props.color,
      n.props.stroke,
      s.color,
      s.backgroundColor,
      s.borderColor,
    ].filter((c): c is string => typeof c === "string");
  });
const PURPLE = /^#(A78BFA|C4B5FD|6D28D9)$|^rgba\(167, ?139, ?250/i;

it.each([
  ["athlete", "#22D3EE"],
  ["coach", "#A78BFA"],
] as const)(
  "in %s mode every row's icon is the accent, and the last two are red",
  (mode, accent) => {
    const v = drawer({ mode });
    for (const id of ROWS.slice(1)) {
      const icon = v
        .getByTestId(id)
        .findAll((n) => typeof n.props.strokeWidth === "number")[0]!;
      const last = id === "row-delete-account" || id === "sign-out-row";
      expect([id, icon.props.color]).toEqual([id, last ? "#F87171" : accent]);
    }
  },
);

it("has no purple in athlete mode, and in coach mode only on icons and the switch", () => {
  const subscription = { tier: "coach", inTrial: true } as const;
  const athlete = drawer({ mode: "athlete", subscription });
  const purple = (n: Node) => colours(n).filter((c) => PURPLE.test(c));
  expect(purple(athlete.getByTestId("profile-menu"))).toEqual([]);
  athlete.unmount();

  const coach = drawer({ mode: "coach", subscription });
  const count = (id: string) => purple(coach.getByTestId(id)).length;
  const icons = ROWS.slice(1, -2);
  for (const id of icons) expect(count(id)).toBeGreaterThan(0);
  expect(count("mode-switch-card-cta")).toBeGreaterThan(0);
  expect(count("profile-menu")).toBe(
    icons.reduce((sum, id) => sum + count(id), count("mode-switch-card-cta")),
  );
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
    let column = v.getByText("Coach mode").parent!;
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

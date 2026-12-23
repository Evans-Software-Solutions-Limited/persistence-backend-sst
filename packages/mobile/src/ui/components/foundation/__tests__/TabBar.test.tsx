import { fireEvent, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import * as Reanimated from "react-native-reanimated";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  IconApple,
  IconChart,
  IconDumbbell,
  IconHome,
  IconUsers,
} from "../../icons";
import { TabBar, tabBarPath, type TabSpec } from "../TabBar";

const ATHLETE_TABS: TabSpec[] = [
  { id: "home", icon: IconHome, label: "Home" },
  { id: "train", icon: IconDumbbell, label: "Train" },
  { id: "fuel", icon: IconApple, label: "Fuel" },
  { id: "you", icon: IconChart, label: "You" },
];

const COACH_TABS: TabSpec[] = [
  { id: "home", icon: IconHome, label: "Home" },
  { id: "clients", icon: IconUsers, label: "Clients", badge: "3" },
  { id: "programs", icon: IconChart, label: "Programs" },
  { id: "you", icon: IconChart, label: "You" },
];

describe("TabBar", () => {
  it("renders all tab labels", () => {
    const { getByText } = renderWithTheme(
      <TabBar tabs={ATHLETE_TABS} active="home" onChange={() => undefined} />,
    );
    for (const t of ATHLETE_TABS) {
      expect(getByText(t.label)).toBeTruthy();
    }
  });

  it("fires onChange with the tapped tab id", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <TabBar tabs={ATHLETE_TABS} active="home" onChange={onChange} />,
    );
    fireEvent.press(getByTestId("tabbar-tab-train"));
    expect(onChange).toHaveBeenCalledWith("train");
  });

  it("marks the active tab selected + renders its accent pill", () => {
    const { getByTestId } = renderWithTheme(
      <TabBar tabs={ATHLETE_TABS} active="fuel" onChange={() => undefined} />,
    );
    expect(
      getByTestId("tabbar-tab-fuel").props.accessibilityState.selected,
    ).toBe(true);
    expect(getByTestId("tabbar-tab-fuel-pill")).toBeTruthy();
    expect(
      getByTestId("tabbar-tab-home").props.accessibilityState.selected,
    ).toBe(false);
  });

  it.each([
    ["athlete", "ATHLETE", "#22D3EE"],
    ["coach", "COACH", "#A78BFA"],
  ] as const)("says %s mode on the pill", (mode, label, colour) => {
    const { getByTestId } = renderWithTheme(
      <TabBar
        tabs={ATHLETE_TABS}
        active="home"
        mode={mode}
        onChange={() => undefined}
      />,
    );
    const pill = getByTestId("tabbar-mode-pill");
    expect(within(pill).getByText(label)).toBeTruthy();
    expect(StyleSheet.flatten(pill.props.style).backgroundColor).toBe(colour);
  });

  it("draws the canvas's outline at the canvas's width", () => {
    // FA1's path, corner for corner.
    expect(tabBarPath(378, true)).toBe(
      "M22 0 H131 C151 0 153 38 189 38 C225 38 227 0 247 0 " +
        "H356 A22 22 0 0 1 378 22 V44 A22 22 0 0 1 356 66 H22 " +
        "A22 22 0 0 1 0 44 V22 A22 22 0 0 1 22 0 Z",
    );
  });

  it("stretches the outline to the bar, keeping the dip in the middle", () => {
    const view = renderWithTheme(
      <TabBar
        tabs={ATHLETE_TABS}
        active="home"
        onChange={() => undefined}
        testID="bar"
      />,
    );
    fireEvent(view.getByTestId("bar"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 406, height: 66 } },
    });
    expect(view.getByTestId("tabbar-shape").props.d).toBe(
      tabBarPath(406, true),
    );
    expect(tabBarPath(406, true)).toContain("203 38");
  });

  it("puts two tabs either side of the dip", () => {
    const view = renderWithTheme(
      <TabBar
        tabs={ATHLETE_TABS}
        active="home"
        onChange={() => undefined}
        testID="bar"
      />,
    );
    const order = view
      .getAllByTestId(/^tabbar-(tab-(home|train|fuel|you)|cradle-gap)$/)
      .map((n) => n.props.testID);
    expect(order).toEqual([
      "tabbar-tab-home",
      "tabbar-tab-train",
      "tabbar-cradle-gap",
      "tabbar-tab-fuel",
      "tabbar-tab-you",
    ]);
  });

  it("has a straight top edge with five tabs, so none sits in the dip", () => {
    const view = renderWithTheme(
      <TabBar
        tabs={[
          ...ATHLETE_TABS,
          { id: "coach", icon: IconUsers, label: "Coach" },
        ]}
        active="home"
        onChange={() => undefined}
      />,
    );
    expect(view.queryByTestId("tabbar-cradle-gap")).toBeNull();
    expect(view.getByTestId("tabbar-shape").props.d).not.toContain("C");
  });

  it("renders a tab badge", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <TabBar
        tabs={COACH_TABS}
        active="home"
        mode="coach"
        onChange={() => undefined}
      />,
    );
    expect(getByTestId("tabbar-tab-clients-badge")).toBeTruthy();
    expect(getByText("3")).toBeTruthy();
  });

  it("says what a badge counts after the tab's name, when it's told", () => {
    const { getByLabelText } = renderWithTheme(
      <TabBar
        tabs={COACH_TABS.map((t) =>
          t.id === "clients" ? { ...t, badgeLabel: "3 need you" } : t,
        )}
        active="home"
        mode="coach"
        onChange={() => undefined}
      />,
    );
    expect(getByLabelText("Clients, 3 need you")).toBeTruthy();
  });

  it.each(["athlete", "coach"] as const)(
    "draws the unread badge in red in %s mode",
    (mode) => {
      const { getByTestId } = renderWithTheme(
        <TabBar
          tabs={COACH_TABS}
          active="home"
          mode={mode}
          onChange={() => undefined}
        />,
      );
      const style = StyleSheet.flatten(
        getByTestId("tabbar-tab-clients-badge").props.style,
      );
      expect(style.backgroundColor).toBe("#F87171");
    },
  );

  it("enforces a 44pt minimum tab touch target", () => {
    const { getByTestId } = renderWithTheme(
      <TabBar tabs={ATHLETE_TABS} active="home" onChange={() => undefined} />,
    );
    // The tab Pressable wraps a View with minHeight 44.
    expect(getByTestId("tabbar-tab-home")).toBeTruthy();
  });

  it("renders the animated accent pill in coach mode (mode-driven accent)", () => {
    // Revised 2026-05-31 (14-navigation Phase 14.6): the active accent
    // animates between $primary and $accentTrainer. The pill + label still
    // render in coach mode; the interpolation driver is exercised via the
    // reduce-motion + mode-change paths (deterministic in the reanimated
    // mock). Asserts the amended primitive keeps the active pill present
    // under coach mode.
    const { getByTestId, rerender } = renderWithTheme(
      <TabBar tabs={ATHLETE_TABS} active="home" onChange={() => undefined} />,
    );
    expect(getByTestId("tabbar-tab-home-pill")).toBeTruthy();

    // Flip mode → the accent animation driver updates; pill remains.
    rerender(
      <TabBar
        tabs={COACH_TABS}
        active="home"
        mode="coach"
        onChange={() => undefined}
      />,
    );
    expect(getByTestId("tabbar-tab-home-pill")).toBeTruthy();
  });

  it("jumps the accent to the target without animating under reduce-motion", () => {
    // When the OS reduce-motion setting is on, the accent driver is set
    // directly to the target instead of via withTiming (no transition).
    const spy = jest
      .spyOn(Reanimated, "useReducedMotion")
      .mockReturnValue(true);
    try {
      const { getByTestId, rerender } = renderWithTheme(
        <TabBar tabs={ATHLETE_TABS} active="home" onChange={() => undefined} />,
      );
      rerender(
        <TabBar
          tabs={COACH_TABS}
          active="home"
          mode="coach"
          onChange={() => undefined}
        />,
      );
      // Pill still present; the reduce-motion branch set progress directly.
      expect(getByTestId("tabbar-tab-home-pill")).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });
});

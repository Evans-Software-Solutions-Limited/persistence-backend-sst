import { StyleSheet } from "react-native";
import { fireEvent } from "@testing-library/react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  HabitTile,
  type HabitState,
  type HabitTone,
  habitTilePressStyle,
} from "../HabitTile";

const STATES: HabitState[] = ["done", "today", "missed", "locked"];
const TONES: HabitTone[] = ["primary", "gold", "trainer", "ember", "success"];

describe("HabitTile", () => {
  it.each(STATES)("renders the %s state", (state) => {
    const { getByTestId } = renderWithTheme(
      <HabitTile state={state} tone="primary" testID="tile" />,
    );
    expect(getByTestId("tile")).toBeTruthy();
  });

  it.each(TONES)("renders the done state for tone %s", (tone) => {
    const { getByTestId } = renderWithTheme(
      <HabitTile state="done" tone={tone} testID="tile" />,
    );
    expect(getByTestId("tile")).toBeTruthy();
  });

  it("two or more shows the number in the tick's place; one keeps the tick", () => {
    const tile = (count?: number, state: HabitState = "done") =>
      renderWithTheme(
        <HabitTile
          state={state}
          tone="ember"
          size={20}
          count={count}
          testID="t"
        />,
      );
    for (const n of [2, 12]) {
      const v = tile(n);
      expect(v.getByTestId("t-count").props.children).toBe(n);
      // Large text can't push it out of the cell.
      const style = StyleSheet.flatten(v.getByTestId("t-count").props.style);
      const scale = v.getByTestId("t-count").props.maxFontSizeMultiplier;
      expect(style.lineHeight * scale).toBeLessThanOrEqual(20);
      expect(style.fontSize * scale * 0.62 * String(n).length).toBeLessThan(20);
      v.unmount();
    }
    // 0, or nothing said, on a done day is still a tick, never "0" or "1".
    for (const n of [0, 1, undefined]) {
      const v = tile(n);
      expect(v.queryByTestId("t-count")).toBeNull();
      v.unmount();
    }
    expect(tile(3, "missed").queryByTestId("t-count")).toBeNull();
  });

  it("fires onPress for an interactive (non-locked) tile", () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <HabitTile
        state="today"
        tone="primary"
        onPress={onPress}
        testID="tile"
      />,
    );
    expect(getByTestId("tile").props.accessibilityRole).toBe("button");
    fireEvent.press(getByTestId("tile"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("a plus stands in for the tick, and stays filled once done", () => {
    const { getByTestId, rerender, queryByTestId } = renderWithTheme(
      <HabitTile state="done" tone="primary" plus testID="tile" />,
    );
    const filled = StyleSheet.flatten(getByTestId("tile-cell").props.style);
    expect(getByTestId("tile-plus")).toBeTruthy();
    rerender(<HabitTile state="done" tone="primary" testID="tile" />);
    expect(queryByTestId("tile-plus")).toBeNull();
    expect(
      StyleSheet.flatten(getByTestId("tile-cell").props.style).backgroundColor,
    ).toBe(filled.backgroundColor);
  });

  it.each(TONES)("draws an open %s cell's plus in a real colour", (tone) => {
    // SVG can't resolve a theme token, so "$primary" would draw nothing.
    const view = renderWithTheme(<HabitTile state="today" tone={tone} plus />);
    const strokes = JSON.stringify(view.toJSON()).match(/"stroke":"[^"]*"/g);
    expect(strokes?.length).toBeGreaterThan(0);
    for (const s of strokes!) expect(s).toMatch(/"stroke":"#/);
  });

  it("never becomes interactive when locked, even with onPress", () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <HabitTile
        state="locked"
        tone="primary"
        onPress={onPress}
        testID="tile"
      />,
    );
    expect(getByTestId("tile").props.accessibilityRole).toBeUndefined();
    expect(getByTestId("tile").props.accessibilityState.disabled).toBe(true);
  });

  it("reflects the done state via accessibilityState.selected", () => {
    const { getByTestId } = renderWithTheme(
      <HabitTile
        state="done"
        tone="success"
        onPress={() => undefined}
        testID="tile"
      />,
    );
    expect(getByTestId("tile").props.accessibilityState.selected).toBe(true);
  });

  it("composes an accessibilityLabel from label + state", () => {
    const { getByTestId } = renderWithTheme(
      <HabitTile state="missed" tone="gold" label="Workout" testID="tile" />,
    );
    expect(getByTestId("tile").props.accessibilityLabel).toBe(
      "Workout: missed",
    );
  });

  it("honours an explicit accessibilityLabel", () => {
    const { getByTestId } = renderWithTheme(
      <HabitTile
        state="done"
        tone="primary"
        accessibilityLabel="Workout done today"
        testID="tile"
      />,
    );
    expect(getByTestId("tile").props.accessibilityLabel).toBe(
      "Workout done today",
    );
  });

  it("outlines today in a solid line and fills it once done, with a ring", () => {
    const cellOf = (el: ReturnType<typeof renderWithTheme>) =>
      StyleSheet.flatten(el.getByTestId("tile-cell").props.style) as Record<
        string,
        unknown
      >;
    const open = renderWithTheme(
      <HabitTile state="today" tone="primary" size={20} testID="tile" />,
    );
    expect(cellOf(open)).toMatchObject({
      borderTopWidth: 1.5,
      backgroundColor: "rgba(34,211,238,0.10)",
    });
    expect(cellOf(open).borderStyle).not.toBe("dashed");
    expect(open.queryByTestId("tile-ring")).toBeNull();
    open.unmount();

    const done = renderWithTheme(
      <HabitTile state="done" tone="primary" current testID="tile" />,
    );
    expect(done.getByTestId("tile-ring")).toBeTruthy();
    done.unmount();

    // A day already gone keeps no ring.
    const past = renderWithTheme(
      <HabitTile state="done" tone="primary" testID="tile" />,
    );
    expect(past.queryByTestId("tile-ring")).toBeNull();
  });

  it("press style toggles opacity", () => {
    expect(habitTilePressStyle({ pressed: true }).opacity).toBe(0.7);
    expect(habitTilePressStyle({ pressed: false }).opacity).toBe(1);
  });
});

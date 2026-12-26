import { act, fireEvent } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { RepRange } from "../RepRange";

describe("RepRange", () => {
  it("renders the min/max values", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <RepRange
        min={8}
        max={12}
        onMin={jest.fn()}
        onMax={jest.fn()}
        minTestID="reps-min-input"
        maxTestID="reps-max-input"
      />,
    );
    expect(getByText("Rep range")).toBeTruthy();
    expect(getByTestId("reps-min-input").props.value).toBe("8");
    expect(getByTestId("reps-max-input").props.value).toBe("12");
  });

  it("hides the eyebrow for a per-set row and names the fields for screen readers", () => {
    const { queryByText, getByLabelText } = renderWithTheme(
      <RepRange
        min={8}
        max={10}
        onMin={jest.fn()}
        onMax={jest.fn()}
        label={null}
        minAccessibilityLabel="Set 1 reps, from"
        maxAccessibilityLabel="Set 1 reps, up to"
      />,
    );
    expect(queryByText("Rep range")).toBeNull();
    expect(getByLabelText("Set 1 reps, from").props.value).toBe("8");
    expect(getByLabelText("Set 1 reps, up to").props.value).toBe("10");
  });

  it("fires onMin/onMax on keystroke and onMinBlur/onMaxBlur with the buffered text", () => {
    const onMin = jest.fn();
    const onMax = jest.fn();
    const onMinBlur = jest.fn();
    const onMaxBlur = jest.fn();
    const { getByTestId } = renderWithTheme(
      <RepRange
        min={8}
        max={12}
        onMin={onMin}
        onMax={onMax}
        onMinBlur={onMinBlur}
        onMaxBlur={onMaxBlur}
        minTestID="reps-min-input"
        maxTestID="reps-max-input"
      />,
    );

    fireEvent.changeText(getByTestId("reps-min-input"), "10");
    expect(onMin).toHaveBeenCalledWith("10");
    fireEvent(getByTestId("reps-min-input"), "blur");
    expect(onMinBlur).toHaveBeenCalledWith("10");

    fireEvent.changeText(getByTestId("reps-max-input"), "15");
    expect(onMax).toHaveBeenCalledWith("15");
    fireEvent(getByTestId("reps-max-input"), "blur");
    expect(onMaxBlur).toHaveBeenCalledWith("15");
  });

  it("keeps each buffer independent and empty-safe (no 0-flash) while mid-edit", () => {
    const { getByTestId } = renderWithTheme(
      <RepRange
        min={8}
        max={12}
        onMin={jest.fn()}
        onMax={jest.fn()}
        minTestID="reps-min-input"
        maxTestID="reps-max-input"
      />,
    );
    fireEvent.changeText(getByTestId("reps-min-input"), "");
    expect(getByTestId("reps-min-input").props.value).toBe("");
    expect(getByTestId("reps-max-input").props.value).toBe("12");
  });
  it("Next goes from min to max, then on to the next field, keeping the keyboard up", () => {
    const { KeyboardController } = jest.requireMock(
      "react-native-keyboard-controller",
    );
    KeyboardController.setFocusTo.mockClear();
    const { getByTestId } = renderWithTheme(
      <RepRange
        min={8}
        max={12}
        onMin={jest.fn()}
        onMax={jest.fn()}
        minTestID="min"
        maxTestID="max"
      />,
    );
    const min = getByTestId("min");
    const max = getByTestId("max");
    for (const input of [min, max]) {
      expect(input.props.returnKeyType).toBe("next");
      expect(input.props.blurOnSubmit).toBe(false);
      expect(input.props.selectTextOnFocus).toBe(true);
    }
    fireEvent(min, "submitEditing");
    expect(KeyboardController.setFocusTo).not.toHaveBeenCalled();
    fireEvent(max, "submitEditing");
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith("next");
  });

  describe("the fields' tap area", () => {
    const before = Dimensions.get("window");
    const textSize = (fontScale: number) =>
      act(() => Dimensions.set({ window: { ...before, fontScale } }));
    afterEach(() => textSize(before.fontScale));

    /** One line of the 14pt numbers at normal text size, at the least. */
    const LINE = 17.5;
    const fields = (fontScale: number, tapRoomAbove?: number) => {
      textSize(fontScale);
      const { getByTestId } = renderWithTheme(
        <RepRange
          min={8}
          max={12}
          onMin={jest.fn()}
          onMax={jest.fn()}
          minTestID="min"
          maxTestID="max"
          tapRoomAbove={tapRoomAbove}
        />,
      );
      return ["min", "max"].map((id) =>
        StyleSheet.flatten(getByTestId(id).props.style),
      );
    };

    it.each([0.82, 1, 1.29, 1.3, 2, 3.1])(
      "is 44pt high at %sx text, and moves nothing that is drawn",
      (fontScale) => {
        for (const style of fields(fontScale)) {
          const height =
            LINE * fontScale + style.paddingTop + style.paddingBottom;
          expect(height).toBeGreaterThanOrEqual(44);
          // The space inside is taken back outside, so the box and the numbers
          // stay where they were.
          for (const side of ["Top", "Bottom", "Left", "Right"] as const)
            expect(style[`margin${side}`]).toBe(-style[`padding${side}`]);
        }
      },
    );

    it("goes below the box when there is a control just above it", () => {
      for (const style of fields(1.3, 2)) {
        // 5 inside the box, its line, and the 2 free above it.
        expect(style.paddingTop).toBe(8);
        expect(style.paddingBottom).toBeGreaterThan(8);
        expect(
          LINE * 1.3 + style.paddingTop + style.paddingBottom,
        ).toBeGreaterThanOrEqual(44);
      }
    });

    it("reaches the box's side and the dash, so it is wide enough too", () => {
      const [min, max] = fields(1);
      expect(min).toMatchObject({ paddingLeft: 8, paddingRight: 4 });
      expect(max).toMatchObject({ paddingLeft: 4, paddingRight: 8 });
    });
  });
});

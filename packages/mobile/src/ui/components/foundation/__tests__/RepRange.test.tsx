import { fireEvent } from "@testing-library/react-native";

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
});

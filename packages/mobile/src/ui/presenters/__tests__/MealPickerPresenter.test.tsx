import { act, fireEvent, within } from "@testing-library/react-native";
import { Modal } from "react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { dropdownPosition, MealPickerPresenter } from "../MealPickerPresenter";

describe("dropdownPosition", () => {
  const window = { width: 390, height: 844 };
  const trigger = { x: 250, y: 200, width: 120, height: 40 };

  it("sits under the value with right edges aligned", () => {
    const p = dropdownPosition(trigger, 3, window);
    expect(p.top).toBe(200 + 40 + 6);
    expect(p.left + p.width).toBe(250 + 120);
    expect(p.maxHeight).toBe(3 * 44 + 8);
  });

  it("flips above the value near the bottom of the screen", () => {
    const low = { ...trigger, y: 760 };
    const p = dropdownPosition(low, 4, window);
    expect(p.top + p.maxHeight).toBe(760 - 6);
  });

  it("stays inside the screen on the left", () => {
    const p = dropdownPosition({ ...trigger, x: 0, width: 40 }, 2, window);
    expect(p.left).toBe(12);
  });

  it("centres until the value has been measured", () => {
    const p = dropdownPosition(null, 2, window);
    expect(p.left).toBe((390 - p.width) / 2);
  });
});

// PER-174 (canvas N2b / N2c / N30): the Meal field picks one of Your meals.
const MEALS = [
  { key: "m1", label: "Breakfast" },
  { key: "m4", label: "Meal 4" },
  { key: "m6", label: "Before bed" },
];

function render(value = "m4") {
  const onChange = jest.fn();
  const v = renderWithTheme(
    <MealPickerPresenter meals={MEALS} value={value} onChange={onChange} />,
  );
  return { ...v, onChange };
}

describe("MealPickerPresenter", () => {
  it("reads Meal with the picked meal's name, closed", () => {
    const v = render();
    expect(v.getByText("Meal")).toBeTruthy();
    expect(v.getByTestId("meal-picker-value").props.children).toBe("Meal 4");
    expect(v.getByLabelText("Meal, Meal 4")).toBeTruthy();
    expect(v.queryByTestId("meal-picker-options")).toBeNull();
  });

  it("lists every one of Your meals, the picked one ticked", () => {
    const v = render();
    fireEvent.press(v.getByTestId("meal-picker"));
    expect(v.getByText("Before bed")).toBeTruthy();
    const checked = MEALS.map(
      (m) =>
        v.getByTestId(`meal-picker-option-${m.key}`).props.accessibilityState
          .checked,
    );
    expect(checked).toEqual([false, true, false]);
  });

  it("a pick calls onChange with the meal's key and closes the list", () => {
    const v = render();
    fireEvent.press(v.getByTestId("meal-picker"));
    fireEvent.press(v.getByTestId("meal-picker-option-m6"));
    expect(v.onChange).toHaveBeenCalledWith("m6");
    expect(v.queryByTestId("meal-picker-options")).toBeNull();
  });

  it("a second tap on the value closes the list without a pick", () => {
    const v = render();
    fireEvent.press(v.getByTestId("meal-picker"));
    fireEvent.press(v.getByTestId("meal-picker"));
    expect(v.queryByTestId("meal-picker-options")).toBeNull();
    expect(v.onChange).not.toHaveBeenCalled();
  });

  it("drops the list over the screen instead of pushing the form down", () => {
    const v = render();
    fireEvent.press(v.getByTestId("meal-picker"));
    // The options live in a floating dropdown inside a modal layer…
    const modal = v.UNSAFE_getByType(Modal);
    expect(modal.props.visible).toBe(true);
    expect(modal.props.transparent).toBe(true);
    expect(
      within(v.getByTestId("meal-picker-dropdown")).getByTestId(
        "meal-picker-options",
      ),
    ).toBeTruthy();
  });

  it("tapping outside the list closes it without a pick", () => {
    const v = render();
    fireEvent.press(v.getByTestId("meal-picker"));
    fireEvent.press(v.getByTestId("meal-picker-backdrop"));
    expect(v.queryByTestId("meal-picker-options")).toBeNull();
    expect(v.onChange).not.toHaveBeenCalled();
  });

  it("Android back closes the list without a pick", () => {
    const v = render();
    fireEvent.press(v.getByTestId("meal-picker"));
    act(() => {
      v.UNSAFE_getByType(Modal).props.onRequestClose();
    });
    expect(v.queryByTestId("meal-picker-options")).toBeNull();
    expect(v.onChange).not.toHaveBeenCalled();
  });

  it("shows no name for a key that isn't one of Your meals", () => {
    const v = render("gone");
    expect(v.getByTestId("meal-picker-value").props.children).toBe("");
  });
});

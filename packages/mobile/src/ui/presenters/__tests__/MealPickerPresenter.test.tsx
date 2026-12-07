import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { MealPickerPresenter } from "../MealPickerPresenter";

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

  it("shows no name for a key that isn't one of Your meals", () => {
    const v = render("gone");
    expect(v.getByTestId("meal-picker-value").props.children).toBe("");
  });
});

import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  PlanMealDetailSheetPresenter,
  PlanMealLogSheetPresenter,
  type PlanMealDetailSheetProps,
  type PlanMealLogSheetProps,
} from "../PlanMealSheetsPresenter";

describe("PlanMealDetailSheetPresenter", () => {
  const props = (): PlanMealDetailSheetProps => ({
    visible: true,
    onClose: jest.fn(),
    eyebrow: "Breakfast · Training day",
    title: "Pre-lift fuel",
    kcal: 535,
    carbsG: 60,
    fatG: 15,
    proteinG: 32,
    items: [
      {
        id: "i1",
        name: "Bagel",
        kcal: 400,
        macros: "50g C · 10g F · 20g P",
        amount: "1 serving",
        ingredients: null,
      },
      {
        id: "i2",
        name: "Overnight oats",
        kcal: 135,
        macros: "10g C · 5g F · 12g P",
        amount: "2 portions",
        ingredients: "Oats 80 g, Milk 200 ml",
      },
    ],
    onAddToToday: jest.fn(),
  });

  it("shows the meal's name, total, each item's portion and macros", () => {
    const p = props();
    const r = renderWithTheme(<PlanMealDetailSheetPresenter {...p} />);
    expect(r.getByRole("header", { name: "Pre-lift fuel" })).toBeTruthy();
    expect(r.getByText("Breakfast · Training day")).toBeTruthy();
    expect(r.getByTestId("plan-meal-detail-kcal").props.children).toBe("535");
    expect(r.getByText("2 items")).toBeTruthy();
    expect(r.getByText("1 serving")).toBeTruthy();
    expect(r.getByText("2 portions")).toBeTruthy();
    expect(r.getByText("50g C · 10g F · 20g P")).toBeTruthy();
    expect(
      r.getByTestId("plan-meal-detail-item-i2-ingredients").props.children,
    ).toBe("Oats 80 g, Milk 200 ml");
    expect(r.queryByTestId("plan-meal-detail-item-i1-ingredients")).toBeNull();
    fireEvent.press(r.getByTestId("plan-meal-detail-add"));
    expect(p.onAddToToday).toHaveBeenCalled();
  });

  it("is read-only: nothing to edit", () => {
    const r = renderWithTheme(<PlanMealDetailSheetPresenter {...props()} />);
    expect(r.UNSAFE_queryAllByProps({ editable: true })).toHaveLength(0);
    expect(r.queryByText(/Edit|Swap|Remove/)).toBeNull();
  });
});

describe("PlanMealLogSheetPresenter", () => {
  const props = (
    over: Partial<PlanMealLogSheetProps> = {},
  ): PlanMealLogSheetProps => ({
    visible: true,
    onClose: jest.fn(),
    mealName: "Pre-lift fuel",
    meals: [
      { key: "b", label: "Breakfast" },
      { key: "l", label: "Lunch" },
    ],
    value: "b",
    onChange: jest.fn(),
    onConfirm: jest.fn(),
    ...over,
  });

  it("asks which meal, starting on the given one, and adds to it", () => {
    const p = props();
    const r = renderWithTheme(<PlanMealLogSheetPresenter {...p} />);
    expect(r.getByText("Which meal should it go in?")).toBeTruthy();
    expect(
      r.getByTestId("plan-meal-log-option-b").props.accessibilityState.checked,
    ).toBe(true);
    fireEvent.press(r.getByTestId("plan-meal-log-option-l"));
    expect(p.onChange).toHaveBeenCalledWith("l");
    expect(r.getByText("Add to Breakfast")).toBeTruthy();
    fireEvent.press(r.getByTestId("plan-meal-log-confirm"));
    expect(p.onConfirm).toHaveBeenCalled();
  });

  it("can't add until a meal is picked", () => {
    const p = props({ value: "" });
    const r = renderWithTheme(<PlanMealLogSheetPresenter {...p} />);
    const btn = r.getByTestId("plan-meal-log-confirm");
    expect(btn.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(btn);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });
});

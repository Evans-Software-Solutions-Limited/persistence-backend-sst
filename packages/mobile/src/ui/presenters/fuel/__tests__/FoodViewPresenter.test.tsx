import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  FoodViewLogActions,
  FoodViewPresenter,
  FoodViewSheetPresenter,
  type FoodViewProps,
  type FoodViewSheetProps,
} from "../FoodViewPresenter";

function props(over: Partial<FoodViewProps> = {}): FoodViewProps {
  return {
    title: "Bagel",
    source: { kind: "database", text: "From Open Food Facts" },
    servings: [
      { key: "own", label: "1 bagel (85 g)" },
      { key: "100", label: "100 g" },
      { key: "1", label: "1 g" },
    ],
    servingKey: "own",
    onSelectServing: jest.fn(),
    amountText: "1.25",
    onChangeAmount: jest.fn(),
    weightLabel: "106 g",
    meals: [
      { key: "m-b", label: "Breakfast" },
      { key: "m-4", label: "Meal 4" },
    ],
    mealKey: "m-b",
    mealLabel: "Breakfast",
    onSelectMeal: jest.fn(),
    chips: [
      { label: "½", value: 0.5, on: false },
      { label: "1 bagel", value: 1, on: false },
    ],
    onPickChip: jest.fn(),
    macros: { kcal: 230, proteinG: 8.9, carbsG: 46, fatG: 1.2 },
    factsFor: "106 g",
    per100: { kcal: 216, proteinG: 8.4, carbsG: 43.3, fatG: 1.1 },
    confirmLabel: "Save",
    onConfirm: jest.fn(),
    canConfirm: true,
    ...over,
  };
}

describe("FoodViewPresenter (canvas N3)", () => {
  it("draws the name, source line, fields, ring and facts", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <FoodViewPresenter {...props()} />,
    );
    expect(getByText("Bagel")).toBeTruthy();
    expect(getByText("From Open Food Facts")).toBeTruthy();
    expect(getByText("Serving size")).toBeTruthy();
    expect(getByTestId("food-view-serving-value").props.children).toBe(
      "1 bagel (85 g)",
    );
    expect(getByText("type any amount")).toBeTruthy();
    expect(getByTestId("food-view-amount").props.value).toBe("1.25");
    expect(getByText("= 106 g")).toBeTruthy();
    expect(getByTestId("food-view-meal-value").props.children).toBe(
      "Breakfast",
    );
    expect(getByTestId("food-view-kcal").props.children).toBe("230");
    expect(getByTestId("food-view-ring").props.accessibilityLabel).toBe(
      "230 kcal: carbs 80 percent, fat 5 percent, protein 15 percent",
    );
    expect(getByText("Nutrition facts · for 106 g")).toBeTruthy();
    expect(getByTestId("food-view-fact-energy").props.children).toBe(
      "230 kcal",
    );
    expect(getByTestId("food-view-fact-fat").props.children).toBe("1.2 g");
    expect(getByTestId("food-view-fact-carbohydrate").props.children).toBe(
      "46 g",
    );
    expect(getByTestId("food-view-fact-protein").props.children).toBe("8.9 g");
  });

  it("switches the facts to per 100 g and back", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <FoodViewPresenter {...props()} />,
    );
    fireEvent.press(getByText("Per 100 g"));
    expect(getByText("Nutrition facts · per 100 g")).toBeTruthy();
    expect(getByTestId("food-view-fact-energy").props.children).toBe(
      "216 kcal",
    );
    fireEvent.press(getByText("For 106 g"));
    expect(getByText("Nutrition facts · for 106 g")).toBeTruthy();
  });

  it("hides the per 100 g switch and the weight when there are none", () => {
    const { queryByText, queryByTestId } = renderWithTheme(
      <FoodViewPresenter
        {...props({ per100: null, weightLabel: null, factsFor: "1 portion" })}
      />,
    );
    expect(queryByText("Per 100 g")).toBeNull();
    expect(queryByTestId("food-view-weight")).toBeNull();
    expect(queryByText("Nutrition facts · for 1 portion")).toBeTruthy();
  });

  it("picks a serving and a meal from their lists", () => {
    const p = props();
    const { getByTestId, queryByTestId } = renderWithTheme(
      <FoodViewPresenter {...p} />,
    );
    expect(queryByTestId("food-view-serving-choices")).toBeNull();
    fireEvent.press(getByTestId("food-view-serving"));
    fireEvent.press(getByTestId("food-view-serving-1"));
    expect(p.onSelectServing).toHaveBeenCalledWith("1");
    expect(queryByTestId("food-view-serving-choices")).toBeNull();

    fireEvent.press(getByTestId("food-view-meal"));
    fireEvent.press(getByTestId("food-view-meal-m-4"));
    expect(p.onSelectMeal).toHaveBeenCalledWith("m-4");
  });

  it("shows the meal without a picker when it can't be changed", () => {
    const { queryByTestId, getByTestId } = renderWithTheme(
      <FoodViewPresenter
        {...props({
          onSelectMeal: undefined,
          meals: [{ key: "m-b", label: "Breakfast" }],
        })}
      />,
    );
    expect(queryByTestId("food-view-meal")).toBeNull();
    expect(getByTestId("food-view-meal-value").props.children).toBe(
      "Breakfast",
    );
  });

  it("types an amount, picks a chip and confirms", () => {
    const p = props();
    const { getByTestId } = renderWithTheme(<FoodViewPresenter {...p} />);
    fireEvent.changeText(getByTestId("food-view-amount"), "2");
    expect(p.onChangeAmount).toHaveBeenCalledWith("2");
    fireEvent.press(getByTestId("food-view-chip-0.5"));
    expect(p.onPickChip).toHaveBeenCalledWith(0.5);
    fireEvent.press(getByTestId("food-view-confirm"));
    expect(p.onConfirm).toHaveBeenCalled();
  });

  it("won't confirm while the amount isn't accepted", () => {
    const p = props({ canConfirm: false });
    const { getByTestId } = renderWithTheme(<FoodViewPresenter {...p} />);
    fireEvent.press(getByTestId("food-view-confirm"));
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ["scanned", "Scanned · USDA"],
    ["custom", "Added by you"],
    ["recipe", "Your recipe"],
    ["estimate", "AI estimate"],
  ] as const)("draws a %s source line", (kind, text) => {
    const { getByText } = renderWithTheme(
      <FoodViewPresenter {...props({ source: { kind, text } })} />,
    );
    expect(getByText(text)).toBeTruthy();
  });

  it("shows a dash for the shares when there is nothing to share", () => {
    const { getByTestId, getAllByText } = renderWithTheme(
      <FoodViewPresenter
        {...props({ macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 } })}
      />,
    );
    expect(getByTestId("food-view-ring").props.accessibilityLabel).toBe(
      "0 kcal",
    );
    expect(getAllByText("—")).toHaveLength(3);
  });
});

describe("FoodViewPresenter edge cases", () => {
  it("falls back to the first serving for an unknown key, and to nothing", () => {
    const { getByTestId, rerender } = renderWithTheme(
      <FoodViewPresenter {...props({ servingKey: "nope" })} />,
    );
    expect(getByTestId("food-view-serving-value").props.children).toBe(
      "1 bagel (85 g)",
    );
    rerender(<FoodViewPresenter {...props({ servings: [] })} />);
    expect(getByTestId("food-view-serving-value").props.children).toBe("");
  });
});

describe("FoodViewLogActions (canvas N2c)", () => {
  it("logs, and hands over to Quick log", () => {
    const onLog = jest.fn();
    const onQuickLog = jest.fn();
    const { getByTestId } = renderWithTheme(
      <FoodViewLogActions
        label="Log 334 kcal to Meal 4"
        canLog
        onLog={onLog}
        onQuickLog={onQuickLog}
      />,
    );
    fireEvent.press(getByTestId("food-view-log"));
    expect(onLog).toHaveBeenCalled();
    fireEvent.press(getByTestId("food-view-quick-log"));
    expect(onQuickLog).toHaveBeenCalled();
  });

  it("won't log while the amount isn't accepted", () => {
    const onLog = jest.fn();
    const { getByTestId } = renderWithTheme(
      <FoodViewLogActions
        label="Log to Meal 4"
        canLog={false}
        onLog={onLog}
        onQuickLog={jest.fn()}
      />,
    );
    fireEvent.press(getByTestId("food-view-log"));
    expect(onLog).not.toHaveBeenCalled();
  });
});

describe("FoodViewSheetPresenter (logged food)", () => {
  it("pins Remove from <meal> below the view", () => {
    const p: FoodViewSheetProps = {
      ...props(),
      visible: true,
      onClose: jest.fn(),
      onRemove: jest.fn(),
    };
    const { getByText } = renderWithTheme(<FoodViewSheetPresenter {...p} />);
    fireEvent.press(getByText("Remove from Breakfast"));
    expect(p.onRemove).toHaveBeenCalled();
  });
});

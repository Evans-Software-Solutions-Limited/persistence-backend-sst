import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { PortionStepperPresenter } from "../PortionStepperPresenter";
import { FoodViewPresenter } from "../fuel/FoodViewPresenter";

describe("food view pieces in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes an open food view when the language changes", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <FoodViewPresenter
        title="Bagel"
        source={{ kind: "database", text: "From Open Food Facts" }}
        servings={[{ key: "own", label: "100 g" }]}
        servingKey="own"
        onSelectServing={jest.fn()}
        amountText="1"
        onChangeAmount={jest.fn()}
        weightLabel="100 g"
        meals={[]}
        mealKey=""
        mealLabel="Frühstück"
        chips={[]}
        onPickChip={jest.fn()}
        macros={{ kcal: 1230, proteinG: 8.9, carbsG: 46, fatG: 1.2 }}
        factsFor="100 g"
        per100={{ kcal: 216, proteinG: 8.4, carbsG: 43.3, fatG: 1.1 }}
        confirmLabel="Save"
        onConfirm={jest.fn()}
        canConfirm
      />,
    );
    expect(getByText("Serving size")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(getByText("Portionsgröße")).toBeTruthy();
    expect(getByText("beliebig eingeben")).toBeTruthy();
    expect(getByText("Nährwerte · für 100 g")).toBeTruthy();
    expect(getByTestId("food-view-fact-energy").props.children).toBe(
      "1.230 kcal",
    );
    // The testID stays, whatever the row is called.
    expect(getByTestId("food-view-fact-carbohydrate").props.children).toBe(
      "46 g",
    );
    expect(getByTestId("food-view-fact-fat").props.children).toBe("1,2 g");
    fireEvent.press(getByText("Pro 100 g"));
    expect(getByText("Nährwerte · pro 100 g")).toBeTruthy();
  });

  it("writes a half portion with a comma", () => {
    setCurrentLanguage("de");
    const { getByText } = renderWithTheme(
      <PortionStepperPresenter
        value={1.5}
        unit="Portionen"
        onDec={jest.fn()}
        onInc={jest.fn()}
      />,
    );
    expect(getByText("1,5")).toBeTruthy();
  });
});

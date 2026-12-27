import { act, fireEvent } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  AiDraftConfirmPresenter,
  logLabel,
  shownUnit,
  type AiDraftItem,
} from "../AiDraftConfirmPresenter";

const rice: AiDraftItem = {
  name: "White rice",
  quantity: 1.25,
  unit: "cup",
  estimatedGrams: 0,
  byQuantity: true,
  kcal: 1240,
  proteinG: 5,
  carbsG: 45,
  fatG: 1,
  confidence: 0.92,
  on: true,
};

function render(onEditGrams = jest.fn(), onFixFood?: jest.Mock) {
  return renderWithTheme(
    <AiDraftConfirmPresenter
      items={[rice]}
      onEditGrams={onEditGrams}
      totalKcal={1240}
      meals={[{ key: "m1", label: "Meal 1" }]}
      mealKey="m1"
      onMealChange={jest.fn()}
      onConfirm={jest.fn()}
      onFixFood={onFixFood}
    />,
  );
}

const FIELD = "ai-draft-confirm-item-0-grams";

afterEach(() => act(() => setCurrentLanguage("en")));

it("keeps the English button text for one food and two", () => {
  expect(logLabel(1, 1240)).toBe("Log 1 food · 1,240 kcal");
  expect(logLabel(2, 1240)).toBe("Log 2 foods · 1,240 kcal");
});

it("changes an open review, its numbers and the field being typed in", () => {
  const onEditGrams = jest.fn();
  const screen = render(onEditGrams);
  fireEvent(screen.getByTestId(FIELD), "focus");
  expect(screen.getByTestId(FIELD).props.value).toBe("1.25");

  act(() => setCurrentLanguage("de"));
  expect(screen.getByTestId(FIELD).props.value).toBe("1,25");
  expect(screen.getByText("Wahrscheinlich · 92 %")).toBeTruthy();
  expect(screen.getByText("1 erfassen · 1.240 kcal")).toBeTruthy();
  expect(screen.getByText("1.240")).toBeTruthy();
  // The AI's own words stay as they came.
  expect(screen.getByText("White rice")).toBeTruthy();

  fireEvent.changeText(screen.getByTestId(FIELD), "1,125");
  expect(onEditGrams).toHaveBeenLastCalledWith(0, 1.125);
});

it("shows the app's own serving in German and leaves other units alone", () => {
  expect(shownUnit("serving")).toBe("serving");
  expect(shownUnit("portion")).toBe("portion");
  setCurrentLanguage("de");
  expect(shownUnit("serving")).toBe("Portion");
  expect(shownUnit("g")).toBe("g");
  expect(shownUnit("slice")).toBe("slice");
});

it("offers the swap in German, on screen and to a screen reader", () => {
  setCurrentLanguage("de");
  const screen = render(jest.fn(), jest.fn());
  expect(screen.getByText("Tauschen")).toBeTruthy();
  const button = screen.getByTestId("ai-draft-confirm-item-0-fix");
  expect(button.props.accessibilityLabel).toBe(
    "White rice. Lebensmittel tauschen",
  );
  expect(button.props.accessibilityValue.text).toBe("Wahrscheinlich · 92 %");
});

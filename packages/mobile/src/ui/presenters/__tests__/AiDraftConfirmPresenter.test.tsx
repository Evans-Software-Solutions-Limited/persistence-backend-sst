import { fireEvent } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type TextStyle } from "react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  AiDraftConfirmPresenter,
  confidenceWords,
  formatPortion,
  isFoundItem,
  logLabel,
  type AiDraftConfirmProps,
  type AiDraftItem,
} from "../AiDraftConfirmPresenter";

const item = (over: Partial<AiDraftItem> = {}): AiDraftItem => ({
  name: "Chicken breast, grilled",
  quantity: 1,
  unit: "piece",
  estimatedGrams: 150,
  kcal: 248,
  proteinG: 46,
  carbsG: 0,
  fatG: 5,
  confidence: 0.92,
  on: true,
  ...over,
});

const THREE = [
  item(),
  item({
    name: "White rice, boiled",
    estimatedGrams: 180,
    kcal: 216,
    confidence: 0.88,
  }),
  item({ name: "Broccoli", estimatedGrams: 80, kcal: 34, confidence: 0.61 }),
];

// PER-174: Your meals, not the four slots.
const MEALS = [
  { key: "m1", label: "Breakfast" },
  { key: "m4", label: "Meal 4" },
  { key: "m5", label: "Post-workout" },
];

function render(over: Partial<AiDraftConfirmProps> = {}) {
  const props: AiDraftConfirmProps = {
    items: THREE,
    onEditGrams: jest.fn(),
    totalKcal: 498,
    meals: MEALS,
    mealKey: "m4",
    onMealChange: jest.fn(),
    onConfirm: jest.fn(),
    ...over,
  };
  return {
    ...renderWithTheme(<AiDraftConfirmPresenter {...props} />),
    props,
  };
}

const textStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as StyleProp<TextStyle>) ??
    {}) as TextStyle;

describe("formatPortion", () => {
  it("whole grams and ml; counts and cups to 2 decimals", () => {
    expect(formatPortion(150.6, "g")).toBe("151");
    expect(formatPortion(14.4, "ML")).toBe("14");
    expect(formatPortion(0.25, "cup")).toBe("0.25");
    expect(formatPortion(1.333, "slice")).toBe("1.33");
    expect(formatPortion(2, "slice")).toBe("2");
    expect(formatPortion(0.2, "ml")).toBe("0.2");
    expect(formatPortion(0, "g")).toBe("0");
    // Under 1 keeps decimals; from 1 up, whole (lead 6).
    expect(formatPortion(0.6, "ml")).toBe("0.6");
    expect(formatPortion(1.4, "g")).toBe("1");
    expect(formatPortion(1.5, "g")).toBe("2");
  });
});

describe("confidenceWords", () => {
  it("reads Likely at 0.7 or more, Check this below", () => {
    expect(confidenceWords(0.92)).toBe("Likely · 92%");
    expect(confidenceWords(0.7)).toBe("Likely · 70%");
    expect(confidenceWords(0.61)).toBe("Check this · 61%");
  });
});

describe("AiDraftConfirmPresenter (N2b, PER-175)", () => {
  it("draws simple rows: name, confidence in words, portion chip, kcal", () => {
    const v = render();
    expect(v.getByText("Chicken breast, grilled")).toBeTruthy();
    expect(v.getByText("Likely · 92%")).toBeTruthy();
    expect(v.getByText("Likely · 88%")).toBeTruthy();
    expect(v.getByText("Check this · 61%")).toBeTruthy();
    expect(v.getByTestId("ai-draft-confirm-item-0-grams").props.value).toBe(
      "150",
    );
    expect(v.getByTestId("ai-draft-confirm-item-0-kcal").props.children).toBe(
      "248",
    );
    // No summary card, checkboxes or "% sure" pills any more.
    expect(v.queryByTestId("ai-draft-confirm-summary-card")).toBeNull();
    expect(v.queryByRole("checkbox")).toBeNull();
    expect(v.queryByText(/sure/i)).toBeNull();
  });

  it("likely is green, check this is amber; kcal is mono", () => {
    const v = render();
    expect(textStyle(v.getByText("Likely · 92%")).color).toBe("#34D399");
    expect(textStyle(v.getByText("Check this · 61%")).color).toBe("#FBBF24");
    const kcal = textStyle(v.getByTestId("ai-draft-confirm-item-0-kcal"));
    expect(String(kcal.fontFamily)).toMatch(/mono/i);
  });

  it("the portion chip shows the item's unit, grams by default", () => {
    const v = render({
      items: [item(), item({ name: "Bread", portionUnit: "slice" })],
    });
    expect(v.getByText("g")).toBeTruthy();
    expect(v.getByText("slice")).toBeTruthy();
    expect(v.getByLabelText("Portion of Bread, slice")).toBeTruthy();
  });

  it("names the source: AI estimate, with the caller's note", () => {
    const v = render({ note: "Portions are estimated from the photo." });
    expect(v.getByText("AI estimate")).toBeTruthy();
    expect(v.getByText(/Portions are estimated from the photo\./)).toBeTruthy();
  });

  it("a food added from search says so instead of a confidence", () => {
    const v = render({ items: [item({ foodId: "f-1", confidence: 1 })] });
    expect(v.getByText("Added from search")).toBeTruthy();
    expect(v.queryByText(/Likely/)).toBeNull();
  });

  it("the cyan button reads Log N · total kcal", () => {
    const v = render();
    expect(v.getByText("Log 3 foods · 498 kcal")).toBeTruthy();
    fireEvent.press(v.getByTestId("ai-draft-confirm-add"));
    expect(v.props.onConfirm).toHaveBeenCalled();
  });

  it("counts only the foods that will be logged", () => {
    const v = render({
      items: [item(), item({ name: "Rice", estimatedGrams: 0, on: false })],
      totalKcal: 248,
    });
    expect(v.getByText("Log 1 food · 248 kcal")).toBeTruthy();
  });

  it("disables Log when nothing will be logged", () => {
    const v = render({ items: [item({ on: false })], totalKcal: 0 });
    expect(
      v.getByTestId("ai-draft-confirm-add").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("shows Logging… while confirming and Logged ✓ after", () => {
    const confirming = render({ confirming: true });
    expect(confirming.getByText("Logging…")).toBeTruthy();
    confirming.unmount();
    const added = render({ added: true });
    expect(added.getByText("Logged ✓")).toBeTruthy();
    expect(
      added.getByTestId("ai-draft-confirm-add").props.accessibilityState
        .disabled,
    ).toBe(true);
  });

  it("Add missing appears only when the caller handles it", () => {
    expect(render().queryByText("Add missing")).toBeNull();
    const onAddMissing = jest.fn();
    const v = render({ onAddMissing });
    fireEvent.press(v.getByTestId("ai-draft-confirm-add-missing"));
    expect(onAddMissing).toHaveBeenCalled();
    expect(v.getByText("Log 3 foods · 498 kcal")).toBeTruthy();
  });

  it("typing a portion calls onEditGrams with the parsed number", () => {
    const v = render();
    fireEvent.changeText(v.getByTestId("ai-draft-confirm-item-1-grams"), "200");
    expect(v.props.onEditGrams).toHaveBeenCalledWith(1, 200);
  });

  it("letters strip to 0; a second decimal point is ignored", () => {
    const v = render();
    const input = () => v.getByTestId("ai-draft-confirm-item-0-grams");
    fireEvent.changeText(input(), "abc");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 0);
    fireEvent.changeText(input(), "1.2");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 1.2);
    const calls = (v.props.onEditGrams as jest.Mock).mock.calls.length;
    fireEvent.changeText(input(), "1.2.3");
    expect(v.props.onEditGrams).toHaveBeenCalledTimes(calls);
    expect(input().props.value).toBe("1.2");
  });

  it("typing 1.5 keeps the decimal point while editing (PER-175 lead 1)", () => {
    const v = render({
      items: [item({ name: "Bread", portionUnit: "slice", estimatedGrams: 1 })],
    });
    const input = () => v.getByTestId("ai-draft-confirm-item-0-grams");
    fireEvent(input(), "focus");
    fireEvent.changeText(input(), "1.");
    expect(input().props.value).toBe("1.");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 1);
    fireEvent.changeText(input(), "1.5");
    expect(input().props.value).toBe("1.5");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 1.5);
    // Leaving the field shows the value the draft holds again.
    fireEvent(input(), "blur");
    expect(input().props.value).toBe("1");
  });

  it("a comma decimal (iOS decimal pad, comma locales) types 1,5 as 1.5", () => {
    const v = render({
      items: [item({ name: "Bread", portionUnit: "slice", estimatedGrams: 1 })],
    });
    const input = () => v.getByTestId("ai-draft-confirm-item-0-grams");
    fireEvent(input(), "focus");
    fireEvent.changeText(input(), "1,5");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 1.5);
    expect(input().props.value).toBe("1,5");
    // A thousand typed with a comma is a thousand, not 1.
    fireEvent.changeText(input(), "1,000");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 1000);
  });

  it("never shows a positive gram or ml portion as 0", () => {
    const v = render({
      items: [
        item({ name: "Vanilla", portionUnit: "ml", estimatedGrams: 0.2 }),
      ],
    });
    expect(v.getByTestId("ai-draft-confirm-item-0-grams").props.value).toBe(
      "0.2",
    );
  });

  it("shows a 0.25 cup as 0.25, not rounded to 0", () => {
    const v = render({
      items: [
        item({ name: "Oats", portionUnit: "cup", estimatedGrams: 0.25 }),
        item({ name: "Milk", portionUnit: "cup", estimatedGrams: 0.5 }),
      ],
    });
    expect(v.getByTestId("ai-draft-confirm-item-0-grams").props.value).toBe(
      "0.25",
    );
    expect(v.getByTestId("ai-draft-confirm-item-1-grams").props.value).toBe(
      "0.5",
    );
  });

  it("shows grams and millilitres as whole numbers", () => {
    const v = render({
      items: [
        item({ estimatedGrams: 150.4 }),
        item({ name: "Oil", portionUnit: "ml", estimatedGrams: 14.6 }),
      ],
    });
    expect(v.getByTestId("ai-draft-confirm-item-0-grams").props.value).toBe(
      "150",
    );
    expect(v.getByTestId("ai-draft-confirm-item-1-grams").props.value).toBe(
      "15",
    );
  });

  it("an AI item with no portion basis says its calories stay as estimated", () => {
    const v = render({
      items: [item({ name: "Smoothie", fixedKcal: true, estimatedGrams: 0 })],
    });
    expect(v.getByText("Likely · 92% · calories as estimated")).toBeTruthy();
  });

  it("an AI item measured by count shows its quantity and unit", () => {
    const v = render({
      items: [
        item({
          name: "Orange juice",
          estimatedGrams: 0,
          quantity: 1.5,
          unit: "glass",
          byQuantity: true,
        }),
      ],
    });
    expect(v.getByTestId("ai-draft-confirm-item-0-grams").props.value).toBe(
      "1.5",
    );
    expect(v.getByText("glass")).toBeTruthy();
  });

  it("the Meal field lists Your meals and picks one (PER-174)", () => {
    const v = render();
    expect(
      v.getByTestId("ai-draft-confirm-meal-picker-value").props.children,
    ).toBe("Meal 4");
    expect(v.queryByTestId("ai-draft-confirm-meal-picker-options")).toBeNull();
    fireEvent.press(v.getByTestId("ai-draft-confirm-meal-picker"));
    expect(v.getByText("Post-workout")).toBeTruthy();
    expect(v.queryByText("Dinner")).toBeNull();
    expect(
      v.getByTestId("ai-draft-confirm-meal-picker-option-m4").props
        .accessibilityState.checked,
    ).toBe(true);
    fireEvent.press(v.getByTestId("ai-draft-confirm-meal-picker-option-m5"));
    expect(v.props.onMealChange).toHaveBeenCalledWith("m5");
    expect(v.queryByTestId("ai-draft-confirm-meal-picker-options")).toBeNull();
  });

  it("supports a custom testID prefix", () => {
    const v = render({ testID: "custom-confirm" });
    expect(v.getByTestId("custom-confirm")).toBeTruthy();
    expect(v.getByTestId("custom-confirm-item-0")).toBeTruthy();
  });
});

describe("AiDraftConfirmPresenter — Brad, 15 Dec", () => {
  it("logLabel: Log 4 foods · 790 kcal, one food singular", () => {
    expect(logLabel(4, 790)).toBe("Log 4 foods · 790 kcal");
    expect(logLabel(1, 1234)).toBe("Log 1 food · 1,234 kcal");
  });

  it("without onToggle there's no tick; with it each row leads with one", () => {
    expect(render().queryByTestId("ai-draft-confirm-item-0-tick")).toBeNull();
    const v = render({
      onToggle: jest.fn(),
      items: [item(), item({ name: "Rice", off: true, on: false })],
    });
    const ticked = v.getByTestId("ai-draft-confirm-item-0-tick");
    expect(ticked.props.accessibilityRole).toBe("checkbox");
    expect(ticked.props.accessibilityState).toMatchObject({ checked: true });
    expect(
      v.getByTestId("ai-draft-confirm-item-1-tick").props.accessibilityState,
    ).toMatchObject({ checked: false });
    fireEvent.press(v.getByTestId("ai-draft-confirm-item-1-tick"));
    expect(v.props.onToggle).toHaveBeenCalledWith(1);
  });

  it("an unticked row dims; the tick itself stays bright", () => {
    const v = render({
      onToggle: jest.fn(),
      items: [item(), item({ name: "Rice", off: true, on: false })],
    });
    const dim = (i: number) =>
      StyleSheet.flatten(
        v.getByTestId(`ai-draft-confirm-item-${i}-body`).props.style,
      ).opacity;
    expect(dim(0)).toBe(1);
    expect(dim(1)).toBe(0.45);
  });

  it("the ticks lock while logging", () => {
    const v = render({ onToggle: jest.fn(), confirming: true });
    expect(
      v.getByTestId("ai-draft-confirm-item-0-tick").props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it("with onOpenAmount the pill is a button showing amount, unit and ⌄", () => {
    const v = render({ onOpenAmount: jest.fn() });
    expect(
      v.getByTestId("ai-draft-confirm-item-0-grams-value").props.children,
    ).toBe("150 g");
    fireEvent.press(v.getByTestId("ai-draft-confirm-item-2-grams"));
    expect(v.props.onOpenAmount).toHaveBeenCalledWith(2);
  });

  it("with onFixFood the name is a button; names wrap to two lines", () => {
    const long = "Grilled steak (medium-rare, sliced against the grain)";
    const v = render({ onFixFood: jest.fn(), items: [item({ name: long })] });
    expect(
      v.getByTestId("ai-draft-confirm-item-0-name").props.numberOfLines,
    ).toBe(2);
    fireEvent.press(v.getByTestId("ai-draft-confirm-item-0-fix"));
    expect(v.props.onFixFood).toHaveBeenCalledWith(0);
    expect(render().queryByTestId("ai-draft-confirm-item-0-fix")).toBeNull();
    // A food added from search has no fix; a fixed found food keeps it.
    const added = item({ foodId: "f-oats" });
    const fixed = item({ foodId: "f-steak", aiOriginal: item() });
    const w = render({ onFixFood: jest.fn(), items: [added, fixed] });
    expect(w.queryByTestId("ai-draft-confirm-item-0-fix")).toBeNull();
    expect(w.getByTestId("ai-draft-confirm-item-1-fix")).toBeTruthy();
  });

  it("every food the AI found shows Swap, inside the button that changes it", () => {
    const v = render({
      onFixFood: jest.fn(),
      items: [
        item(),
        item({ foodId: "f-steak", aiOriginal: item() }),
        item({ foodId: "f-oats" }),
      ],
    });
    // A food added from search is the user's own pick: nothing to swap.
    expect(v.getAllByText("Swap")).toHaveLength(2);
    expect(v.queryByTestId("ai-draft-confirm-item-2-swap")).toBeNull();
    fireEvent.press(v.getAllByText("Swap")[1]!);
    expect(v.props.onFixFood).toHaveBeenCalledWith(1);
    // Free text has no correction search, so it offers no Swap.
    expect(render().queryByText("Swap")).toBeNull();
  });

  it("a screen reader hears the name, Swap, and where the food came from", () => {
    const v = render({
      onFixFood: jest.fn(),
      items: [
        item({ confidence: 0.61 }),
        item({ name: "Halloumi", foodId: "f-1", aiOriginal: item() }),
        item({ confidence: 0.92, fixedKcal: true }),
      ],
    });
    const said = (i: number) => {
      const { accessibilityLabel, accessibilityValue } = v.getByTestId(
        `ai-draft-confirm-item-${i}-fix`,
      ).props;
      return [accessibilityLabel, accessibilityValue.text];
    };
    expect(said(0)).toEqual([
      "Chicken breast, grilled. Swap food",
      "Check this · 61%",
    ]);
    expect(said(1)).toEqual([
      "Halloumi. Swap food",
      "Changed from “Chicken breast, grilled”",
    ]);
    expect(said(2)[1]).toBe("Likely · 92% · calories as estimated");
  });

  it("a changed food says when its calories won't follow the amount", () => {
    const v = render({
      onFixFood: jest.fn(),
      items: [item({ name: "Duck", aiOriginal: item(), fixedKcal: true })],
    });
    expect(
      v.getByText(
        "Changed from “Chicken breast, grilled” · calories as estimated",
      ),
    ).toBeTruthy();
  });

  it("an unticked food can still be swapped", () => {
    const v = render({
      onFixFood: jest.fn(),
      onToggle: jest.fn(),
      items: [item({ off: true, on: false })],
    });
    fireEvent.press(v.getByText("Swap"));
    expect(v.props.onFixFood).toHaveBeenCalledWith(0);
  });

  it("Swap locks while logging", () => {
    const v = render({ onFixFood: jest.fn(), confirming: true });
    fireEvent.press(v.getAllByText("Swap")[0]!);
    expect(v.props.onFixFood).not.toHaveBeenCalled();
  });

  it("a corrected food says what the AI called it", () => {
    const v = render({
      items: [
        item({ name: "Sirloin steak", foodId: "f-1", aiOriginal: item() }),
      ],
    });
    expect(
      v.getByTestId("ai-draft-confirm-item-0-confidence").props.children,
    ).toBe("Changed from “Chicken breast, grilled”");
  });

  it("isFoundItem: AI rows and corrected rows, not ones added from search", () => {
    expect(isFoundItem(item())).toBe(true);
    expect(isFoundItem(item({ foodId: "f", aiOriginal: item() }))).toBe(true);
    expect(isFoundItem(item({ foodId: "f" }))).toBe(false);
  });
});

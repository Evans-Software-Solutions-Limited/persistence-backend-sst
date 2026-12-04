import { StyleSheet } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import {
  expectOneVisibleGlow,
  inScreenLayout,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { MACRO_HEX } from "../fuel/FuelLogSummaryPresenter";
import { HERO_HEIGHT, macroShares } from "../fuel/FoodDetailParts";
import {
  MealDetailPresenter,
  mealEyebrow,
  type MealDetailPresenterProps,
} from "../MealDetailPresenter";

const INGREDIENTS = [
  {
    id: "mi1",
    name: "Bagel",
    kcal: 230,
    macros: "46g C · 1.2g F · 8.9g P",
    amount: "1 bagel",
  },
  {
    id: "mi2",
    name: "Large egg",
    kcal: 143,
    macros: "0.8g C · 9.6g F · 12.6g P",
    amount: "2 eggs",
  },
  { id: "mi3", name: "Mystery", kcal: null, macros: null, amount: "1 serving" },
];

function props(
  over: Partial<MealDetailPresenterProps> = {},
): MealDetailPresenterProps {
  return {
    found: true,
    isLoading: false,
    error: null,
    onRetry: jest.fn(),
    onBack: jest.fn(),
    name: "Bagel breakfast",
    photoUrl: null,
    foodCount: 4,
    kcal: 526,
    proteinG: 34,
    carbsG: 48,
    fatG: 21,
    ingredients: INGREDIENTS,
    onLog: jest.fn(),
    onAddToPlan: jest.fn(),
    ...over,
  };
}

function render(over: Partial<MealDetailPresenterProps> = {}) {
  const p = props(over);
  return { ...renderWithTheme(<MealDetailPresenter {...p} />), props: p };
}

const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

describe("MealDetailPresenter (N13)", () => {
  it('has no "Meal" header bar; the hero carries the eyebrow and 34px title', () => {
    const { getByTestId, queryByTestId, queryByText } = render();
    expect(queryByTestId("meal-detail-header")).toBeNull();
    expect(queryByText("SAVED")).toBeNull();
    expect(queryByText("Meal")).toBeNull();
    expect(getByTestId("meal-detail-eyebrow").props.children).toBe(
      "Saved meal · 4 foods",
    );
    const title = getByTestId("meal-detail-name");
    expect(title.props.children).toBe("Bagel breakfast");
    expect(flat(title.props.style).fontSize).toBe(34);
    expect(flat(getByTestId("meal-detail-hero").props.style).height).toBe(
      HERO_HEIGHT,
    );
  });

  it("draws the knife-and-fork icon (never an emoji) when there is no photo", () => {
    const { getByTestId, queryByTestId, queryByText } = render();
    expect(getByTestId("meal-detail-hero-icon")).toBeTruthy();
    expect(queryByTestId("meal-detail-hero-photo")).toBeNull();
    expect(queryByText("🍱")).toBeNull();
  });

  it("shows the meal's photo in the hero when it has one", () => {
    const { getByTestId, queryByTestId } = render({
      photoUrl: "https://example.com/bagel.jpg",
    });
    expect(getByTestId("meal-detail-hero-photo").props.source).toEqual({
      uri: "https://example.com/bagel.jpg",
    });
    expect(queryByTestId("meal-detail-hero-icon")).toBeNull();
  });

  it("shows the 48px kcal total and the Carbs / Fat / Protein strip in the macro colours", () => {
    const { getByTestId, getByText } = render();
    const kcal = getByTestId("meal-detail-kcal");
    expect(kcal.props.children).toBe("526");
    expect(flat(kcal.props.style).fontSize).toBe(48);
    const carbs = getByTestId("meal-detail-carbs");
    const fat = getByTestId("meal-detail-fat");
    const protein = getByTestId("meal-detail-protein");
    expect([carbs, fat, protein].map((n) => n.props.children)).toEqual([
      "48g",
      "21g",
      "34g",
    ]);
    expect(flat(carbs.props.style).color).toBe(MACRO_HEX.carbs);
    expect(flat(fat.props.style).color).toBe(MACRO_HEX.fat);
    expect(flat(protein.props.style).color).toBe(MACRO_HEX.protein);
    // Protein green, carbs cyan, fat ember (nn2).
    expect(MACRO_HEX).toEqual({
      protein: "#34D399",
      carbs: "#22D3EE",
      fat: "#FB923C",
    });
    expect(getByText("Carbs · 37%")).toBeTruthy();
    expect(getByText("Fat · 37%")).toBeTruthy();
    expect(getByText("Protein · 26%")).toBeTruthy();
  });

  it("lists every ingredient with its kcal, macros and amount", () => {
    const { getByTestId, getByText, queryByText } = render();
    expect(getByText("Ingredients")).toBeTruthy();
    const bagel = getByTestId("meal-detail-ingredient-mi1");
    expect(bagel).toBeTruthy();
    expect(getByText(" 230 kcal")).toBeTruthy();
    expect(getByText("46g C · 1.2g F · 8.9g P")).toBeTruthy();
    expect(getByText("1 bagel")).toBeTruthy();
    expect(getByText("2 eggs")).toBeTruthy();
    // An item with no nutrition shows its name and amount only.
    expect(getByTestId("meal-detail-ingredient-mi3")).toBeTruthy();
    expect(getByText("1 serving")).toBeTruthy();
    expect(queryByText(" null kcal")).toBeNull();
  });

  it("hides the ingredient list while the cached meal has no item detail", () => {
    const { queryByTestId, getByTestId } = render({
      ingredients: [],
      foodCount: null,
    });
    expect(queryByTestId("meal-detail-ingredients")).toBeNull();
    expect(getByTestId("meal-detail-eyebrow").props.children).toBe(
      "Saved meal",
    );
  });

  it("pins Add to plan and Log meal in a bottom bar outside the scroll", () => {
    const { getByTestId, UNSAFE_getByType, props: p } = render();
    const bar = getByTestId("meal-detail-action-bar");
    expect(flat(bar.props.style)).toMatchObject({
      position: "absolute",
      bottom: 0,
    });
    const { ScrollView } = jest.requireActual("react-native");
    const scroll = UNSAFE_getByType(ScrollView);
    expect(
      scroll.findAll(
        (n: { props: { testID?: string } }) =>
          n.props.testID === "meal-detail-log",
      ),
    ).toHaveLength(0);
    fireEvent.press(getByTestId("meal-detail-log"));
    fireEvent.press(getByTestId("meal-detail-add-to-plan"));
    fireEvent.press(getByTestId("meal-detail-back"));
    expect(p.onLog).toHaveBeenCalledTimes(1);
    expect(p.onAddToPlan).toHaveBeenCalledTimes(1);
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  it("paints no glow or opaque root of its own: the shared background shows one glow", () => {
    const view = renderWithTheme(
      inScreenLayout(<MealDetailPresenter {...props()} />),
    );
    expectOneVisibleGlow(view, "athlete");
  });

  it("shows a blocking loader while loading with nothing found yet", () => {
    const { getByTestId, queryByTestId } = render({
      found: false,
      isLoading: true,
    });
    expect(getByTestId("meal-detail-screen")).toBeTruthy();
    expect(queryByTestId("meal-detail-name")).toBeNull();
    fireEvent.press(getByTestId("meal-detail-back"));
  });

  it("shows an error state when the load fails with nothing found", () => {
    const { getByText, props: p } = render({
      found: false,
      error: { code: "network", message: "down" } as never,
    });
    fireEvent.press(getByText("Retry"));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows a not-found state when nothing is found and there's no error/loading", () => {
    const { getByTestId } = render({ found: false });
    expect(getByTestId("meal-detail-not-found")).toBeTruthy();
  });
});

describe("mealEyebrow", () => {
  it("counts the foods, singular for one", () => {
    expect(mealEyebrow(1)).toBe("Saved meal · 1 food");
    expect(mealEyebrow(4)).toBe("Saved meal · 4 foods");
    expect(mealEyebrow(0)).toBe("Saved meal");
    expect(mealEyebrow(null)).toBe("Saved meal");
  });
});

describe("macroShares", () => {
  it("is each macro's share of the energy from macros", () => {
    expect(macroShares(48, 21, 34)).toEqual({
      carbs: 37,
      fat: 37,
      protein: 26,
    });
    expect(macroShares(null, 10, null)).toEqual({
      carbs: 0,
      fat: 100,
      protein: 0,
    });
  });

  it("is null when there is no energy to share", () => {
    expect(macroShares(0, 0, 0)).toBeNull();
    expect(macroShares(null, null, null)).toBeNull();
  });
});

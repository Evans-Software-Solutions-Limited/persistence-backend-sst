import { StyleSheet } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import {
  expectOneVisibleGlow,
  inScreenLayout,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { darkColours } from "@/ui/theme/colours";
import {
  RecipeDetailPresenter,
  type RecipeDetailPresenterProps,
} from "../RecipeDetailPresenter";

function props(
  over: Partial<RecipeDetailPresenterProps> = {},
): RecipeDetailPresenterProps {
  return {
    found: true,
    isLoading: false,
    error: null,
    onRetry: jest.fn(),
    onBack: jest.fn(),
    name: "Chicken & rice bowl",
    photoUrl: null,
    secondaryLine: "2 servings · My recipe",
    kcal: 640,
    proteinG: 55,
    carbsG: 70,
    fatG: 14,
    ingredients: [
      {
        id: "i1",
        name: "Chicken breast",
        kcal: 495,
        macros: "0g C · 10.8g F · 93g P",
        amount: "300 g",
      },
      {
        id: "i2",
        name: "Jasmine rice",
        kcal: null,
        macros: null,
        amount: "200 g",
      },
    ],
    instructions: "1. Marinate. 2. Cook rice. 3. Sear chicken.",
    onLog: jest.fn(),
    onAddToPlan: jest.fn(),
    ...over,
  };
}

function render(over: Partial<RecipeDetailPresenterProps> = {}) {
  const p = props(over);
  return { ...renderWithTheme(<RecipeDetailPresenter {...p} />), props: p };
}

const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

describe("RecipeDetailPresenter (N13 pattern)", () => {
  it("has the hero with the eyebrow and title, and the knife-and-fork icon instead of an emoji", () => {
    const { getByTestId, queryByTestId, queryByText } = render();
    expect(queryByTestId("recipe-detail-header")).toBeNull();
    expect(getByTestId("recipe-detail-eyebrow").props.children).toBe(
      "Recipe · 2 servings · My recipe",
    );
    expect(getByTestId("recipe-detail-name").props.children).toBe(
      "Chicken & rice bowl",
    );
    expect(getByTestId("recipe-detail-hero-icon")).toBeTruthy();
    expect(queryByText("🥘")).toBeNull();
  });

  it("shows the recipe's photo in the hero when it has one", () => {
    const { getByTestId, queryByTestId } = render({
      photoUrl: "https://example.com/bowl.jpg",
    });
    expect(getByTestId("recipe-detail-hero-photo")).toBeTruthy();
    expect(queryByTestId("recipe-detail-hero-icon")).toBeNull();
  });

  it("falls back to a plain Recipe eyebrow when there is no secondary line", () => {
    const { getByTestId } = render({ secondaryLine: "" });
    expect(getByTestId("recipe-detail-eyebrow").props.children).toBe("Recipe");
  });

  it("shows the per-serving kcal and the macro strip in the macro colours", () => {
    const { getByTestId, getByText } = render();
    expect(getByTestId("recipe-detail-kcal").props.children).toBe("640");
    expect(getByText("kcal per serving")).toBeTruthy();
    expect(flat(getByTestId("recipe-detail-carbs").props.style).color).toBe(
      darkColours.$primary,
    );
    expect(flat(getByTestId("recipe-detail-fat").props.style).color).toBe(
      darkColours.$ember,
    );
    expect(flat(getByTestId("recipe-detail-protein").props.style).color).toBe(
      darkColours.$success,
    );
    expect(getByTestId("recipe-detail-protein").props.children).toBe("55g");
  });

  it("shows dashes and plain labels when the totals aren't materialised yet", () => {
    const { getByTestId, getByText } = render({
      kcal: null,
      proteinG: null,
      carbsG: null,
      fatG: null,
    });
    expect(getByTestId("recipe-detail-kcal").props.children).toBe("—");
    expect(getByTestId("recipe-detail-carbs").props.children).toBe("—");
    expect(getByText("Carbs")).toBeTruthy();
    expect(getByText("Protein")).toBeTruthy();
  });

  it("lists the ingredients with kcal and macros where known, and the instructions", () => {
    const { getByText, getByTestId } = render();
    expect(getByTestId("recipe-detail-ingredient-i1")).toBeTruthy();
    expect(getByText(" 495 kcal")).toBeTruthy();
    expect(getByText("0g C · 10.8g F · 93g P")).toBeTruthy();
    expect(getByText("300 g")).toBeTruthy();
    expect(getByTestId("recipe-detail-ingredient-i2")).toBeTruthy();
    expect(getByText("200 g")).toBeTruthy();
    expect(getByTestId("recipe-detail-instructions")).toBeTruthy();
  });

  it("shows a fallback message when there are no ingredients", () => {
    const { getByText } = render({ ingredients: [] });
    expect(getByText("No ingredients listed.")).toBeTruthy();
  });

  it("omits the instructions section when there are none", () => {
    const { queryByTestId, queryByText } = render({ instructions: null });
    expect(queryByTestId("recipe-detail-instructions")).toBeNull();
    expect(queryByText("Instructions")).toBeNull();
  });

  it("pins Back, Log meal and Add to plan; each fires its handler", () => {
    const { getByTestId, props: p } = render();
    expect(
      flat(getByTestId("recipe-detail-action-bar").props.style),
    ).toMatchObject({ position: "absolute", bottom: 0 });
    fireEvent.press(getByTestId("recipe-detail-back"));
    fireEvent.press(getByTestId("recipe-detail-log"));
    fireEvent.press(getByTestId("recipe-detail-add-to-plan"));
    expect(p.onBack).toHaveBeenCalledTimes(1);
    expect(p.onLog).toHaveBeenCalledTimes(1);
    expect(p.onAddToPlan).toHaveBeenCalledTimes(1);
  });

  it("paints no glow or opaque root of its own", () => {
    const view = renderWithTheme(
      inScreenLayout(<RecipeDetailPresenter {...props()} />),
    );
    expectOneVisibleGlow(view, "athlete");
  });

  it("shows a blocking loader while loading with nothing found yet", () => {
    const { getByTestId, queryByTestId } = render({
      found: false,
      isLoading: true,
    });
    expect(getByTestId("recipe-detail-screen")).toBeTruthy();
    expect(queryByTestId("recipe-detail-name")).toBeNull();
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
    expect(getByTestId("recipe-detail-not-found")).toBeTruthy();
  });
});

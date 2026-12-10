import { KEYBOARD_AWARE_BOTTOM_OFFSET } from "@/ui/components/foundation/KeyboardAwareScroll";
import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  RecipeImportPresenter,
  type RecipeImportPresenterProps,
} from "../RecipeImportPresenter";

function render(over: Partial<RecipeImportPresenterProps> = {}) {
  const props: RecipeImportPresenterProps = {
    stage: "input",
    url: "",
    onUrlChange: jest.fn(),
    onPasteUrl: jest.fn(),
    pasteError: null,
    isPasting: false,
    onImport: jest.fn(),
    onCreateManually: jest.fn(),
    onRetry: jest.fn(),
    onBack: jest.fn(),
    onPasteRecipe: jest.fn(),
    pastedTitle: "",
    pastedIngredients: "",
    pastedInstructions: "",
    onPastedTitleChange: jest.fn(),
    onPastedIngredientsChange: jest.fn(),
    onPastedInstructionsChange: jest.fn(),
    onReviewPasted: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<RecipeImportPresenter {...props} />), props };
}

// PER-68: stacked multiline paste fields must stay above the keyboard.
it("keeps the pasted-recipe fields in a scroller that avoids the keyboard", () => {
  const { getByTestId } = render({ stage: "paste" });
  const scroll = getByTestId("recipe-import-scroll");
  // The keyboard-aware scroll (react-native-keyboard-controller): scrolls
  // the focused field above the keyboard on iOS and Android alike.
  expect(scroll.props.bottomOffset).toBe(KEYBOARD_AWARE_BOTTOM_OFFSET);
  expect(within(scroll).getByTestId("recipe-paste-instructions")).toBeTruthy();
});

describe("RecipeImportPresenter — input stage", () => {
  it("disables submit with no URL", () => {
    const { getByTestId, props } = render({ url: "" });
    fireEvent.press(getByTestId("recipe-import-submit"));
    expect(props.onImport).not.toHaveBeenCalled();
  });

  it("pastes only when requested and shows clipboard feedback", () => {
    const { getByTestId, getByText, props } = render({
      pasteError: "Your clipboard is empty. Copy a recipe URL first.",
    });
    fireEvent.press(getByTestId("recipe-import-paste-url"));
    expect(props.onPasteUrl).toHaveBeenCalledTimes(1);
    expect(
      getByText("Your clipboard is empty. Copy a recipe URL first."),
    ).toBeTruthy();
  });

  it("disables paste while reading the clipboard", () => {
    const { getByTestId, props } = render({ isPasting: true });
    fireEvent.press(getByTestId("recipe-import-paste-url"));
    expect(props.onPasteUrl).not.toHaveBeenCalled();
  });

  it("fires onUrlChange while typing", () => {
    const { getByTestId, props } = render();
    fireEvent.changeText(
      getByTestId("recipe-import-url-input"),
      "https://x.test/recipe",
    );
    expect(props.onUrlChange).toHaveBeenCalledWith("https://x.test/recipe");
  });

  it("fires onImport when a URL is present", () => {
    const { getByTestId, props } = render({ url: "https://x.test/recipe" });
    fireEvent.press(getByTestId("recipe-import-submit"));
    expect(props.onImport).toHaveBeenCalledTimes(1);
  });

  it("Back fires onBack", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("recipe-import-back"));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});

describe("RecipeImportPresenter — importing stage", () => {
  it("shows a loading state", () => {
    const { getByTestId } = render({ stage: "importing" });
    expect(getByTestId("recipe-import-loading")).toBeTruthy();
  });
});

describe("RecipeImportPresenter — no-microdata stage", () => {
  it("offers Create manually", () => {
    const { getByTestId, props } = render({ stage: "no-microdata" });
    expect(getByTestId("recipe-import-no-microdata")).toBeTruthy();
    fireEvent.press(getByTestId("recipe-import-create-manually"));
    expect(props.onCreateManually).toHaveBeenCalledTimes(1);
  });
});

describe("RecipeImportPresenter — error stage", () => {
  it("offers Retry", () => {
    const { getByTestId, props } = render({ stage: "error" });
    expect(getByTestId("recipe-import-error")).toBeTruthy();
    fireEvent.press(getByTestId("recipe-import-retry"));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("RecipeImportPresenter — paste recovery", () => {
  it.each(["input", "error", "no-microdata"] as const)(
    "offers paste from %s",
    (stage) => {
      const { getByTestId, queryByText, props } = render({ stage });
      fireEvent.press(getByTestId("recipe-import-paste"));
      expect(props.onPasteRecipe).toHaveBeenCalledTimes(1);
      expect(queryByText("VERIFIED")).toBeNull();
    },
  );
  it("edits all fields and reviews a complete draft", () => {
    const { getByTestId, getByText, props } = render({
      stage: "paste",
      pastedTitle: "Soup",
      pastedIngredients: "Water",
    });
    fireEvent.changeText(getByTestId("recipe-paste-title"), "Toast");
    fireEvent.changeText(getByTestId("recipe-paste-ingredients"), "Bread");
    fireEvent.changeText(getByTestId("recipe-paste-instructions"), "Toast it");
    expect(props.onPastedTitleChange).toHaveBeenCalledWith("Toast");
    expect(props.onPastedIngredientsChange).toHaveBeenCalledWith("Bread");
    expect(props.onPastedInstructionsChange).toHaveBeenCalledWith("Toast it");
    fireEvent.press(getByTestId("recipe-paste-review"));
    expect(props.onReviewPasted).toHaveBeenCalledTimes(1);
    fireEvent.press(getByText("Back to URL"));
    expect(props.onRetry).toHaveBeenCalled();
  });
  it.each([
    { pastedTitle: "", pastedIngredients: "Rice" },
    { pastedTitle: "Rice", pastedIngredients: "  " },
  ])("requires name and ingredients", (fields) => {
    const { getByTestId, props } = render({ stage: "paste", ...fields });
    fireEvent.press(getByTestId("recipe-paste-review"));
    expect(props.onReviewPasted).not.toHaveBeenCalled();
  });
});

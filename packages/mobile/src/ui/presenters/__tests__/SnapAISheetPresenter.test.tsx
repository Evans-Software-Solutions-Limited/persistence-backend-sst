import { setCurrentLanguage } from "@persistence/i18n";
import { Dimensions, StyleSheet, Text, type TextStyle } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import type { Food } from "@/domain/models/nutrition";
import {
  labelPlacement,
  tagPosition,
  SnapAISheetPresenter,
  amountEditorClearsKeyboard,
  type SnapAISheetProps,
  type SnapDraftItem,
} from "../SnapAISheetPresenter";

const item = (over: Partial<SnapDraftItem> = {}): SnapDraftItem => ({
  name: "Grilled chicken breast",
  quantity: 1,
  unit: "piece",
  estimatedGrams: 180,
  kcal: 300,
  proteinG: 56,
  carbsG: 0,
  fatG: 7,
  confidence: 0.94,
  on: true,
  ...over,
});

function render(over: Partial<SnapAISheetProps> = {}) {
  const props: SnapAISheetProps = {
    visible: true,
    onClose: jest.fn(),
    stage: "permission",
    offline: false,
    onRequestPermission: jest.fn(),
    onPickFromLibrary: jest.fn(),
    items: [item()],
    onEditGrams: jest.fn(),
    totalKcal: 300,
    meals: [
      { key: "m1", label: "Breakfast" },
      { key: "m4", label: "Meal 4" },
    ],
    mealKey: "m4",
    onMealChange: jest.fn(),
    photo: null,
    onConfirm: jest.fn(),
    errorMessage: null,
    onRetry: jest.fn(),
    onChooseAnother: jest.fn(),
    onAddMissing: jest.fn(),
    query: "",
    onQueryChange: jest.fn(),
    results: [],
    isSearching: false,
    onPickFood: jest.fn(),
    onCloseSearch: jest.fn(),
    onToggle: jest.fn(),
    onOpenAmount: jest.fn(),
    onFixFood: jest.fn(),
    amountEditor: null,
    fixName: "",
    fixReplaced: false,
    onKeepAi: jest.fn(),
    onRename: jest.fn(),
    onDescribe: jest.fn(),
    describing: false,
    describeError: null,
    ...over,
  };
  return { ...renderWithTheme(<SnapAISheetPresenter {...props} />), props };
}

describe("SnapAISheetPresenter — permission stage (camera refused)", () => {
  it("shows the offline notice instead of the camera buttons when offline", () => {
    const { getByTestId, queryByTestId } = render({ offline: true });
    expect(getByTestId("snap-offline")).toBeTruthy();
    expect(queryByTestId("snap-permission")).toBeNull();
    expect(queryByTestId("snap-grant")).toBeNull();
  });

  it("prompts for camera access", () => {
    const { getByTestId, props } = render();
    expect(getByTestId("snap-permission")).toBeTruthy();
    fireEvent.press(getByTestId("snap-grant"));
    expect(props.onRequestPermission).toHaveBeenCalled();
  });

  it("offers a library pick without camera access", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("snap-pick-library-no-permission"));
    expect(props.onPickFromLibrary).toHaveBeenCalled();
  });
});

describe("SnapAISheetPresenter — no capture stage (PER-165)", () => {
  it.each(["permission", "recognizing", "confirm", "error"] as const)(
    "never renders the camera frame, shutter, library button or hint (%s)",
    (stage) => {
      const { queryByTestId, queryByText } = render({ stage });
      expect(queryByTestId("snap-camera")).toBeNull();
      expect(queryByTestId("snap-shutter")).toBeNull();
      expect(queryByTestId("snap-pick-library")).toBeNull();
      expect(queryByTestId("snap-hint")).toBeNull();
      expect(
        queryByText("Frame your plate. AI works best with good lighting."),
      ).toBeNull();
    },
  );
});

describe("SnapAISheetPresenter — recognizing stage", () => {
  it("shows the pulsing recognizing overlay", () => {
    const { getByTestId } = render({ stage: "recognizing" });
    expect(getByTestId("snap-recognizing")).toBeTruthy();
  });
});

describe("SnapAISheetPresenter — confirm / added stages", () => {
  it("renders the shared confirm UI with the draft items", () => {
    const { getByTestId } = render({ stage: "confirm" });
    expect(getByTestId("snap-confirm")).toBeTruthy();
    expect(getByTestId("snap-confirm-item-0")).toBeTruthy();
  });

  it("heads the review with the gold Premium+ eyebrow and the count found", () => {
    const { getByTestId, getByText } = render({
      stage: "confirm",
      items: [item(), item({ name: "Rice" }), item({ name: "Broccoli" })],
    });
    const eyebrow = getByTestId("snap-premium-eyebrow");
    expect(eyebrow.props.children).toBe("Snap · AI · Premium+");
    const style = StyleSheet.flatten(eyebrow.props.style) as TextStyle;
    expect(style.textTransform).toBe("uppercase");
    expect(style.color).toBe("#F5C518");
    expect(getByText("We found 3 foods")).toBeTruthy();
    expect(getByText("AI estimate")).toBeTruthy();
  });

  it("counts only the AI's foods, not ones added from search (lead 3)", () => {
    const { getByText } = render({
      stage: "confirm",
      items: [
        item(),
        item({ name: "Rice" }),
        item({ name: "Olive oil", foodId: "food-1", confidence: 1 }),
      ],
    });
    expect(getByText("We found 2 foods")).toBeTruthy();
  });

  it("says food, not foods, for one", () => {
    const { getByText } = render({ stage: "confirm" });
    expect(getByText("We found 1 food")).toBeTruthy();
  });

  it("Add missing calls onAddMissing", () => {
    const { getByTestId, props } = render({ stage: "confirm" });
    fireEvent.press(getByTestId("snap-confirm-add-missing"));
    expect(props.onAddMissing).toHaveBeenCalled();
  });

  it("the amount pill is a button that opens the amount editor (Brad, 15 Dec)", () => {
    const { getByTestId, props } = render({ stage: "confirm" });
    const pill = getByTestId("snap-confirm-item-0-grams");
    expect(pill.props.accessibilityRole).toBe("button");
    fireEvent.press(pill);
    expect(props.onOpenAmount).toHaveBeenCalledWith(0);
    expect(props.onEditGrams).not.toHaveBeenCalled();
  });

  it("confirming calls onConfirm", () => {
    const { getByTestId, props } = render({ stage: "confirm" });
    fireEvent.press(getByTestId("snap-confirm-add"));
    expect(props.onConfirm).toHaveBeenCalled();
  });

  it("added stage disables the Add button", () => {
    const { getByTestId } = render({ stage: "added" });
    expect(
      getByTestId("snap-confirm-add").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("a low-confidence item reads Check this", () => {
    const { getByText } = render({
      stage: "confirm",
      items: [item({ confidence: 0.62, name: "Olive oil" })],
    });
    expect(getByText("Check this · 62%")).toBeTruthy();
  });
});

const FOOD: Food = {
  id: "food-1",
  name: "Olive oil",
  brand: "Filippo",
  servingSize: 100,
  servingUnit: "ml",
  servingQuantity: 15,
  kcal: 800,
  proteinG: 0,
  carbsG: 0,
  fatG: 91,
} as unknown as Food;

describe("SnapAISheetPresenter — Add missing search stage", () => {
  it("asks for 2 characters first", () => {
    const { getByTestId, getByText } = render({ stage: "search" });
    expect(getByText("Add a missing food")).toBeTruthy();
    expect(getByTestId("snap-search-hint").props.children).toBe(
      "Type at least 2 characters to search.",
    );
  });

  it("shows Searching… then No foods found", () => {
    const searching = render({
      stage: "search",
      query: "oil",
      isSearching: true,
    });
    expect(searching.getByText("Searching…")).toBeTruthy();
    searching.unmount();
    const empty = render({ stage: "search", query: "zzz" });
    expect(
      empty.getByText("No foods found. Try a different search."),
    ).toBeTruthy();
  });

  it("lists results at their own serving; a tap picks the food", () => {
    const { getByTestId, getByText, props } = render({
      stage: "search",
      query: "oil",
      results: [FOOD],
    });
    expect(getByText("Filippo · 1 serving (15 ml) · 120 kcal")).toBeTruthy();
    fireEvent.press(getByTestId("snap-search-result-food-1"));
    expect(props.onPickFood).toHaveBeenCalledWith(FOOD);
  });

  it("a result without a brand shows just the serving", () => {
    const { getByText } = render({
      stage: "search",
      query: "oil",
      results: [{ ...FOOD, brand: null } as unknown as Food],
    });
    expect(getByText("1 serving (15 ml) · 120 kcal")).toBeTruthy();
  });

  it("typing searches; back returns to the foods found", () => {
    const { getByTestId, props } = render({ stage: "search" });
    fireEvent.changeText(getByTestId("snap-search-input"), "eg");
    expect(props.onQueryChange).toHaveBeenCalledWith("eg");
    fireEvent.press(getByTestId("snap-search-back"));
    expect(props.onCloseSearch).toHaveBeenCalled();
  });
});

describe("SnapAISheetPresenter — error stage", () => {
  it("shows the default copy and retry/choose-another actions", () => {
    const { getByTestId, props } = render({
      stage: "error",
      errorMessage: null,
    });
    expect(getByTestId("snap-error")).toBeTruthy();
    fireEvent.press(getByTestId("snap-error-retry"));
    expect(props.onRetry).toHaveBeenCalled();
    fireEvent.press(getByTestId("snap-error-choose-another"));
    expect(props.onChooseAnother).toHaveBeenCalled();
  });

  it("shows a custom error message when provided", () => {
    const { getByTestId } = render({
      stage: "error",
      errorMessage: "The AI service is unavailable.",
    });
    expect(
      getByTestId("snap-error").findAllByType(Text)[0].props.children,
    ).toBe("The AI service is unavailable.");
  });
});

// PER-174 (canvas N2b): the photo with labelled boxes, and Your meals.
describe("SnapAISheetPresenter — photo and meal (PER-174)", () => {
  const PHOTO = { uri: "data:image/jpeg;base64,AAA", width: 800, height: 600 };
  const boxed = [
    item({
      name: "Chicken breast",
      box: { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
    }),
    item({ name: "White rice" }),
    item({
      name: "Searched oil",
      foodId: "food-oil",
      box: { x: 0.5, y: 0.5, width: 0.2, height: 0.2 },
    }),
  ];

  function layout(v: ReturnType<typeof render>, width: number) {
    fireEvent(v.getByTestId("snap-photo"), "layout", {
      nativeEvent: { layout: { width, height: 300, x: 0, y: 0 } },
    });
  }

  it("draws the photo at its own shape with a labelled box per placed AI food", () => {
    const v = render({ stage: "confirm", items: boxed, photo: PHOTO });
    expect(v.queryByTestId("snap-photo-frame")).toBeNull();
    layout(v, 360);
    const frame = StyleSheet.flatten(
      v.getByTestId("snap-photo-frame").props.style,
    );
    // 4:3 fits 360 wide under the 280 cap → 360 × 270.
    expect(frame).toMatchObject({ width: 360, height: 270 });
    expect(v.getByTestId("snap-photo-box-0-label").props.children).toBe(
      "Chicken breast",
    );
    expect(
      StyleSheet.flatten(v.getByTestId("snap-photo-box-0").props.style),
    ).toMatchObject({ left: "10%", top: "20%", width: "30%", height: "25%" });
    // No box from the AI, or a food added from search: no box drawn.
    expect(v.queryByTestId("snap-photo-box-1")).toBeNull();
    expect(v.queryByTestId("snap-photo-box-2")).toBeNull();
  });

  it("narrows a portrait photo to the height cap; no size reads as 4:3", () => {
    const tall = render({
      stage: "confirm",
      photo: { uri: PHOTO.uri, width: 600, height: 800 },
    });
    layout(tall, 360);
    expect(
      StyleSheet.flatten(tall.getByTestId("snap-photo-frame").props.style),
    ).toMatchObject({ width: 210, height: 280 });

    const unknown = render({ stage: "confirm", photo: { uri: PHOTO.uri } });
    layout(unknown, 300);
    expect(
      StyleSheet.flatten(unknown.getByTestId("snap-photo-frame").props.style),
    ).toMatchObject({ width: 300, height: 225 });
  });

  it("reads the plate over the photo, with no boxes yet", () => {
    const v = render({ stage: "recognizing", items: boxed, photo: PHOTO });
    layout(v, 360);
    expect(v.getByTestId("snap-recognizing")).toBeTruthy();
    expect(v.queryByTestId("snap-photo-box-0")).toBeNull();
    expect(v.getByTestId("snap-title").props.children).toBe(
      "Finding the foods…",
    );
  });

  it("the ✕ on the photo closes the sheet", () => {
    const v = render({ stage: "confirm", photo: PHOTO });
    fireEvent.press(v.getByTestId("snap-photo-close"));
    expect(v.props.onClose).toHaveBeenCalled();
  });

  it("tags sit above a box, and move below or inside when there's no room", () => {
    const v = render({
      stage: "confirm",
      photo: PHOTO,
      items: [
        item({ name: "Mid", box: { x: 0.5, y: 0.5, width: 0.2, height: 0.2 } }),
        item({ name: "Top", box: { x: 0.5, y: 0, width: 0.2, height: 0.3 } }),
        item({ name: "Full", box: { x: 0.4, y: 0, width: 0.6, height: 1 } }),
      ],
    });
    layout(v, 360); // 360 × 270
    const tag = (i: number) =>
      StyleSheet.flatten(v.getByTestId(`snap-photo-box-${i}-tag`).props.style);
    expect(tag(0)).toMatchObject({ bottom: "100%", marginBottom: 4 });
    // At the top edge: below the box.
    expect(tag(1)).toMatchObject({ top: "100%", marginTop: 4 });
    expect(tag(1).bottom).toBeUndefined();
    // Fills the photo top to bottom: inside its top edge.
    expect(tag(2)).toMatchObject({ top: 4, left: 4 });
    expect(v.getByTestId("snap-photo-box-2-label").props.children).toBe("Full");
  });

  it("labelPlacement keeps the tag on the photo and clear of the ✕", () => {
    const box = (x: number, y: number, width: number, height: number) => ({
      x,
      y,
      width,
      height,
    });
    // 360 × 270 photo; a tag needs 24px.
    expect(labelPlacement(box(0.5, 0.5, 0.2, 0.2), 360, 270)).toBe("above");
    expect(labelPlacement(box(0.5, 24 / 270, 0.2, 0.2), 360, 270)).toBe(
      "above",
    );
    expect(labelPlacement(box(0.5, 0.05, 0.2, 0.2), 360, 270)).toBe("below");
    expect(labelPlacement(box(0.5, 0, 0.5, 1), 360, 270)).toBe("inside");
    // Room above, but the tag would sit under the ✕ in the top-left corner.
    expect(labelPlacement(box(0.05, 0.15, 0.3, 0.3), 360, 270)).toBe("below");
    // Under the ✕ above, and no room below: inside.
    expect(labelPlacement(box(0.05, 0.15, 0.3, 0.85), 360, 270)).toBe("inside");
    // Room below only under the ✕ (a short box tucked in the corner): inside.
    expect(labelPlacement(box(0, 0, 0.2, 0.05), 360, 270)).toBe("inside");
    // Clear of the ✕ horizontally: above is fine even near the top.
    expect(labelPlacement(box(0.5, 0.15, 0.3, 0.3), 360, 270)).toBe("above");
  });

  it("an inside tag in a whole-plate box is pushed past the ✕ (#655)", () => {
    const plate = { x: 0.05, y: 0.05, width: 0.9, height: 0.9 };
    // 350 × 262: no room above or below, so the tag goes inside, and the
    // box starts at (17.5, 13.1), under the ✕: the tag starts at x 52.
    expect(labelPlacement(plate, 350, 262)).toBe("inside");
    expect(tagPosition(plate, 350, 262)).toEqual({ top: 4, left: 52 - 17.5 });
    // Rendered: the Snap's single whole-plate box.
    const v = render({
      stage: "confirm",
      photo: PHOTO,
      items: [item({ name: "Plate", box: plate })],
    });
    layout(v, 360); // 360 × 270, box at (18, 13.5)
    expect(
      StyleSheet.flatten(v.getByTestId("snap-photo-box-0-tag").props.style),
    ).toMatchObject({ top: 4, left: 52 - 18 });
    // A box clear of the ✕ keeps its tag at the inside corner.
    const right = { x: 0.5, y: 0, width: 0.5, height: 1 };
    expect(tagPosition(right, 360, 270)).toEqual({ top: 4, left: 4 });
    // Starting low enough that the inside tag is below the ✕: unchanged.
    const low = { x: 0, y: 0.2, width: 0.3, height: 0.8 };
    expect(tagPosition(low, 360, 270)).toEqual({ top: 4, left: 4 });
    // Above and below placements are passed through.
    expect(
      tagPosition({ x: 0.5, y: 0.5, width: 0.2, height: 0.2 }, 360, 270),
    ).toMatchObject({ bottom: "100%" });
  });

  it("measures the ✕ against the panel when a narrow photo is centred", () => {
    const box = { x: 0.05, y: 0.15, width: 0.3, height: 0.3 };
    // At the panel's left edge the tag would sit under the ✕, so it goes below.
    expect(labelPlacement(box, 200, 270)).toBe("below");
    // The same box on a portrait photo centred 80px in is clear of the ✕.
    expect(labelPlacement(box, 200, 270, 80)).toBe("above");
  });

  it("shows no photo while searching, on errors, or before there is one", () => {
    expect(
      render({ stage: "search", photo: PHOTO }).queryByTestId("snap-photo"),
    ).toBeNull();
    expect(
      render({ stage: "error", photo: PHOTO }).queryByTestId("snap-photo"),
    ).toBeNull();
    const none = render({ stage: "recognizing" });
    expect(none.queryByTestId("snap-photo")).toBeNull();
    expect(none.getByTestId("snap-recognizing")).toBeTruthy();
  });

  it.each(["permission", "error"] as const)(
    "never says “AI photo recognition” (%s)",
    (stage) => {
      const v = render({ stage });
      expect(v.queryByText("AI photo recognition")).toBeNull();
      expect(v.getByTestId("snap-title").props.children).toBe("Snap your meal");
    },
  );

  it("the review's Meal field picks one of Your meals", () => {
    const v = render({ stage: "confirm" });
    expect(v.getByTestId("snap-confirm-meal-picker-value").props.children).toBe(
      "Meal 4",
    );
    fireEvent.press(v.getByTestId("snap-confirm-meal-picker"));
    fireEvent.press(v.getByTestId("snap-confirm-meal-picker-option-m1"));
    expect(v.props.onMealChange).toHaveBeenCalledWith("m1");
  });
});

describe("SnapAISheetPresenter — Brad, 15 Dec", () => {
  it("ticks each row; the title still counts unticked foods the AI found", () => {
    const v = render({
      stage: "confirm",
      items: [
        item(),
        item({ name: "Rice", off: true, on: false }),
        item({ name: "Peas" }),
      ],
    });
    expect(v.getByText("We found 3 foods")).toBeTruthy();
    fireEvent.press(v.getByTestId("snap-confirm-item-1-tick"));
    expect(v.props.onToggle).toHaveBeenCalledWith(1);
  });

  it("counts a corrected food as found, but not one added from search", () => {
    const v = render({
      stage: "confirm",
      items: [
        item({ name: "Sirloin", foodId: "f-1", aiOriginal: item() }),
        item({ name: "Oil", foodId: "f-2" }),
      ],
    });
    expect(v.getByText("We found 1 food")).toBeTruthy();
  });

  it("tapping a food's name opens the fix", () => {
    const v = render({ stage: "confirm" });
    fireEvent.press(v.getByTestId("snap-confirm-item-0-fix"));
    expect(v.props.onFixFood).toHaveBeenCalledWith(0);
  });

  it("dims an unticked food's box on the photo, and boxes a corrected one", () => {
    const v = render({
      stage: "confirm",
      photo: { uri: "data:x", width: 400, height: 300 },
      items: [
        item({ box: { x: 0.1, y: 0.4, width: 0.2, height: 0.2 } }),
        item({
          name: "Rice",
          off: true,
          on: false,
          box: { x: 0.5, y: 0.4, width: 0.2, height: 0.2 },
        }),
        item({
          name: "Sirloin",
          foodId: "f-1",
          aiOriginal: item(),
          box: { x: 0.3, y: 0.6, width: 0.2, height: 0.2 },
        }),
      ],
    });
    fireEvent(v.getByTestId("snap-photo"), "layout", {
      nativeEvent: { layout: { width: 360, height: 300, x: 0, y: 0 } },
    });
    const opacity = (i: number) =>
      StyleSheet.flatten(v.getByTestId(`snap-photo-box-${i}`).props.style)
        .opacity;
    expect(opacity(0)).toBe(1);
    expect(opacity(1)).toBe(0.3);
    expect(v.getByTestId("snap-photo-box-2-label").props.children).toBe(
      "Sirloin",
    );
  });

  it("the amount stage shows the editor", () => {
    // An iPhone 16 Pro at default text size: the editor clears the keyboard.
    const before = Dimensions.get("window");
    act(() =>
      Dimensions.set({ window: { ...before, height: 874, fontScale: 1 } }),
    );
    const onDone = jest.fn();
    const v = render({
      stage: "amount",
      amountEditor: {
        name: "Rice",
        text: "150",
        onChangeText: jest.fn(),
        units: [{ key: "base", label: "g" }],
        unitKey: "base",
        onSelectUnit: jest.fn(),
        choices: [{ label: "1×", value: 1, on: true }],
        onPickChoice: jest.fn(),
        macros: { kcal: 200, proteinG: 4, carbsG: 44, fatG: 0 },
        canDone: true,
        onDone,
        onCancel: jest.fn(),
      },
    });
    expect(v.getByTestId("snap-title").props.children).toBe(
      "Change the amount",
    );
    expect(v.getByTestId("snap-amount-input").props.value).toBe("150");
    fireEvent.press(v.getByTestId("snap-amount-done"));
    expect(onDone).toHaveBeenCalled();
    // The sheet doesn't jump up for the keyboard; search still lifts.
    expect(v.getByTestId("gorhom-bottom-sheet").props.keyboardBehavior).toBe(
      "extend",
    );
    expect(
      render({ stage: "search" }).getByTestId("gorhom-bottom-sheet").props
        .keyboardBehavior,
    ).toBe("interactive");
    // An iPhone 15 (852pt) lifts for the editor too.
    act(() =>
      Dimensions.set({ window: { ...before, height: 852, fontScale: 1 } }),
    );
    expect(
      render({
        stage: "amount",
        amountEditor: v.props.amountEditor,
      }).getByTestId("gorhom-bottom-sheet").props.keyboardBehavior,
    ).toBe("interactive");
    act(() => Dimensions.set({ window: before }));
  });

  it("a short screen still lifts the amount editor so Done stays visible", () => {
    expect(amountEditorClearsKeyboard(667)).toBe(false); // iPhone SE
    expect(amountEditorClearsKeyboard(812)).toBe(false); // iPhone mini
    expect(amountEditorClearsKeyboard(852)).toBe(false); // iPhone 15/16
    expect(amountEditorClearsKeyboard(874)).toBe(true); // iPhone 16 Pro
    expect(amountEditorClearsKeyboard(932)).toBe(true); // Pro Max
    // Larger text makes the editor taller: tight screens lift again.
    expect(amountEditorClearsKeyboard(874, 1.1)).toBe(false);
    expect(amountEditorClearsKeyboard(932, 1.1)).toBe(true);
    expect(amountEditorClearsKeyboard(932, 1.3)).toBe(false);
    // Smaller text never counts for less than the default.
    expect(amountEditorClearsKeyboard(852, 0.8)).toBe(false);
  });

  it("the fix stage: search results replace; Keep as AI estimate; back keeps", () => {
    const steak = {
      id: "f-steak",
      name: "Sirloin steak",
      brand: null,
      barcode: null,
      kcal: 200,
      proteinG: 30,
      carbsG: 0,
      fatG: 9,
      servingSize: 100,
      servingUnit: "g",
      servingQuantity: null,
      source: "usda",
      createdBy: null,
    } satisfies Food;
    const v = render({
      stage: "fix",
      query: "steak",
      results: [steak],
      fixName: "Grilled steak",
    });
    expect(v.getByTestId("snap-title").props.children).toBe("What is it?");
    const row = v.getByTestId("snap-search-result-f-steak");
    expect(row.props.accessibilityLabel).toBe("Use Sirloin steak");
    fireEvent.press(row);
    expect(v.props.onPickFood).toHaveBeenCalledWith(steak);
    expect(v.queryByTestId("snap-fix-rename")).toBeNull();
    expect(v.getByText("Keep as AI estimate")).toBeTruthy();
    fireEvent.press(v.getByTestId("snap-fix-keep"));
    expect(v.props.onKeepAi).toHaveBeenCalledTimes(1);
    // Back only returns to the review: it never undoes a correction.
    fireEvent.press(v.getByTestId("snap-search-back"));
    expect(v.props.onCloseSearch).toHaveBeenCalledTimes(1);
    expect(v.props.onKeepAi).toHaveBeenCalledTimes(1);
  });

  it("the fix stage asks for the food and has the AI estimate it", () => {
    const v = render({
      stage: "fix",
      query: "chicken thigh",
      fixName: "Seared scallop",
    });
    expect(v.getByText("AI thought: Seared scallop")).toBeTruthy();
    const input = v.getByTestId("snap-fix-input");
    expect(input.props.accessibilityLabel).toBe("What is it?");
    fireEvent.changeText(input, "duck");
    expect(v.props.onQueryChange).toHaveBeenCalledWith("duck");
    fireEvent.press(v.getByText("Estimate again"));
    fireEvent(input, "submitEditing");
    expect(v.props.onDescribe).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["one letter", { query: " d " }],
    ["an estimate on its way", { query: "duck", describing: true }],
    ["offline", { query: "duck", offline: true }],
  ])("the fix stage can't estimate with %s", (_why, over) => {
    const v = render({ stage: "fix", fixName: "Steak", ...over });
    fireEvent.press(v.getByTestId("snap-fix-estimate"));
    fireEvent(v.getByTestId("snap-fix-input"), "submitEditing");
    expect(v.props.onDescribe).not.toHaveBeenCalled();
    expect(v.queryByTestId("snap-fix-foods")).toBeNull();
  });

  it("the fix stage says when an estimate is on its way", () => {
    const v = render({ stage: "fix", query: "duck", describing: true });
    expect(v.getByText("Estimating…")).toBeTruthy();
    expect(v.getByTestId("snap-fix-input").props.editable).toBe(false);
  });

  it("a rename is offered only when the AI can't be asked and nothing is found", () => {
    const failed = {
      stage: "fix",
      query: " Ribeye ",
      fixName: "Steak",
    } as const;
    const canRename = (over: Partial<SnapAISheetProps>) =>
      render({ ...failed, ...over }).queryByTestId("snap-fix-rename") !== null;
    expect(canRename({})).toBe(false);
    expect(canRename({ describeError: "No", isSearching: true })).toBe(false);
    expect(canRename({ describeError: "No", query: "Steak" })).toBe(false);
    expect(canRename({ offline: true })).toBe(true);

    const v = render({ ...failed, describeError: "No", fixReplaced: true });
    expect(v.getByTestId("snap-fix-error").props.children).toBe("No");
    expect(v.getByText("No foods found. Try a different search.")).toBeTruthy();
    expect(v.getByText("Back to the AI estimate")).toBeTruthy();
    fireEvent.press(v.getByTestId("snap-fix-rename"));
    expect(v.props.onRename).toHaveBeenCalledWith("Ribeye");
  });

  it("the fix stage is in German", () => {
    act(() => setCurrentLanguage("de"));
    try {
      const v = render({
        stage: "fix",
        query: "Ente",
        fixName: "Steak",
        offline: true,
      });
      for (const text of [
        "Was ist das?",
        "KI-Vermutung: Steak",
        "Neu schätzen",
        "Du bist offline. Stelle eine Verbindung her, um neu zu schätzen.",
      ])
        expect(v.getByText(text)).toBeTruthy();
      v.unmount();
    } finally {
      act(() => setCurrentLanguage("en"));
    }
  });

  it("the Add missing search still adds", () => {
    const v = render({
      stage: "search",
      query: "oil",
      results: [
        {
          id: "f-oil",
          name: "Olive oil",
          brand: null,
          barcode: null,
          kcal: 90,
          proteinG: 0,
          carbsG: 0,
          fatG: 10,
          servingSize: 10,
          servingUnit: "ml",
          servingQuantity: null,
          source: "usda",
          createdBy: null,
        },
      ],
    });
    expect(
      v.getByTestId("snap-search-result-f-oil").props.accessibilityLabel,
    ).toBe("Add Olive oil");
    expect(v.queryByTestId("snap-fix-actions")).toBeNull();
  });
});

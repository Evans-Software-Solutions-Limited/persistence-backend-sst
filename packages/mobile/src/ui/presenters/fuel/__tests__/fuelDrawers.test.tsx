import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { reorderableTestApi } from "../../../../../__tests__/reorderable-test-api";
import {
  YourMealsSheetPresenter,
  type YourMealsSheetProps,
} from "../YourMealsSheetPresenter";
import { MealOptionsSheetPresenter } from "../MealOptionsSheetPresenter";
import {
  QuickLogSheetPresenter,
  type QuickLogSheetProps,
} from "../QuickLogSheetPresenter";
import { ringSegments } from "../FuelLogSummaryPresenter";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";

// react-hook-form validates with an async resolver (PER-147). Under a busy CI
// runner that can take longer than waitFor's 1 s default, so give the
// submit and cancel waits room; they still pass as soon as the form settles.
const ASYNC_SUBMIT_MS = 5000;

describe("YourMealsSheetPresenter (N1b)", () => {
  const meals = [
    { id: "a", name: "Breakfast", sub: "Default", removable: true },
    { id: "b", name: "Pre-workout", sub: "Added by you", removable: true },
    { id: "c", name: "Lunch", sub: "Default", removable: false },
  ];
  const render = (over: Partial<YourMealsSheetProps> = {}) => {
    const props: YourMealsSheetProps = {
      visible: true,
      onClose: jest.fn(),
      meals,
      editable: true,
      full: false,
      onRename: jest.fn(),
      onReorder: jest.fn(),
      onAdd: jest.fn(),
      onRemove: jest.fn(),
      ...over,
    };
    return {
      ...renderWithTheme(<YourMealsSheetPresenter {...props} />),
      props,
    };
  };

  it("shows the canvas title, close button and subtitle, then each meal with Default / Added by you (PER-176)", () => {
    const { getByText, getByTestId, queryByText, props } = render();
    expect(getByText("Your meals")).toBeTruthy();
    expect(getByTestId("your-meals-sheet-subtitle").props.children).toBe(
      "Days on a plan use the plan's meals. These are your meals for every other day.",
    );
    expect(getByText("Breakfast")).toBeTruthy();
    expect(getByText("Pre-workout")).toBeTruthy();
    expect(getByText("Added by you")).toBeTruthy();
    expect(queryByText(/Connect to the internet/)).toBeNull();
    fireEvent.press(getByTestId("your-meals-sheet-close"));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("asks to remove a meal from its x, and has no x on a meal that can't go (staging review)", () => {
    const { getByTestId, queryByTestId, props } = render();
    const remove = getByTestId("your-meal-remove-b");
    expect(remove.props.accessibilityLabel).toBe("Remove Pre-workout");
    fireEvent.press(remove);
    expect(props.onRemove).toHaveBeenCalledWith("b");
    expect(getByTestId("your-meal-remove-a")).toBeTruthy();
    expect(queryByTestId("your-meal-remove-c")).toBeNull();
  });

  it("renames a meal inline", async () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("your-meal-rename-b"));
    const input = getByTestId("your-meal-rename-input-b");
    fireEvent.changeText(input, " Pre-gym ");
    fireEvent(input, "submitEditing");
    // react-hook-form submits asynchronously (PER-147).
    await waitFor(
      () => expect(props.onRename).toHaveBeenCalledWith("b", "Pre-gym"),
      { timeout: ASYNC_SUBMIT_MS },
    );
  });

  it("does nothing when a rename is unchanged or blank", async () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("your-meal-rename-b"));
    fireEvent(getByTestId("your-meal-rename-input-b"), "submitEditing");
    await act(async () => {});
    fireEvent.press(getByTestId("your-meal-rename-c"));
    const input = getByTestId("your-meal-rename-input-c");
    fireEvent.changeText(input, "  ");
    // A blank name is refused by the schema, which cancels the rename.
    fireEvent(input, "blur");
    await act(async () => {});
    expect(props.onRename).not.toHaveBeenCalled();
  });

  it("adds a meal", async () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("your-meals-sheet-add"));
    const input = getByTestId("your-meals-sheet-new-name");
    fireEvent.changeText(input, "Supper");
    fireEvent(input, "submitEditing");
    await waitFor(() => expect(props.onAdd).toHaveBeenCalledWith("Supper"), {
      timeout: ASYNC_SUBMIT_MS,
    });
  });

  it("cancels a blank new meal, and switches Add a meal off at the cap", async () => {
    const { getByTestId, queryByTestId, props, rerender } = render();
    fireEvent.press(getByTestId("your-meals-sheet-add"));
    expect(
      getByTestId("your-meals-sheet-add").props.accessibilityState.disabled,
    ).toBe(true);
    fireEvent(getByTestId("your-meals-sheet-new-name"), "blur");
    await waitFor(
      () => expect(queryByTestId("your-meals-sheet-new-name")).toBeNull(),
      { timeout: ASYNC_SUBMIT_MS },
    );
    expect(props.onAdd).not.toHaveBeenCalled();
    rerender(<YourMealsSheetPresenter {...props} full />);
    expect(
      getByTestId("your-meals-sheet-add").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("saves a rename once when Return is followed by blur, and ignores a move past the end", async () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("your-meal-rename-a"));
    const input = getByTestId("your-meal-rename-input-a");
    fireEvent.changeText(input, "Brekkie");
    fireEvent(input, "submitEditing");
    fireEvent(input, "blur");
    await waitFor(() => expect(props.onRename).toHaveBeenCalledTimes(1), {
      timeout: ASYNC_SUBMIT_MS,
    });
    // The last row can't move down.
    fireEvent(getByTestId("reorder-3"), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    expect(props.onReorder).not.toHaveBeenCalled();
  });

  it("reorders by drag and by Move up / Move down", () => {
    const { getByTestId, props } = render();
    act(() => {
      reorderableTestApi.dragStart("a");
      reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });
    });
    expect(props.onReorder).toHaveBeenCalledWith(["b", "c", "a"]);
    fireEvent(getByTestId("reorder-2"), "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });
    expect(props.onReorder).toHaveBeenLastCalledWith(["b", "a", "c"]);
  });

  it("is read-only, with no offline line, until the list has been fetched (PER-176)", () => {
    const { getByTestId, queryByTestId, queryByText, props } = render({
      editable: false,
    });
    expect(queryByTestId("your-meals-sheet-offline")).toBeNull();
    expect(queryByText(/Connect to the internet/)).toBeNull();
    // Rename shows, as on the canvas, but is switched off.
    const rename = getByTestId("your-meal-rename-a");
    expect(rename.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(rename);
    expect(queryByTestId("your-meal-rename-input-a")).toBeNull();
    const remove = getByTestId("your-meal-remove-a");
    expect(remove.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(remove);
    expect(props.onRemove).not.toHaveBeenCalled();
    const add = getByTestId("your-meals-sheet-add");
    expect(add.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(add);
    expect(queryByTestId("your-meals-sheet-new-name")).toBeNull();
    act(() => {
      reorderableTestApi.dragStart("a");
      reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });
    });
    expect(props.onReorder).not.toHaveBeenCalled();
    fireEvent.press(getByTestId("your-meals-sheet-done"));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("closes the inline editors when hidden", () => {
    const { getByTestId, queryByTestId, rerender, props } = render();
    fireEvent.press(getByTestId("your-meals-sheet-add"));
    rerender(<YourMealsSheetPresenter {...props} visible={false} />);
    rerender(<YourMealsSheetPresenter {...props} visible />);
    expect(queryByTestId("your-meals-sheet-new-name")).toBeNull();
  });
});

describe("MealOptionsSheetPresenter", () => {
  it("offers the four options and cancel", () => {
    const h = {
      onClose: jest.fn(),
      onCopy: jest.fn(),
      onSaveAsMeal: jest.fn(),
      onEditMeals: jest.fn(),
      onClear: jest.fn(),
    };
    const { getByTestId, getByText } = renderWithTheme(
      <MealOptionsSheetPresenter
        visible
        mealName="Lunch"
        hasEntries
        canSaveAsMeal
        {...h}
      />,
    );
    expect(getByText("Clear Lunch")).toBeTruthy();
    fireEvent.press(getByTestId("meal-options-sheet-copy"));
    fireEvent.press(getByTestId("meal-options-sheet-save"));
    fireEvent.press(getByTestId("meal-options-sheet-edit"));
    fireEvent.press(getByTestId("meal-options-sheet-clear"));
    fireEvent.press(getByTestId("meal-options-sheet-cancel"));
    for (const fn of Object.values(h)) expect(fn).toHaveBeenCalledTimes(1);
  });

  it("hides Save and Clear for an empty meal", () => {
    const { queryByTestId } = renderWithTheme(
      <MealOptionsSheetPresenter
        visible
        mealName="Lunch"
        hasEntries={false}
        canSaveAsMeal={false}
        onClose={jest.fn()}
        onCopy={jest.fn()}
        onSaveAsMeal={jest.fn()}
        onEditMeals={jest.fn()}
        onClear={jest.fn()}
      />,
    );
    expect(queryByTestId("meal-options-sheet-save")).toBeNull();
    expect(queryByTestId("meal-options-sheet-clear")).toBeNull();
  });
});

describe("QuickLogSheetPresenter (N2e / N2d)", () => {
  const base: QuickLogSheetProps = {
    visible: true,
    onClose: jest.fn(),
    values: { name: "", kcal: "", protein: "", carbs: "", fat: "" },
    onChange: jest.fn(),
    meals: [
      { key: "a", label: "Breakfast" },
      { key: "b", label: "Lunch" },
    ],
    selectedMealKey: "b",
    onSelectMeal: jest.fn(),
    warning: null,
    kcalLabel: "",
    mealLabel: "Lunch",
    ring: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    canLog: false,
    onLog: jest.fn(),
    labelLine: { text: "Or tap the camera to read a label", tone: "muted" },
    amountLabel: null,
    onCamera: jest.fn(),
    cameraDisabled: false,
  };

  it("types into each field and picks a meal from the Meal field row", () => {
    const { getByTestId, queryByTestId } = renderWithTheme(
      <QuickLogSheetPresenter {...base} />,
    );
    fireEvent.changeText(getByTestId("quick-log-sheet-kcal"), "450");
    fireEvent.changeText(getByTestId("quick-log-sheet-name"), "Burrito");
    fireEvent.changeText(getByTestId("quick-log-sheet-protein"), "35");
    expect(base.onChange).toHaveBeenCalledWith("kcal", "450");
    expect(base.onChange).toHaveBeenCalledWith("name", "Burrito");
    expect(base.onChange).toHaveBeenCalledWith("protein", "35");
    // No chips: the "Meal" row shows the meal, and opens Your meals.
    expect(queryByTestId("quick-log-sheet-meal-a")).toBeNull();
    expect(getByTestId("quick-log-sheet-meal-value").props.children).toBe(
      "Lunch",
    );
    fireEvent.press(getByTestId("quick-log-sheet-meal"));
    fireEvent.press(getByTestId("quick-log-sheet-meal-option-a"));
    expect(base.onSelectMeal).toHaveBeenCalledWith("a");
    expect(
      getByTestId("quick-log-sheet-log").props.accessibilityState.disabled,
    ).toBe(true);
    expect(
      getByTestId("quick-log-sheet-confirm").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("names the calories and meal on the button, logs from it or the tick, and shows the warning", () => {
    const onLog = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <QuickLogSheetPresenter
        {...base}
        canLog
        onLog={onLog}
        kcalLabel="450"
        warning="Your macros add up to 515 kcal. We'll log the 450 you typed."
      />,
    );
    expect(getByText("Log 450 kcal to Lunch")).toBeTruthy();
    expect(getByTestId("quick-log-sheet-warning")).toBeTruthy();
    fireEvent.press(getByTestId("quick-log-sheet-log"));
    fireEvent.press(getByTestId("quick-log-sheet-confirm"));
    expect(onLog).toHaveBeenCalledTimes(2);
  });

  it("says Log to the meal until calories are typed", () => {
    const { getByText } = renderWithTheme(<QuickLogSheetPresenter {...base} />);
    expect(getByText("Log to Lunch")).toBeTruthy();
  });

  it("draws the 84px ring with the calories and C/F/P shares", () => {
    const { getByTestId } = renderWithTheme(
      <QuickLogSheetPresenter
        {...base}
        ring={{ kcal: 450, proteinG: 35, carbsG: 40, fatG: 15 }}
      />,
    );
    const ring = getByTestId("quick-log-sheet-macros-ring");
    expect(ring.props.accessibilityLabel).toBe(
      "450 kcal: carbs 37 percent, fat 31 percent, protein 32 percent",
    );
    expect(getByTestId("quick-log-sheet-macros-kcal").props.children).toBe(
      "450",
    );
    expect(getByTestId("quick-log-sheet-macros-carbs").props.children[0]).toBe(
      "40",
    );
  });

  it("the camera reads a label; the line and Amount row show what it read", () => {
    const onCamera = jest.fn();
    const { getByTestId, queryByTestId, rerender } = renderWithTheme(
      <QuickLogSheetPresenter {...base} onCamera={onCamera} />,
    );
    expect(getByTestId("quick-log-sheet-label-line").props.children).toBe(
      "Or tap the camera to read a label",
    );
    expect(queryByTestId("quick-log-sheet-amount")).toBeNull();
    fireEvent.press(getByTestId("quick-log-sheet-camera"));
    expect(onCamera).toHaveBeenCalledTimes(1);

    rerender(
      <QuickLogSheetPresenter
        {...base}
        onCamera={onCamera}
        labelLine={{
          text: "Read from your photo · check the numbers",
          tone: "accent",
        }}
        amountLabel="1 pack (240 g)"
      />,
    );
    expect(getByTestId("quick-log-sheet-label-line").props.children).toBe(
      "Read from your photo · check the numbers",
    );
    expect(getByTestId("quick-log-sheet-amount").props.children).toBe(
      "1 pack (240 g)",
    );
  });

  it("puts Meal then Calories at the top, everything else underneath", () => {
    const { getAllByTestId } = renderWithTheme(
      <QuickLogSheetPresenter {...base} />,
    );
    const order = getAllByTestId(
      /^quick-log-sheet-(meal|kcal|name|protein|carbs|fat)$/,
    ).map((n) => n.props.testID);
    expect(order).toEqual([
      "quick-log-sheet-meal",
      "quick-log-sheet-kcal",
      "quick-log-sheet-name",
      "quick-log-sheet-protein",
      "quick-log-sheet-carbs",
      "quick-log-sheet-fat",
    ]);
  });

  it("while a label is read: spinner over the form, fields and Log off, no dismiss", () => {
    const onLog = jest.fn();
    const reading = { text: "Reading the label…", tone: "accent" } as const;
    const { getByTestId, queryByTestId, rerender, UNSAFE_getByType } =
      renderWithTheme(
        <QuickLogSheetPresenter {...base} canLog onLog={onLog} />,
      );
    expect(queryByTestId("quick-log-sheet-reading")).toBeNull();

    rerender(
      <QuickLogSheetPresenter
        {...base}
        canLog
        onLog={onLog}
        cameraDisabled
        reading
        labelLine={reading}
      />,
    );
    const overlay = getByTestId("quick-log-sheet-reading");
    expect(overlay.props.accessibilityState).toEqual({ busy: true });
    expect(getByTestId("quick-log-sheet-reading-spinner")).toBeTruthy();
    expect(getByTestId("quick-log-sheet-kcal").props.editable).toBe(false);
    expect(
      getByTestId("quick-log-sheet-log").props.accessibilityState.disabled,
    ).toBe(true);
    fireEvent.press(getByTestId("quick-log-sheet-confirm"));
    expect(onLog).not.toHaveBeenCalled();
    expect(UNSAFE_getByType(BottomSheet).props.dismissible).toBe(false);
  });

  it("switches the camera off while reading or offline, and shows errors as a warning line", () => {
    const onCamera = jest.fn();
    const { getByTestId } = renderWithTheme(
      <QuickLogSheetPresenter
        {...base}
        onCamera={onCamera}
        cameraDisabled
        labelLine={{
          text: "Couldn't read this label. Type the numbers in.",
          tone: "warning",
        }}
      />,
    );
    const camera = getByTestId("quick-log-sheet-camera");
    expect(camera.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(camera);
    expect(onCamera).not.toHaveBeenCalled();
    expect(getByTestId("quick-log-sheet-label-line").props.children).toBe(
      "Couldn't read this label. Type the numbers in.",
    );
  });
});

describe("ringSegments", () => {
  it("splits the filled arc by each macro's calories, in canvas order", () => {
    const colours = { protein: "green", carbs: "blue", fat: "orange" };
    const segs = ringSegments(50, 10, 25, 0.5, colours);
    expect(segs.map((s) => s.color)).toEqual([
      colours.carbs,
      colours.fat,
      colours.protein,
    ]);
    expect(segs[0]!.offset).toBeCloseTo(0);
    expect(segs[1]!.offset).toBeLessThan(0);
    expect(ringSegments(0, 0, 0, 0, colours)).toEqual([]);
  });
});

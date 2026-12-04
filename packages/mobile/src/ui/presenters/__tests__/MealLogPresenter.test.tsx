import { StyleSheet } from "react-native";
import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  MealLogPresenter,
  type MealLogProps,
  type MealSlotVM,
} from "../MealLogPresenter";

const slots: MealSlotVM[] = [
  {
    key: "m-breakfast",
    slot: "breakfast",
    label: "Breakfast",
    kcal: 1230,
    macroLine: "62g C · 10g F · 27g P",
    rows: [
      { id: "e1", name: "Large egg", sub: "2 eggs", kcal: 143 },
      { id: "e2", name: "Bagel breakfast", sub: "Saved meal", kcal: 1087 },
    ],
  },
  {
    key: "m-pre",
    slot: "lunch",
    label: "Pre-workout",
    kcal: 0,
    rows: [],
    copyLabel: "Copy yesterday's pre-workout",
  },
  { key: "m-snack", slot: "snack", label: "Snack", kcal: 0, rows: [] },
  { key: "m-dinner", slot: "dinner", label: "Dinner", kcal: 0, rows: [] },
];

function render(over: Partial<MealLogProps> = {}) {
  const props: MealLogProps = {
    slots,
    onAddToMeal: jest.fn(),
    onPressRow: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<MealLogPresenter {...props} />), props };
}

type Node = { props: { style?: unknown }; children: (Node | string)[] };

/** Flattened style of the first styled view under a testID'd pressable. */
function hostStyle(node: Node) {
  let c = node.children[0];
  while (typeof c === "object" && !c.props.style) c = c.children[0];
  return StyleSheet.flatten((c as Node).props.style) as Record<string, unknown>;
}

/** Tamagui resolves `fontWeight` on Geist into the weighted face. */
const face = (el: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(el.props.style) as { fontFamily?: string }).fontFamily;

describe("MealLogPresenter (canvas N1 / N5, PER-172)", () => {
  it("renders one section per meal, keyed by meal", () => {
    const { getByTestId } = render();
    expect(getByTestId("fuel-meal-m-breakfast")).toBeTruthy();
    expect(getByTestId("fuel-meal-m-pre")).toBeTruthy();
    expect(getByTestId("fuel-meal-m-snack")).toBeTruthy();
    expect(getByTestId("fuel-meal-m-dinner")).toBeTruthy();
  });

  it("lays meals out as a flat list: no card surface, 18px above each header", () => {
    const { getByTestId } = render();
    const section = StyleSheet.flatten(
      getByTestId("fuel-meal-m-breakfast").props.style,
    ) as Record<string, unknown>;
    expect(section.marginTop).toBe(18);
    expect(section.backgroundColor).toBeUndefined();
    expect(section.borderWidth).toBeUndefined();
    expect(section.borderRadius).toBeUndefined();
  });

  it("styles the meal header like the canvas: 17px bold name, 13px mono kcal, 32px buttons", () => {
    const { getByText, getByTestId } = render({ onMealOptions: jest.fn() });
    const name = getByText("Breakfast");
    expect(StyleSheet.flatten(name.props.style)).toMatchObject({
      fontSize: 17,
    });
    expect(face(name)).toBe("Geist_700Bold");
    const kcal = getByTestId("fuel-meal-kcal-m-breakfast");
    expect(kcal.props.children).toEqual(["1,230", " kcal"]);
    expect(StyleSheet.flatten(kcal.props.style)).toMatchObject({
      fontSize: 13,
      color: "#C2C2CE",
    });
    expect(face(kcal)).toBe("GeistMono_600SemiBold");
    for (const id of [
      "fuel-meal-add-m-breakfast",
      "fuel-meal-more-m-breakfast",
    ]) {
      expect(hostStyle(getByTestId(id))).toMatchObject({
        width: 32,
        height: 32,
        borderTopLeftRadius: 10,
        backgroundColor: "#1A1D29",
      });
    }
  });

  it("shows the per-meal calorie and macro summary only when something is logged", () => {
    const { getByTestId, queryByTestId } = render();
    expect(getByTestId("fuel-meal-macros-m-breakfast").props.children).toBe(
      "62g C · 10g F · 27g P",
    );
    expect(queryByTestId("fuel-meal-kcal-m-snack")).toBeNull();
    expect(queryByTestId("fuel-meal-macros-m-snack")).toBeNull();
  });

  it("renders rows with the name, the real portion and a bare kcal number, no macro line", () => {
    const { getByText, getByTestId, queryByTestId } = render();
    const name = getByText("Large egg");
    expect(StyleSheet.flatten(name.props.style)).toMatchObject({
      fontSize: 15,
    });
    expect(face(name)).toBe("Geist_500Medium");
    expect(getByTestId("fuel-entry-sub-e1").props.children).toBe("2 eggs");
    expect(getByTestId("fuel-entry-sub-e2").props.children).toBe("Saved meal");
    expect(getByTestId("fuel-entry-kcal-e1").props.children).toBe("143");
    expect(getByTestId("fuel-entry-kcal-e2").props.children).toBe("1,087");
    expect(queryByTestId("fuel-entry-macros-e1")).toBeNull();
  });

  it("gives a row 10px vertical padding, no side padding and a hairline below", () => {
    const { getByTestId } = render();
    expect(hostStyle(getByTestId("fuel-entry-e1"))).toMatchObject({
      paddingTop: 10,
      paddingBottom: 10,
      borderBottomWidth: 1,
    });
    const style = hostStyle(getByTestId("fuel-entry-e1"));
    expect(style.paddingLeft).toBeUndefined();
    expect(style.paddingRight).toBeUndefined();
  });

  it("paints a swipeable row opaque ($bg) so the red Delete panel stays hidden behind it", () => {
    const { getByTestId } = render({ onDeleteEntry: jest.fn() });
    // The row body is the swipeable's sliding child; the Delete panel sits
    // under it. A transparent row would let the red show through mid-swipe.
    expect(getByTestId("fuel-entry-delete-e1")).toBeTruthy();
    expect(hostStyle(getByTestId("fuel-entry-e1")).backgroundColor).toBe(
      "#0A0B12",
    );
  });

  it("shows nothing under an empty meal (no 'Nothing logged yet')", () => {
    const { queryByText, getByTestId } = render();
    expect(queryByText("Nothing logged yet")).toBeNull();
    const snack = within(getByTestId("fuel-meal-m-snack"));
    expect(snack.getByText("Snack")).toBeTruthy();
    expect(snack.queryByTestId("fuel-meal-copy-m-snack")).toBeNull();
    expect(snack.queryByTestId("fuel-meal-note-m-snack")).toBeNull();
  });

  it("shows the Copy yesterday chip on an empty meal and fires it with the meal key", () => {
    const onCopyYesterday = jest.fn();
    const { getByTestId, getByText } = render({ onCopyYesterday });
    expect(getByText("Copy yesterday's pre-workout")).toBeTruthy();
    fireEvent.press(getByTestId("fuel-meal-copy-m-pre"));
    expect(onCopyYesterday).toHaveBeenCalledWith("m-pre");
  });

  it("hides the Copy chip when it isn't wired, or once the meal has food", () => {
    expect(render().queryByTestId("fuel-meal-copy-m-pre")).toBeNull();
    const filled: MealSlotVM[] = [
      {
        ...slots[0]!,
        copyLabel: "Copy yesterday's breakfast",
      },
    ];
    expect(
      render({
        slots: filled,
        onCopyYesterday: jest.fn(),
      }).queryByTestId("fuel-meal-copy-m-breakfast"),
    ).toBeNull();
  });

  it("shows the first-day note (N5) under an empty meal that carries it", () => {
    const note =
      "Scan, snap or search to log your first food. Tomorrow you can copy from today.";
    const fresh: MealSlotVM[] = [
      {
        key: "b",
        slot: "breakfast",
        label: "Breakfast",
        kcal: 0,
        rows: [],
        note,
      },
      { key: "l", slot: "lunch", label: "Lunch", kcal: 0, rows: [] },
    ];
    const { getByTestId, queryByTestId } = render({ slots: fresh });
    expect(getByTestId("fuel-meal-note-b").props.children).toBe(note);
    expect(queryByTestId("fuel-meal-note-l")).toBeNull();
  });

  it("opens a meal's options and Your meals when those are wired", () => {
    const onMealOptions = jest.fn();
    const onEditMeals = jest.fn();
    const { getByTestId } = render({ onMealOptions, onEditMeals });
    fireEvent.press(getByTestId("fuel-meal-more-m-pre"));
    expect(onMealOptions).toHaveBeenCalledWith("m-pre");
    fireEvent.press(getByTestId("fuel-edit-meals"));
    expect(onEditMeals).toHaveBeenCalled();
    expect(hostStyle(getByTestId("fuel-edit-meals"))).toMatchObject({
      height: 40,
    });
  });

  it("dims the buttons, chips and tappable rows while pressed", () => {
    const { getByTestId } = render({
      onMealOptions: jest.fn(),
      onCopyYesterday: jest.fn(),
      onEditMeals: jest.fn(),
      onDeleteEntry: jest.fn(),
    });
    for (const id of [
      "fuel-meal-add-m-pre",
      "fuel-meal-copy-m-pre",
      "fuel-entry-e1",
      "fuel-entry-delete-e1",
    ]) {
      // The Pressable's style callback, as React Native calls it mid-press.
      let el = getByTestId(id) as unknown as {
        props: { style?: unknown };
        parent: unknown;
      };
      while (typeof el.props.style !== "function") el = el.parent as typeof el;
      const styleFn = el.props.style as (s: { pressed: boolean }) => object;
      const pressed = StyleSheet.flatten(styleFn({ pressed: true })) as {
        opacity: number;
      };
      const idle = StyleSheet.flatten(styleFn({ pressed: false })) as {
        opacity: number;
      };
      expect(pressed.opacity).toBeLessThan(1);
      expect(idle.opacity).toBe(1);
    }
  });

  it("hides the options button and the edit chip when not wired", () => {
    const { queryByTestId } = render();
    expect(queryByTestId("fuel-meal-more-m-pre")).toBeNull();
    expect(queryByTestId("fuel-edit-meals")).toBeNull();
  });

  it("fires onAddToMeal with the meal key", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("fuel-meal-add-m-pre"));
    expect(props.onAddToMeal).toHaveBeenCalledWith("m-pre");
  });

  it("fires onPressRow with the entry id + slot", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("fuel-entry-e1"));
    expect(props.onPressRow).toHaveBeenCalledWith("e1", "breakfast");
  });

  it("renders read-only rows when no onPressRow is supplied", () => {
    const { getByTestId } = render({ onPressRow: undefined });
    expect(
      getByTestId("fuel-entry-e1").props.accessibilityRole,
    ).toBeUndefined();
  });

  it("fires onDeleteEntry with the entry id + slot when the swipe Delete is tapped", () => {
    const onDeleteEntry = jest.fn();
    const { getByTestId } = render({ onDeleteEntry });
    // The mocked Swipeable renders the right-action eagerly, so the Delete
    // panel is present without driving a gesture.
    fireEvent.press(getByTestId("fuel-entry-delete-e1"));
    expect(onDeleteEntry).toHaveBeenCalledWith("e1", "breakfast");
  });

  it("renders no swipe Delete affordance when onDeleteEntry is absent", () => {
    const { queryByTestId } = render({ onDeleteEntry: undefined });
    expect(queryByTestId("fuel-entry-delete-e1")).toBeNull();
  });

  // ─── spec-26 Phase 2 — ghost rows (AC 5.1/5.2) ────────────────────────────

  describe("ghost rows", () => {
    const ghostSlots: MealSlotVM[] = [
      {
        key: "m-dinner",
        slot: "dinner",
        label: "Dinner",
        kcal: 0,
        rows: [],
        copyLabel: "Copy yesterday's dinner",
        ghostRows: [
          {
            planId: "plan-1",
            planMealId: "meal-1",
            label: "Chicken & rice bowl",
            kcal: 640,
          },
        ],
      },
    ];

    it("renders a ghost row for a planned-but-unlogged meal, distinct from a real row", () => {
      const { getByTestId, getByText } = render({
        slots: ghostSlots,
        onLogGhost: jest.fn(),
      });
      expect(getByTestId("fuel-ghost-meal-1")).toBeTruthy();
      expect(getByText(/Chicken & rice bowl · 640 kcal/)).toBeTruthy();
      expect(getByText("PLANNED")).toBeTruthy();
    });

    it("a meal with a planned row isn't empty, so it shows no Copy chip", () => {
      const { queryByTestId } = render({
        slots: ghostSlots,
        onCopyYesterday: jest.fn(),
      });
      expect(queryByTestId("fuel-meal-copy-m-dinner")).toBeNull();
    });

    it("'Log it' fires onLogGhost with (planId, planMealId, slot)", () => {
      const onLogGhost = jest.fn();
      const { getByTestId } = render({ slots: ghostSlots, onLogGhost });
      fireEvent.press(getByTestId("fuel-ghost-log-meal-1"));
      expect(onLogGhost).toHaveBeenCalledWith("plan-1", "meal-1", "dinner");
    });

    it("renders the ghost row read-only (no Log it button) when onLogGhost is omitted", () => {
      const { getByTestId, queryByTestId } = render({ slots: ghostSlots });
      expect(getByTestId("fuel-ghost-meal-1")).toBeTruthy();
      expect(queryByTestId("fuel-ghost-log-meal-1")).toBeNull();
    });
  });
});

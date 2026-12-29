import { Text } from "react-native";
import { act, fireEvent, within } from "@testing-library/react-native";
import { localDayISO, previousDayISO } from "@/shared/utils";
import {
  expectOneVisibleGlow,
  inScreenLayout,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import {
  FuelPresenter,
  REVEAL_DELAY_MS,
  type FuelPresenterProps,
} from "../FuelPresenter";
import type { MealSlotVM } from "../MealLogPresenter";
import type { WeekDayVM } from "../fuel/FuelLogHeaderPresenter";

const slots: MealSlotVM[] = [
  { key: "m1", slot: "breakfast", label: "Breakfast", kcal: 0, rows: [] },
  { key: "m2", slot: "lunch", label: "Lunch", kcal: 0, rows: [] },
  { key: "m3", slot: "snack", label: "Snack", kcal: 0, rows: [] },
  { key: "m4", slot: "dinner", label: "Dinner", kcal: 0, rows: [] },
];

const todayIso = localDayISO();
const yesterdayIso = previousDayISO(todayIso);

const week: WeekDayVM[] = [
  {
    iso: yesterdayIso,
    dayName: "Thu",
    dayNum: "22",
    state: "over",
    selected: false,
  },
  {
    iso: todayIso,
    dayName: "Fri",
    dayNum: "23",
    state: "today",
    selected: true,
  },
  {
    iso: "2999-01-01",
    dayName: "Sat",
    dayNum: "24",
    state: "future",
    selected: false,
  },
];

function render(over: Partial<FuelPresenterProps> = {}) {
  const props: FuelPresenterProps = {
    dateLabel: "Fri 23 Oct",
    selectedDate: todayIso,
    hasData: true,
    isLoading: false,
    isRefreshing: false,
    error: null,
    onRefresh: jest.fn(),
    section: "log",
    onSection: jest.fn(),
    week,
    onSelectDay: jest.fn(),
    calendarOpen: false,
    onOpenCalendar: jest.fn(),
    onCloseCalendar: jest.fn(),
    onSelectDate: jest.fn(),
    consumedKcal: 1840,
    targetKcal: 2100,
    consumedProteinG: 142,
    consumedCarbsG: 210,
    consumedFatG: 58,
    macros: [
      { label: "Protein", eatenG: 142, targetG: 170 },
      { label: "Carbs", eatenG: 210, targetG: 240 },
      { label: "Fat", eatenG: 58, targetG: 70 },
    ],
    noTarget: false,
    quickActions: {
      aiLocked: false,
      snapOffline: false,
      suggestLocked: true,
      onScan: jest.fn(),
      onSnap: jest.fn(),
      onSearch: jest.fn(),
      onQuickLog: jest.fn(),
      onSuggest: jest.fn(),
    },
    slots,
    onAddToMeal: jest.fn(),
    onMealOptions: jest.fn(),
    onEditMeals: jest.fn(),
    onOpenTargets: jest.fn(),
    onPressRow: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<FuelPresenter {...props} />), props };
}

describe("FuelPresenter", () => {
  it("shows the shared cyan screen glow once, with nothing painted over it (PER-167)", () => {
    const { props } = render();
    const view = renderWithTheme(inScreenLayout(<FuelPresenter {...props} />));
    expectOneVisibleGlow(view, "athlete");
  });

  it("Plan (N6) and Meals (N11) show their own content with no days (PER-133)", () => {
    const plan = render({
      section: "plan",
      sectionContent: <Text>plan tab body</Text>,
    });
    expect(plan.getByText("plan tab body")).toBeTruthy();
    // PER-242: Targets left the header; it opens from the page.
    expect(plan.queryByTestId("fuel-open-targets")).toBeNull();
    expect(plan.queryByTestId("fuel-week")).toBeNull();
    expect(plan.queryByTestId("fuel-day-label")).toBeNull();
    expect(plan.queryByTestId("fuel-open-calendar")).toBeNull();
    expect(plan.queryByTestId("fuel-log-summary")).toBeNull();

    const onNew = jest.fn();
    const meals = render({ section: "meals", onNew });
    expect(meals.queryByTestId("fuel-open-targets")).toBeNull();
    fireEvent.press(meals.getByTestId("fuel-new-meal"));
    expect(onNew).toHaveBeenCalled();
    // No handler: the button is inert rather than crashing.
    const bare = render({ section: "meals" });
    fireEvent.press(bare.getByTestId("fuel-new-meal"));
  });

  it("Log shows the Shopping list row under Your meals; tapping opens it (13 Dec)", () => {
    const onOpenShoppingList = jest.fn();
    const { getByTestId, getByText } = render({
      shoppingList: { plans: 2, items: 9, done: 3 },
      onOpenShoppingList,
    });
    const row = getByTestId("fuel-screen-shopping");
    expect(getByText("Shopping list")).toBeTruthy();
    expect(
      within(getByTestId("fuel-screen-shopping-count")).getByText("6"),
    ).toBeTruthy();
    fireEvent.press(row);
    expect(onOpenShoppingList).toHaveBeenCalledTimes(1);
  });

  it("Log still shows the row with an empty list, saying how to fill it (13 Dec)", () => {
    const { getByTestId, queryByTestId } = render({
      shoppingList: { plans: 0, items: 0, done: 0 },
      onOpenShoppingList: jest.fn(),
    });
    expect(
      within(getByTestId("fuel-screen-shopping-sub")).getByText(
        "Empty. Add a plan from the Plan tab to see what to buy, by aisle.",
      ),
    ).toBeTruthy();
    expect(queryByTestId("fuel-screen-shopping-count")).toBeNull();
  });

  it("Meals shows the Shopping list row above its content; Plan has its own (13 Dec)", () => {
    const onOpenShoppingList = jest.fn();
    const meals = render({
      section: "meals",
      sectionContent: <Text>meals body</Text>,
      shoppingList: { plans: 1, items: 4, done: 0 },
      onOpenShoppingList,
    });
    expect(meals.getByText("meals body")).toBeTruthy();
    fireEvent.press(meals.getByTestId("fuel-screen-shopping"));
    expect(onOpenShoppingList).toHaveBeenCalledTimes(1);
    meals.unmount();
    const plan = render({
      section: "plan",
      sectionContent: <Text>plan body</Text>,
      shoppingList: { plans: 1, items: 4, done: 0 },
      onOpenShoppingList,
    });
    expect(plan.queryByTestId("fuel-screen-shopping")).toBeNull();
  });

  it("draws no Shopping list row without a handler", () => {
    const { queryByTestId } = render({
      shoppingList: { plans: 1, items: 4, done: 0 },
    });
    expect(queryByTestId("fuel-screen-shopping")).toBeNull();
  });

  it("renders canvas N1: header, week, compact rings, quick buttons and meals, no water (PER-172)", () => {
    const { getByTestId, queryByTestId } = render();
    expect(getByTestId("fuel-log-header")).toBeTruthy();
    expect(getByTestId("fuel-week")).toBeTruthy();
    expect(getByTestId("fuel-log-summary")).toBeTruthy();
    expect(getByTestId("fuel-quick-actions")).toBeTruthy();
    expect(getByTestId("fuel-meal-log")).toBeTruthy();
    // The water tracker isn't on the canvas; Home's water sheet keeps it.
    expect(queryByTestId("fuel-water")).toBeNull();
    // The old hero, 4-button row and Mealprint card are gone.
    expect(queryByTestId("fuel-macro-hero")).toBeNull();
    expect(queryByTestId("fuel-quick-add")).toBeNull();
    expect(queryByTestId("mealprint-entry-card")).toBeNull();
  });

  it("draws Quick log with the canvas plus, not a pencil (PER-172)", () => {
    const { getByTestId } = render();
    const paths = getByTestId("fuel-quick-actions-quick-log")
      .findAll((n) => typeof n.props.d === "string")
      .map((n) => n.props.d as string);
    expect([...new Set(paths)].sort()).toEqual(["M12 5v14", "M5 12h14"]);
  });

  it("passes the empty-meal Copy chip through to the meals (PER-172)", () => {
    const onCopyYesterday = jest.fn();
    const { getByTestId } = render({
      onCopyYesterday,
      slots: [{ ...slots[1]!, copyLabel: "Copy yesterday's lunch" }],
    });
    fireEvent.press(getByTestId("fuel-meal-copy-m2"));
    expect(onCopyYesterday).toHaveBeenCalledWith("m2");
  });

  it("shows Left in the ring and Eaten · Target · Left in the strip", () => {
    const { getByTestId, getByText, getAllByText } = render();
    expect(getByTestId("fuel-log-summary-centre").props.children).toBe("260");
    expect(getByText("1,840")).toBeTruthy();
    expect(getByText("2,100")).toBeTruthy();
    // Ring centre label + strip cell.
    expect(getAllByText("Left")).toHaveLength(2);
  });

  it("says Over plainly when over target", () => {
    const { getByTestId, getByText } = render({ consumedKcal: 2300 });
    expect(getByTestId("fuel-log-summary-centre").props.children).toBe("200");
    expect(getByText("+200")).toBeTruthy();
    expect(getByTestId("fuel-log-summary-over")).toBeTruthy();
  });

  it("shows dashes and opens Targets from the strip with no target", () => {
    const { getByTestId, props } = render({ noTarget: true });
    expect(getByTestId("fuel-log-summary-centre").props.children).toBe("—");
    fireEvent.press(getByTestId("fuel-log-summary-target"));
    expect(props.onOpenTargets).toHaveBeenCalled();
  });

  it("wires the five quick buttons and marks Suggest locked", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("fuel-quick-actions-scan"));
    fireEvent.press(getByTestId("fuel-quick-actions-snap"));
    fireEvent.press(getByTestId("fuel-quick-actions-search"));
    fireEvent.press(getByTestId("fuel-quick-actions-quick-log"));
    fireEvent.press(getByTestId("fuel-quick-actions-suggest"));
    expect(props.quickActions.onScan).toHaveBeenCalled();
    expect(props.quickActions.onSnap).toHaveBeenCalled();
    expect(props.quickActions.onSearch).toHaveBeenCalled();
    expect(props.quickActions.onQuickLog).toHaveBeenCalled();
    expect(props.quickActions.onSuggest).toHaveBeenCalled();
    expect(getByTestId("fuel-quick-actions-suggest-lock")).toBeTruthy();
  });

  it("disables Snap offline", () => {
    const onSnap = jest.fn();
    const { getByTestId, props } = render({
      quickActions: {
        ...render().props.quickActions,
        snapOffline: true,
        onSnap,
      },
    });
    fireEvent.press(getByTestId("fuel-quick-actions-snap"));
    expect(onSnap).not.toHaveBeenCalled();
    expect(props.quickActions.snapOffline).toBe(true);
  });

  it("switches sections and picks days from the week strip, never a future day", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("fuel-section-plan"));
    fireEvent.press(getByTestId("fuel-section-meals"));
    expect(props.onSection).toHaveBeenCalledWith("plan");
    expect(props.onSection).toHaveBeenCalledWith("meals");
    fireEvent.press(getByTestId(`fuel-week-${yesterdayIso}`));
    expect(props.onSelectDay).toHaveBeenCalledWith(yesterdayIso);
    fireEvent.press(getByTestId("fuel-week-2999-01-01"));
    expect(props.onSelectDay).toHaveBeenCalledTimes(1);
  });

  it("opens Add to a meal, a meal's options and Your meals", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("fuel-meal-add-m2"));
    fireEvent.press(getByTestId("fuel-meal-more-m2"));
    fireEvent.press(getByTestId("fuel-edit-meals"));
    expect(props.onAddToMeal).toHaveBeenCalledWith("m2");
    expect(props.onMealOptions).toHaveBeenCalledWith("m2");
    expect(props.onEditMeals).toHaveBeenCalled();
  });

  it("shows a blocking loader when loading with no cache", () => {
    const { getByTestId, queryByTestId } = render({
      isLoading: true,
      hasData: false,
    });
    expect(getByTestId("fuel-screen")).toBeTruthy();
    expect(queryByTestId("fuel-log-summary")).toBeNull();
  });

  it("shows an error state when the fetch fails with no cache", () => {
    const { getByText, props } = render({
      isLoading: false,
      hasData: false,
      error: { code: "network", message: "down" } as never,
    });
    fireEvent.press(getByText("Retry"));
    expect(props.onRefresh).toHaveBeenCalled();
  });

  it("opens the calendar from the header", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("fuel-open-calendar"));
    expect(props.onOpenCalendar).toHaveBeenCalledTimes(1);
  });

  it("shows the day label beside the section switch", () => {
    const { getByTestId } = render({ dateLabel: "Tue 21 Jul" });
    expect(getByTestId("fuel-day-label").props.children).toBe("Tue 21 Jul");
  });

  describe("calendar modal (BRIEF-7 QA-19)", () => {
    it("renders nothing until calendarOpen is true (RN Modal visible=false)", () => {
      const { queryByTestId } = render({ calendarOpen: false });
      expect(queryByTestId("fuel-calendar-modal")).toBeNull();
    });

    it("renders once calendarOpen is true", () => {
      const { getByTestId } = render({ calendarOpen: true });
      expect(getByTestId("fuel-calendar-modal")).toBeTruthy();
    });

    it("selecting today's cell calls onSelectDate with today's ISO day", () => {
      const { getByTestId, props } = render({
        selectedDate: todayIso,
        calendarOpen: true,
      });
      fireEvent.press(getByTestId(`fuel-calendar-modal-day-${todayIso}`));
      expect(props.onSelectDate).toHaveBeenCalledWith(todayIso);
    });

    it("selecting yesterday's cell calls onSelectDate with yesterday's ISO day", () => {
      const { getByTestId, props } = render({
        selectedDate: yesterdayIso,
        calendarOpen: true,
      });
      fireEvent.press(getByTestId(`fuel-calendar-modal-day-${yesterdayIso}`));
      expect(props.onSelectDate).toHaveBeenCalledWith(yesterdayIso);
    });

    it("disables the next-month chevron while viewing the current month", () => {
      const { getByTestId } = render({
        selectedDate: todayIso,
        calendarOpen: true,
      });
      const nextMonth = getByTestId("fuel-calendar-modal-next-month");
      expect(nextMonth.props.accessibilityState.disabled).toBe(true);
    });

    it("paging to the previous month changes the displayed month label", () => {
      const { getByTestId, getByText, queryByText } = render({
        selectedDate: todayIso,
        calendarOpen: true,
      });
      const selected = new Date(`${todayIso}T00:00:00.000Z`);
      const previousMonth = new Date(
        Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth() - 1, 1),
      ).toLocaleDateString("en", { month: "long", timeZone: "UTC" });
      expect(queryByText(previousMonth)).toBeNull();
      fireEvent.press(getByTestId("fuel-calendar-modal-prev-month"));
      expect(getByText(previousMonth)).toBeTruthy();
    });

    it("closing via the X calls onCloseCalendar", () => {
      const { getByTestId, props } = render({
        selectedDate: todayIso,
        calendarOpen: true,
      });
      fireEvent.press(getByTestId("fuel-calendar-modal-close"));
      expect(props.onCloseCalendar).toHaveBeenCalledTimes(1);
    });

    it("closing via the backdrop calls onCloseCalendar", () => {
      const { getByTestId, props } = render({
        selectedDate: todayIso,
        calendarOpen: true,
      });
      fireEvent.press(getByTestId("fuel-calendar-modal-backdrop"));
      expect(props.onCloseCalendar).toHaveBeenCalledTimes(1);
    });
  });

  // PER-178: the planned rows and the Mealprint plan's Edit / Clear row are
  // retired (canvas N1, decided 17 Nov). A saved plan lives on the Plan tab.
  it("draws no Mealprint plan row, Edit / Clear or clear-plan dialog on the Log (PER-178)", () => {
    const { queryByTestId, queryByText } = render();
    expect(queryByTestId("fuel-plan-actions")).toBeNull();
    expect(queryByTestId("clear-plan-confirm")).toBeNull();
    expect(queryByText("Mealprint plan")).toBeNull();
    expect(queryByText("PLANNED")).toBeNull();
  });
});

describe("FuelPresenter: the meal a quick log went into (PER-266)", () => {
  const at = (y: number) => ({ nativeEvent: { layout: { y } } });

  it("scrolls to it once everything has laid out, then says so", () => {
    jest.useFakeTimers();
    try {
      const scrollTo = jest.fn();
      const onMealRevealed = jest.fn();
      const v = render({
        revealMealKey: "m3",
        onMealRevealed,
        scrollRef: { current: { scrollTo } as never },
      });
      const scroll = () => {
        act(() => void jest.advanceTimersByTime(REVEAL_DELAY_MS));
      };
      scroll();
      expect(onMealRevealed).not.toHaveBeenCalled();
      fireEvent(v.getByTestId("fuel-screen-log"), "layout", at(100));
      fireEvent(v.getByTestId("fuel-meal-log"), "layout", at(200));
      fireEvent(v.getByTestId("fuel-meal-m3"), "layout", at(30));
      scroll();
      expect(onMealRevealed).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

import { StyleSheet } from "react-native";
import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import {
  CoachYouPresenter,
  type CoachYouPresenterProps,
} from "../CoachYouPresenter";

function props(
  over: Partial<CoachYouPresenterProps> = {},
): CoachYouPresenterProps {
  return {
    initials: "EH",
    name: "Ellie Hart",
    line: "Coach Pro · 14 of 20 clients",
    practice: {
      state: "ok",
      month: "December",
      delta: { text: "+2 clients vs Nov", tone: "up" },
      cells: [
        { key: "active", value: "14", unit: null, label: "Active" },
        {
          key: "training",
          value: "10",
          unit: "/14",
          label: "Training",
          window: "Last 7 days",
        },
        {
          key: "calories",
          value: "20",
          unit: "/28",
          label: "Calories",
          window: "Last 7 days",
        },
        { key: "retention", value: "92", unit: "%", label: "Retention" },
        {
          key: "records",
          value: "9",
          unit: null,
          label: "Records",
          gold: true,
        },
      ],
    },
    session: { when: "Today · 18:00", name: "Upper A", workoutId: "w1" },
    programme: { text: "Strength block · week 3 of 8", setBy: "you" },
    week: [
      { key: "workouts", value: "3", unit: null, label: "Workouts" },
      { key: "volume", value: "14.2", unit: "t", label: "Volume" },
      { key: "time", value: "3:10", unit: "h", label: "Time" },
    ],
    mealPlan: {
      planId: "p1",
      name: "Training day plan",
      macros: "2,500 kcal · 180 g protein",
      setBy: "you",
      editable: true,
    },
    isRefreshing: false,
    onRefresh: jest.fn(),
    onOpenSettings: jest.fn(),
    onOpenAthleteMode: jest.fn(),
    onStart: jest.fn(),
    onPlanTraining: jest.fn(),
    onPlanMeals: jest.fn(),
    onOpenMealPlan: jest.fn(),
    onOpenNotifications: jest.fn(),
    ...over,
  };
}

const flat = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

describe("CoachYouPresenter (C2c)", () => {
  it("draws the profile header with the plan and seats, and Settings", () => {
    const p = props();
    const { getByText, getByTestId } = renderWithTheme(
      <CoachYouPresenter {...p} />,
    );
    expect(getByText("Ellie Hart")).toBeTruthy();
    expect(getByText("EH")).toBeTruthy();
    expect(getByText("Coach Pro · 14 of 20 clients")).toBeTruthy();
    fireEvent.press(getByTestId("coach-you-settings"));
    expect(p.onOpenSettings).toHaveBeenCalled();
  });

  it("leaves the old dashboard behind", () => {
    const { queryByText } = renderWithTheme(<CoachYouPresenter {...props()} />);
    for (const gone of [
      "Coach settings",
      "Switch to Athlete",
      "Branding",
      "Adherence",
    ]) {
      expect(queryByText(gone)).toBeNull();
    }
  });

  it("shows the practice for the month with adherence per area", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <CoachYouPresenter {...props()} />,
    );
    expect(getByText("Your practice · December")).toBeTruthy();
    expect(getByText("+2 clients vs Nov")).toBeTruthy();
    expect(
      getByTestId("coach-you-practice-training").props.accessibilityLabel,
    ).toBe("10/14 Training, last 7 days");
    expect(
      getByTestId("coach-you-practice-calories").props.accessibilityLabel,
    ).toBe("20/28 Calories, last 7 days");
    expect(getByText("Retention")).toBeTruthy();
    expect(getByText("Records")).toBeTruthy();
  });

  it("labels the adherence cells' 7-day window under the month heading", () => {
    const { getByTestId, queryByTestId } = renderWithTheme(
      <CoachYouPresenter {...props()} />,
    );
    for (const key of ["training", "calories"]) {
      const w = getByTestId(`coach-you-practice-${key}-window`);
      expect(w.props.children).toBe("Last 7 days");
      expect(flat(w).color).toBe("#5C5C68");
    }
    // Month-to-date cells carry no window of their own.
    for (const key of ["active", "retention", "records"]) {
      expect(queryByTestId(`coach-you-practice-${key}-window`)).toBeNull();
    }
    expect(
      getByTestId("coach-you-practice-active").props.accessibilityLabel,
    ).toBe("14 Active");
  });

  it("colours a gain green and anything else muted", () => {
    const up = renderWithTheme(<CoachYouPresenter {...props()} />);
    expect(flat(up.getByTestId("coach-you-delta")).color).toBe("#34D399");
    const same = renderWithTheme(
      <CoachYouPresenter
        {...props({
          practice: {
            state: "ok",
            month: "December",
            delta: { text: "Same clients as Nov", tone: "same" },
            cells: [],
          },
        })}
      />,
    );
    expect(flat(same.getByTestId("coach-you-delta")).color).toBe("#8A8A98");
  });

  it("says when the practice is loading, and offers a retry on failure", () => {
    const loading = renderWithTheme(
      <CoachYouPresenter {...props({ practice: { state: "loading" } })} />,
    );
    expect(loading.getByText("Loading your practice…")).toBeTruthy();
    expect(loading.getByText("Your practice")).toBeTruthy();
    const onRetry = jest.fn();
    const failed = renderWithTheme(
      <CoachYouPresenter
        {...props({ practice: { state: "error", onRetry } })}
      />,
    );
    expect(failed.getByText("Couldn't load your practice.")).toBeTruthy();
    fireEvent.press(failed.getByTestId("coach-you-practice-retry"));
    expect(onRetry).toHaveBeenCalled();
  });

  it("shows today's own training with Start and the programme line", () => {
    const p = props();
    const { getByText, getByTestId } = renderWithTheme(
      <CoachYouPresenter {...p} />,
    );
    expect(getByText("Today · 18:00")).toBeTruthy();
    expect(getByText("Upper A")).toBeTruthy();
    expect(getByText("set by you")).toBeTruthy();
    fireEvent.press(getByTestId("coach-you-start"));
    expect(p.onStart).toHaveBeenCalledWith("w1");
    fireEvent.press(getByTestId("coach-you-athlete-mode"));
    expect(p.onOpenAthleteMode).toHaveBeenCalled();
  });

  it("has no Start with nothing booked, or a booking with no workout", () => {
    const none = renderWithTheme(
      <CoachYouPresenter {...props({ session: null, programme: null })} />,
    );
    expect(none.getByText("No training booked")).toBeTruthy();
    expect(none.queryByTestId("coach-you-start")).toBeNull();
    expect(none.queryByTestId("coach-you-programme")).toBeNull();
    const noWorkout = renderWithTheme(
      <CoachYouPresenter
        {...props({
          session: {
            when: "Today · 18:00",
            name: "Your training",
            workoutId: null,
          },
        })}
      />,
    );
    expect(noWorkout.queryByTestId("coach-you-start")).toBeNull();
  });

  it("names another assigner, and none", () => {
    const other = renderWithTheme(
      <CoachYouPresenter
        {...props({ programme: { text: "Lean bulk · week 6", setBy: "Sam" } })}
      />,
    );
    expect(other.getByText("set by Sam")).toBeTruthy();
    const nobody = renderWithTheme(
      <CoachYouPresenter
        {...props({ programme: { text: "Lean bulk · week 6", setBy: null } })}
      />,
    );
    expect(nobody.getByText("Lean bulk · week 6")).toBeTruthy();
    expect(nobody.queryByText("set by Sam")).toBeNull();
  });

  it("shows the last 7 days with units", () => {
    const { getByTestId } = renderWithTheme(<CoachYouPresenter {...props()} />);
    expect(getByTestId("coach-you-week-volume").props.accessibilityLabel).toBe(
      "14.2t Volume",
    );
    expect(getByTestId("coach-you-week-time").props.accessibilityLabel).toBe(
      "3:10h Time",
    );
  });

  it("wires Plan my training and Plan my meals", () => {
    const p = props();
    const { getByTestId } = renderWithTheme(<CoachYouPresenter {...p} />);
    fireEvent.press(getByTestId("coach-you-plan-training"));
    fireEvent.press(getByTestId("coach-you-plan-meals"));
    expect(p.onPlanTraining).toHaveBeenCalled();
    expect(p.onPlanMeals).toHaveBeenCalled();
  });

  it("opens the coach's own meal plan; a plan from their coach is read-only", () => {
    const p = props();
    const mine = renderWithTheme(<CoachYouPresenter {...p} />);
    expect(
      mine.getByText("2,500 kcal · 180 g protein · set by you"),
    ).toBeTruthy();
    fireEvent.press(mine.getByTestId("coach-you-meal-plan"));
    expect(p.onOpenMealPlan).toHaveBeenCalledWith("p1");

    const theirs = renderWithTheme(
      <CoachYouPresenter
        {...props({
          mealPlan: {
            planId: "c1",
            name: "Lean bulk",
            macros: "2,800 kcal · 190 g protein",
            setBy: "Sam",
            editable: false,
          },
        })}
      />,
    );
    expect(
      theirs.getByTestId("coach-you-meal-plan").props.accessibilityRole,
    ).toBeUndefined();
    const none = renderWithTheme(
      <CoachYouPresenter {...props({ mealPlan: null })} />,
    );
    expect(none.queryByTestId("coach-you-meal-plan")).toBeNull();
  });

  it("opens notification settings from Settings", () => {
    const p = props();
    const { getByText, getByTestId } = renderWithTheme(
      <CoachYouPresenter {...p} />,
    );
    expect(getByText("Which client events reach you")).toBeTruthy();
    fireEvent.press(getByTestId("coach-you-notifications"));
    expect(p.onOpenNotifications).toHaveBeenCalled();
  });

  it("hides the header line until the practice read lands", () => {
    const { queryByTestId } = renderWithTheme(
      <CoachYouPresenter {...props({ line: null })} />,
    );
    expect(queryByTestId("coach-you-line")).toBeNull();
  });

  it("paints records gold and tightens a five-cell strip", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <CoachYouPresenter {...props()} />,
    );
    expect(flat(getByText("9")).color).toBe("#F5C518");
    expect(flat(getByTestId("coach-you-practice-training")).paddingLeft).toBe(
      8,
    );
    expect(flat(getByTestId("coach-you-week-volume")).paddingLeft).toBe(14);
  });
});

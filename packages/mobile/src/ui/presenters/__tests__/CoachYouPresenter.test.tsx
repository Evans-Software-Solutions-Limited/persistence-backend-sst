import { StyleSheet } from "react-native";
import {
  fireEvent,
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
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
        },
      ],
    },
    session: { when: "Today · 18:00", name: "Upper A", workoutId: "w1" },
    programme: "Strength block week 3 of 8",
    mealPlan: "Training day plan",
    isRefreshing: false,
    onRefresh: jest.fn(),
    onOpenAthleteMode: jest.fn(),
    onStart: jest.fn(),
    onPlanTraining: jest.fn(),
    onPlanMeals: jest.fn(),
    onOpenNotifications: jest.fn(),
    ...over,
  };
}

const flat = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

describe("CoachYouPresenter (C3)", () => {
  it("draws the profile header with the plan and seats", () => {
    const p = props();
    const { getByText } = renderWithTheme(<CoachYouPresenter {...p} />);
    expect(getByText("Ellie Hart")).toBeTruthy();
    expect(getByText("EH")).toBeTruthy();
    expect(getByText("Coach Pro · 14 of 20 clients")).toBeTruthy();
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
    expect(getByText(/^Your practice\s+December$/)).toBeTruthy();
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

  it("says when the practice is loading, and offers a retry on failure", () => {
    const loading = renderWithTheme(
      <CoachYouPresenter {...props({ practice: { state: "loading" } })} />,
    );
    expect(loading.getByLabelText("Loading your practice")).toBeTruthy();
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

  it("shows today's own training with a play button and the programme week", () => {
    const p = props();
    const v = renderWithTheme(<CoachYouPresenter {...p} />);
    expect(v.getByText("Upper A")).toBeTruthy();
    expect(
      v.getByText("Today · 18:00 · Strength block week 3 of 8"),
    ).toBeTruthy();
    fireEvent.press(v.getByLabelText("Start Upper A"));
    expect(p.onStart).toHaveBeenCalledWith("w1");
    fireEvent.press(v.getByTestId("coach-you-athlete-mode"));
    expect(p.onOpenAthleteMode).toHaveBeenCalled();
    expect(rawTextOutsideText(v)).toEqual([]);
  });

  it("has no Start with nothing booked, or a booking with no workout", () => {
    const none = renderWithTheme(
      <CoachYouPresenter {...props({ session: null, programme: null })} />,
    );
    expect(none.getByText("No training booked")).toBeTruthy();
    expect(none.queryByTestId("coach-you-start")).toBeNull();
    expect(none.getByText("Today")).toBeTruthy();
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

  it("wires Plan my training and Plan my meals", () => {
    const p = props();
    const { getByTestId } = renderWithTheme(<CoachYouPresenter {...p} />);
    fireEvent.press(getByTestId("coach-you-plan-training"));
    fireEvent.press(getByTestId("coach-you-plan-meals"));
    expect(p.onPlanTraining).toHaveBeenCalled();
    expect(p.onPlanMeals).toHaveBeenCalled();
  });

  it("names the meal plan under Plan my meals, when there is one", () => {
    const some = renderWithTheme(<CoachYouPresenter {...props()} />);
    expect(some.getByText("Training day plan")).toBeTruthy();
    some.unmount();
    const none = renderWithTheme(
      <CoachYouPresenter {...props({ mealPlan: null })} />,
    );
    expect(none.getByLabelText("Plan my meals")).toBeTruthy();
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
});

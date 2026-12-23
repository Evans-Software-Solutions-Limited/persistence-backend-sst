import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { TrainOverviewPresenter } from "@/ui/presenters/TrainOverviewPresenter";
import { Text } from "react-native";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { HabitConfig } from "@/domain/models/habit-config";
import { goalDateLabel, goalProgress } from "@/ui/presenters/plan/PlanGoal";
import { habitTargetLabel } from "@/ui/presenters/plan/PlanHabits";

const PROGRAMME: ActiveProgramme = {
  assignmentId: "pa-1",
  programId: "p-1",
  name: "Strength Foundations",
  week: 4,
  totalWeeks: 12,
  endDate: "2026-08-01",
  startDate: "2026-05-01",
  assignedByName: "Coach Jane",
};

const ENABLED_HABITS: HabitConfig[] = [
  {
    category: "water",
    enabled: true,
    goalId: "g1",
    assignedByCoach: true,
    assignedByName: "Coach Jane",
    locked: false,
    targetValue: 2.5,
    unit: "l",
    period: "daily",
    completionRule: "value_gte",
    daysPerWeek: 5,
    tolerancePct: null,
    pending: null,
  },
  {
    category: "gym",
    enabled: true,
    goalId: "g2",
    assignedByCoach: false,
    assignedByName: null,
    locked: false,
    targetValue: 4,
    unit: "×",
    period: "weekly",
    completionRule: "count",
    daysPerWeek: null,
    tolerancePct: null,
    pending: null,
  },
];

function baseProps() {
  return {
    activeProgramme: null,
    todaysTraining: [],
    isRefreshing: false,
    onRefresh: jest.fn(),
    onOpenWorkout: jest.fn(),
    onOpenProgramme: jest.fn(),
    todayISO: "2026-07-09",
  };
}

describe("<TrainOverviewPresenter>", () => {
  it("PER-242: inside a coach's page it adds no scroll area of its own", () => {
    const refreshable = (embedded: boolean) => {
      const view = renderWithTheme(
        <TrainOverviewPresenter {...baseProps()} embedded={embedded} />,
      );
      expect(view.getByTestId("train-overview")).toBeTruthy();
      return view.queryByTestId("train-overview-scroll") !== null;
    };
    expect(refreshable(false)).toBe(true);
    expect(refreshable(true)).toBe(false);
  });

  it("hides the programme card when there is no active programme", () => {
    const { queryByTestId, getByTestId } = renderWithTheme(
      <TrainOverviewPresenter {...baseProps()} />,
    );
    expect(getByTestId("train-overview-scroll")).toBeTruthy();
    expect(queryByTestId("train-active-programme")).toBeNull();
    // The shared today's-training section renders nothing when empty.
    expect(queryByTestId("train-todays-training")).toBeNull();
  });

  it("shows the programme card with coach attribution", () => {
    const props = baseProps();
    const { getByText, rerender } = renderWithTheme(
      <TrainOverviewPresenter {...props} activeProgramme={PROGRAMME} />,
    );
    expect(
      getByText(
        "Week 4 / 12 · 8 weeks remaining · Assigned by Coach Coach Jane",
      ),
    ).toBeTruthy();
    fireEvent.press(getByText("Strength Foundations"));
    expect(props.onOpenProgramme).toHaveBeenCalledTimes(1);

    const show = (over: Partial<ActiveProgramme>) =>
      rerender(
        <TrainOverviewPresenter
          {...props}
          activeProgramme={{ ...PROGRAMME, assignedByName: null, ...over }}
        />,
      );
    show({ totalWeeks: null });
    expect(getByText("Week 4 · Ongoing")).toBeTruthy();
    show({ week: 11 });
    expect(getByText("Week 11 / 12 · 1 week remaining")).toBeTruthy();
    show({ week: 12 });
    expect(getByText("Week 12 / 12")).toBeTruthy();
  });

  it("shows the targets card with enabled habits as an informative sheet", () => {
    const { getByTestId, getByText, queryByLabelText } = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        habits={ENABLED_HABITS}
        onManageHabits={jest.fn()}
      />,
    );
    // Manage is part of the coach's page only.
    expect(queryByLabelText("Manage habits")).toBeNull();
    expect(getByTestId("train-targets-card")).toBeTruthy();
    expect(getByText(/^Your targets/)).toBeTruthy();
    // Water row
    expect(getByTestId("train-target-water")).toBeTruthy();
    expect(getByText("Water")).toBeTruthy();
    expect(getByText("2.5 L / day")).toBeTruthy();
    // Gym row
    expect(getByTestId("train-target-gym")).toBeTruthy();
    expect(getByText("Gym")).toBeTruthy();
    expect(getByText("4× / week")).toBeTruthy();
  });

  it("more sessions than the target fills the bar and says how many", () => {
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        habits={[ENABLED_HABITS[1]!]}
        habitHits={() => 5}
      />,
    );
    expect(v.getByText("5 of 4 sessions this week")).toBeTruthy();
    expect(v.getAllByTestId("train-target-gym-hit")).toHaveLength(4);
    expect(v.queryByTestId("train-target-gym-open")).toBeNull();
  });

  it("a habit's bar has one segment per target day, filled by the days hit", () => {
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        habits={ENABLED_HABITS}
        habitHits={(h) => (h.category === "water" ? 2 : null)}
      />,
    );
    expect(v.getAllByTestId("train-target-water-hit")).toHaveLength(2);
    expect(v.getAllByTestId("train-target-water-open")).toHaveLength(3);
    expect(v.getByText("2 of 5 days this week")).toBeTruthy();
    expect(
      v.getByLabelText("Water, 2.5 L / day, 2 of 5 days this week"),
    ).toBeTruthy();
    // Gym's days aren't known: its target alone, never "0 of 4".
    expect(v.getByLabelText("Gym, 4× / week")).toBeTruthy();
    expect(v.queryByTestId("train-target-gym-open")).toBeNull();
  });

  it("gym counts sessions and sleep counts nights", () => {
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        habits={[
          ENABLED_HABITS[1]!,
          {
            ...ENABLED_HABITS[0]!,
            category: "sleep",
            targetValue: 8,
            daysPerWeek: null,
          },
        ]}
        habitHits={() => 3}
      />,
    );
    expect(v.getByText("3 of 4 sessions this week")).toBeTruthy();
    expect(
      v.getByLabelText("Gym, 4× / week, 3 of 4 sessions this week"),
    ).toBeTruthy();
    expect(v.getByText("3 of 7 nights this week")).toBeTruthy();
  });

  it("a target of one says session, day or night", () => {
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        habits={[
          { ...ENABLED_HABITS[1]!, targetValue: 1 },
          { ...ENABLED_HABITS[0]!, daysPerWeek: 1 },
          { ...ENABLED_HABITS[0]!, category: "sleep", daysPerWeek: 1 },
        ]}
        habitHits={(h) => (h.category === "gym" ? 1 : 0)}
      />,
    );
    expect(
      v.getByLabelText("Gym, 1× / week, 1 of 1 session this week"),
    ).toBeTruthy();
    expect(v.getByText("0 of 1 day this week")).toBeTruthy();
    expect(v.getByText("0 of 1 night this week")).toBeTruthy();
  });

  it("habitTargetLabel: steps, sleep and calories", () => {
    const label = (category: HabitConfig["category"], targetValue: number) =>
      habitTargetLabel({ ...ENABLED_HABITS[0]!, category, targetValue });
    expect(label("steps", 10000)).toBe("10,000 / day");
    expect(label("sleep", 8)).toBe("8 h / night");
    expect(label("calories", 2400)).toBe("2,400 kcal");
  });

  it("hides the targets card when no habits are enabled", () => {
    const { queryByTestId } = renderWithTheme(
      <TrainOverviewPresenter {...baseProps()} habits={[]} />,
    );
    expect(queryByTestId("train-targets-card")).toBeNull();
  });

  const COACHING = {
    coachName: "Ellie Hart",
    coachRole: "personal_trainer",
    nutritionTarget: null,
    activeGoal: null,
    visibleBriefs: [],
    assignmentLoaded: true,
  };

  it("shows everything the coach has set", () => {
    const onManageHabits = jest.fn();
    const onOpenNutrition = jest.fn();
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        embedded
        habits={[ENABLED_HABITS[0]!]}
        onManageHabits={onManageHabits}
        onOpenNutrition={onOpenNutrition}
        mealPlan={<Text>Training day meals</Text>}
        coaching={{
          ...COACHING,
          coachRole: "physiotherapist",
          nutritionTarget: {
            userId: "u",
            dailyKcal: 2400,
            proteinG: 180,
            carbsG: 250,
            fatG: 70,
            waterCups: 8,
            preset: null,
            setByUserId: "ellie",
            setByName: "Ellie Hart",
            updatedAt: null,
          },
          activeGoal: {
            id: "g",
            title: "Squat 120 kg",
            targetValue: 120,
            currentValue: 100,
            unit: "kg",
            targetDate: null,
          },
          visibleBriefs: [
            {
              id: "b1",
              title: "This block",
              content: "Slow the lowering.",
              createdAt: "2026-12-01",
            },
            { id: "b2", content: "Sleep first.", createdAt: "2026-12-02" },
          ],
        }}
      />,
    );
    // Water was set by another name than this coach's: not "from Ellie".
    expect(v.getByText(/^Your targets/)).toBeTruthy();
    fireEvent.press(v.getByLabelText("Manage habits"));
    expect(onManageHabits).toHaveBeenCalledTimes(1);
    expect(v.getByText("180 g protein · 250 g carbs · 70 g fat")).toBeTruthy();
    fireEvent.press(v.getByText("2,400 kcal a day"));
    expect(onOpenNutrition).toHaveBeenCalledTimes(1);
    expect(v.getByText("Squat 120 kg")).toBeTruthy();
    expect(v.getByText("100 / 120 kg")).toBeTruthy();
    expect(v.getByTestId("train-goal-bar")).toBeTruthy();
    expect(v.getByText("Training day meals")).toBeTruthy();
    for (const id of ["habits", "nutrition", "goal", "briefs"])
      expect(v.queryByTestId(`train-${id}-empty`)).toBeNull();
  });

  it("Notes: the newest first, All lists the rest, a tap opens one in full", () => {
    const long = "Slow the lowering. ".repeat(20).trim();
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        embedded
        coaching={{
          ...COACHING,
          visibleBriefs: [
            {
              id: "b1",
              title: "This block",
              content: long,
              createdAt: "2026-12-01T09:00:00Z",
            },
            {
              id: "b2",
              content: "Sleep first.",
              createdAt: "2026-12-02T09:00:00Z",
            },
          ],
        }}
      />,
    );
    expect(v.getByText(/^Notes from Ellie/)).toBeTruthy();
    expect(v.getByText("2")).toBeTruthy();
    // An untitled note leads with its own words.
    expect(v.getByText("Sleep first.")).toBeTruthy();
    expect(v.getByText("2 Dec")).toBeTruthy();
    expect(v.queryByText("This block")).toBeNull();

    fireEvent.press(v.getByLabelText("All 2 notes"));
    expect(v.queryByLabelText("All 2 notes")).toBeNull();
    const line = () => v.getByText(`${long} · 1 Dec`).props.numberOfLines;
    expect(line()).toBe(2);
    fireEvent.press(v.getByText("This block"));
    expect(line()).toBeUndefined();
    fireEvent.press(v.getByText("This block"));
    expect(line()).toBe(2);
  });

  it("names the habits after the coach only when they set them all", () => {
    const from = (name: string | null): HabitConfig => ({
      ...ENABLED_HABITS[0]!,
      assignedByName: name,
    });
    const show = (habits: HabitConfig[]) => {
      const v = renderWithTheme(
        <TrainOverviewPresenter
          {...baseProps()}
          embedded
          habits={habits}
          coaching={COACHING}
        />,
      );
      const named = v.queryByText(/^Habits from Ellie/) !== null;
      expect(v.queryByText(/^Your targets/) !== null).toBe(!named);
      v.unmount();
      return named;
    };
    expect(show([from("Ellie Hart")])).toBe(true);
    expect(show([from(null)])).toBe(true);
    expect(show([from("Marcus Lee")])).toBe(false);
    // Gym is the athlete's own.
    expect(show([from("Ellie Hart"), ENABLED_HABITS[1]!])).toBe(false);
  });

  it("a goal's date has a year only when it isn't this one", () => {
    const now = new Date(2026, 11, 22);
    expect(goalDateLabel("2026-12-31", now)).toBe("By 31 December");
    expect(goalDateLabel("2027-03-01T00:00:00Z", now)).toBe("By 1 March 2027");
    expect(goalDateLabel(null, now)).toBeNull();
    expect(goalDateLabel("soon", now)).toBeNull();
  });

  it("a goal's bar shows only when it can be worked out", () => {
    const at = (currentValue: number | null, targetValue: number | null) =>
      goalProgress({ currentValue, targetValue });
    expect(at(60, 120)).toBe(0.5);
    expect(at(null, 120)).toBeNull();
    expect(at(60, null)).toBeNull();
    // Coming down to 80 kg from 90 isn't 100% done.
    expect(at(90, 80)).toBeNull();
    expect(at(-1, 80)).toBeNull();
    expect(at(0, 0)).toBeNull();

    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        coaching={{
          ...COACHING,
          activeGoal: {
            id: "g",
            title: "Body weight",
            targetValue: 80,
            currentValue: null,
            unit: null,
            targetDate: null,
          },
        }}
      />,
    );
    expect(v.getByText("Body weight")).toBeTruthy();
    expect(v.queryByTestId("train-goal-numbers")).toBeNull();
    expect(v.queryByTestId("train-goal-bar")).toBeNull();
  });

  it("says what the coach hasn't set yet", () => {
    const v = renderWithTheme(
      <TrainOverviewPresenter {...baseProps()} embedded coaching={COACHING} />,
    );
    for (const id of ["workouts", "habits", "nutrition", "goal", "briefs"])
      expect(v.getByTestId(`train-${id}-empty`)).toBeTruthy();
  });

  it("with no coach, none of the coach's sections show", () => {
    const v = renderWithTheme(<TrainOverviewPresenter {...baseProps()} />);
    for (const id of ["workouts", "habits", "nutrition", "goal", "briefs"])
      expect(v.queryByTestId(`train-${id}-empty`)).toBeNull();
  });
});

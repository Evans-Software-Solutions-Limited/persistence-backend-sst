import { renderWithTheme } from "../../../../__tests__/test-utils";
import { TrainOverviewPresenter } from "@/ui/presenters/TrainOverviewPresenter";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { HabitConfig } from "@/domain/models/habit-config";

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
    const { getByTestId, getByText } = renderWithTheme(
      <TrainOverviewPresenter {...baseProps()} activeProgramme={PROGRAMME} />,
    );
    expect(getByTestId("train-programme-card")).toBeTruthy();
    expect(getByText("Strength Foundations")).toBeTruthy();
  });

  it("shows the targets card with enabled habits as an informative sheet", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <TrainOverviewPresenter {...baseProps()} habits={ENABLED_HABITS} />,
    );
    expect(getByTestId("train-targets-card")).toBeTruthy();
    expect(getByText("Your targets")).toBeTruthy();
    // Water row
    expect(getByTestId("train-target-water")).toBeTruthy();
    expect(getByText("Water")).toBeTruthy();
    expect(getByText("2.5 l")).toBeTruthy();
    expect(getByText("5 days / week")).toBeTruthy();
    // Gym row
    expect(getByTestId("train-target-gym")).toBeTruthy();
    expect(getByText("Gym")).toBeTruthy();
    expect(getByText("4× / week")).toBeTruthy();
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
    const v = renderWithTheme(
      <TrainOverviewPresenter
        {...baseProps()}
        embedded
        habits={ENABLED_HABITS}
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
    expect(v.getByText("Coaching with Ellie Hart")).toBeTruthy();
    expect(v.getByText("Physiotherapist · Your assigned setup")).toBeTruthy();
    expect(v.getByText("2400 kcal")).toBeTruthy();
    expect(v.getByText("180g protein · 250g carbs · 70g fat")).toBeTruthy();
    expect(v.getByText("Squat 120 kg")).toBeTruthy();
    for (const text of ["This block", "Slow the lowering.", "Sleep first."])
      expect(v.getByText(text)).toBeTruthy();
    for (const id of ["habits", "nutrition", "goal", "briefs"])
      expect(v.queryByTestId(`train-${id}-empty`)).toBeNull();
  });

  it("says what the coach hasn't set yet", () => {
    const v = renderWithTheme(
      <TrainOverviewPresenter {...baseProps()} embedded coaching={COACHING} />,
    );
    expect(v.getByText("Coach · Your assigned setup")).toBeTruthy();
    for (const id of ["workouts", "habits", "nutrition", "goal", "briefs"])
      expect(v.getByTestId(`train-${id}-empty`)).toBeTruthy();
  });

  it("with no coach, none of the coach's sections show", () => {
    const v = renderWithTheme(<TrainOverviewPresenter {...baseProps()} />);
    for (const id of ["workouts", "habits", "nutrition", "goal", "briefs"])
      expect(v.queryByTestId(`train-${id}-empty`)).toBeNull();
    expect(v.queryByTestId("train-coach-card")).toBeNull();
  });
});

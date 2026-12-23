import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  ProgrammeInOrderPresenter,
  placeLine,
  weekLabel,
} from "@/ui/presenters/ProgrammeInOrderPresenter";
import { TrainOverviewPresenter } from "@/ui/presenters/TrainOverviewPresenter";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";

const SEQ: ActiveProgramme = {
  assignmentId: "pa-1",
  programId: "p-1",
  name: "Lean bulk",
  week: 2,
  totalWeeks: 12,
  endDate: null,
  startDate: "2026-11-01",
  assignedByName: "Ellie Hart",
  scheduleMode: "sequence",
  nextAssignmentId: "wa-0",
  weekOfProgramme: { week: 6, of: 12 },
};

const row = (i: number, name: string): TodaysTrainingItem => ({
  assignmentId: `wa-${i}`,
  workoutId: `w-${i}`,
  name,
  estimatedDurationMinutes: i === 0 ? 55 : null,
  dueDate: null,
  assignedByType: "personal_trainer",
  sequenceIndex: i,
});

const SIX = [
  row(0, "Upper B"),
  row(1, "Lower B"),
  row(2, "Upper A"),
  row(3, "Lower A"),
  row(4, "Upper B"),
  row(5, "Lower B"),
];

function renderCard(
  over: Partial<Parameters<typeof ProgrammeInOrderPresenter>[0]> = {},
) {
  const onStart = jest.fn();
  const onOpenWorkout = jest.fn();
  const onOpenProgramme = jest.fn();
  const utils = renderWithTheme(
    <ProgrammeInOrderPresenter
      programme={SEQ}
      coachName="Ellie Hart"
      inOrder={SIX}
      onStart={onStart}
      onOpenWorkout={onOpenWorkout}
      onOpenProgramme={onOpenProgramme}
      {...over}
    />,
  );
  return { ...utils, onStart, onOpenWorkout, onOpenProgramme };
}

describe("ProgrammeInOrderPresenter (PER-247, T1)", () => {
  it("names the programme and its week, and leads with Next, with no day or date", () => {
    const v = renderCard();
    expect(v.getByText(/^Lean bulk/)).toBeTruthy();
    expect(v.getByText("week 6 of 12")).toBeTruthy();
    expect(v.getByText("Next · about 55 min")).toBeTruthy();
    expect(v.queryByText(/Tomorrow|Today|Mon|Thu/)).toBeNull();
  });

  it("lists the next three after it, each with its own Start; the row opens the workout", () => {
    const v = renderCard();
    for (const place of ["2nd", "3rd", "4th"])
      expect(v.getByText(place)).toBeTruthy();
    expect(v.getByTestId("train-programme-row-3")).toBeTruthy();
    expect(v.queryByTestId("train-programme-row-4")).toBeNull();
    fireEvent.press(v.getByLabelText("Start Upper B"));
    expect(v.onStart).toHaveBeenLastCalledWith("w-0");
    fireEvent.press(v.getByLabelText("Start Upper A"));
    expect(v.onStart).toHaveBeenLastCalledWith("w-2");
    expect(v.onOpenWorkout).not.toHaveBeenCalled();
    fireEvent.press(v.getByText("Lower A"));
    expect(v.onOpenWorkout).toHaveBeenCalledWith("w-3");
  });

  it("All workouts opens the whole programme", () => {
    const v = renderCard();
    fireEvent.press(v.getByText("All workouts"));
    expect(v.onOpenProgramme).toHaveBeenCalledTimes(1);
  });

  it("adds Next's exercise count once it's read (PER-184), and only Next's", () => {
    const v = renderCard({ nextExerciseCount: 7 });
    expect(v.getByText("Next · 7 exercises · about 55 min")).toBeTruthy();
    expect(v.getByText("2nd")).toBeTruthy();
  });

  it("placeLine: one exercise, no minutes, no count", () => {
    expect(placeLine("Next", { estimatedDurationMinutes: null }, 1)).toBe(
      "Next · 1 exercise",
    );
    expect(placeLine("2nd", { estimatedDurationMinutes: 40 }, null)).toBe(
      "2nd · about 40 min",
    );
    expect(placeLine("Next", { estimatedDurationMinutes: null }, 0)).toBe(
      "Next",
    );
  });

  it("with nothing left to show: done, or back online", () => {
    const done = renderCard({ inOrder: [], allDone: true });
    expect(
      done.getByText("You've done every workout in this programme."),
    ).toBeTruthy();
    done.unmount();
    const offline = renderCard({ inOrder: [] });
    expect(
      offline.getByText(
        "Your next workout shows here when you're back online.",
      ),
    ).toBeTruthy();
  });

  it("weekLabel without an end", () => {
    expect(weekLabel(SEQ)).toBe("week 6 of 12");
    expect(weekLabel({ ...SEQ, weekOfProgramme: { week: 3, of: null } })).toBe(
      "week 3",
    );
  });

  it("without a programme it's named for the coach, with no week or programme link", () => {
    const v = renderCard({ programme: null });
    expect(v.getByText("From Ellie")).toBeTruthy();
    expect(v.queryByText(/^week/)).toBeNull();
    expect(v.queryByText("All workouts")).toBeNull();
    v.unmount();
    expect(
      renderCard({ programme: null, coachName: null }).getByText(
        "Your workouts",
      ),
    ).toBeTruthy();
  });

  it("a nameless row reads Workout", () => {
    const v = renderCard({ inOrder: [{ ...row(0, "x"), name: null }] });
    expect(v.getByText("Workout")).toBeTruthy();
    expect(v.getByLabelText("Start Workout")).toBeTruthy();
  });
});

describe("TrainOverviewPresenter with a programme in order (PER-140)", () => {
  const base = {
    isRefreshing: false,
    onRefresh: jest.fn(),
    onOpenWorkout: jest.fn(),
  };

  it("shows the order card instead of the dated card, and keeps dated rows", () => {
    const dated: TodaysTrainingItem = {
      assignmentId: "d1",
      workoutId: "w-old",
      name: "Old day",
      estimatedDurationMinutes: null,
      dueDate: "2026-11-30",
      assignedByType: "personal_trainer",
    };
    const onStartWorkout = jest.fn();
    const { getByLabelText, getByTestId, getByText, queryByTestId } =
      renderWithTheme(
        <TrainOverviewPresenter
          {...base}
          activeProgramme={SEQ}
          inOrder={SIX}
          todaysTraining={[dated]}
          onStartWorkout={onStartWorkout}
          todayISO="2026-11-30"
          nextExerciseCount={7}
          coaching={{
            coachName: "Ellie Hart",
            coachRole: "personal_trainer",
            nutritionTarget: null,
            activeGoal: null,
            visibleBriefs: [],
            assignmentLoaded: true,
          }}
        />,
      );
    expect(getByTestId("train-programme-order")).toBeTruthy();
    expect(getByText("Next · 7 exercises · about 55 min")).toBeTruthy();
    expect(queryByTestId("train-active-programme")).toBeNull();
    expect(getByTestId("todays-training-w-old")).toBeTruthy();
    expect(queryByTestId("train-workouts-empty")).toBeNull();
    fireEvent.press(getByLabelText("Start Upper B"));
    expect(onStartWorkout).toHaveBeenCalledWith("w-0");
  });

  it("a dated programme keeps the old card, and Start falls back to opening", () => {
    const onOpenWorkout = jest.fn();
    const dated = { ...SEQ, scheduleMode: "dated" as const };
    const { getByLabelText, getByTestId, getByText } = renderWithTheme(
      <TrainOverviewPresenter
        {...base}
        onOpenWorkout={onOpenWorkout}
        activeProgramme={dated}
        inOrder={[row(0, "Other plan")]}
        todaysTraining={[]}
      />,
    );
    expect(getByTestId("train-active-programme")).toBeTruthy();
    expect(
      getByText(
        "Week 2 / 12 · 10 weeks remaining · Assigned by Coach Ellie Hart",
      ),
    ).toBeTruthy();
    fireEvent.press(getByLabelText("Start Other plan"));
    expect(onOpenWorkout).toHaveBeenCalledWith("w-0");
  });
});

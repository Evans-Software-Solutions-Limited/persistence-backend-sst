import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  ProgrammeInOrderPresenter,
  nextLine,
  programmeHeading,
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

describe("ProgrammeInOrderPresenter (C2f)", () => {
  it("leads with Next and its Start, with no day or date", () => {
    const { getByTestId, getByText, onStart, queryByText } = renderCard();
    expect(getByTestId("train-programme-heading").props.children).toBe(
      "From Ellie · Lean bulk · week 6 of 12",
    );
    // C2f's day line, with Next in place of "Tomorrow" (PER-184).
    expect(getByText("Next · about 55 min")).toBeTruthy();
    fireEvent.press(getByTestId("train-programme-start"));
    expect(onStart).toHaveBeenCalledWith("w-0");
    expect(getByText("Start Upper B")).toBeTruthy();
    expect(queryByText(/Tomorrow|Today|Mon|Thu/)).toBeNull();
  });

  it("adds Next's exercise count once it's read, as C2f's day line does (PER-184)", () => {
    const { getByTestId } = renderCard({ nextExerciseCount: 7 });
    expect(getByTestId("train-programme-next-line").props.children).toBe(
      "Next · 7 exercises · about 55 min",
    );
  });

  it("nextLine: one exercise, no minutes, no count", () => {
    expect(nextLine({ estimatedDurationMinutes: null }, 1)).toBe(
      "Next · 1 exercise",
    );
    expect(nextLine({ estimatedDurationMinutes: 40 }, null)).toBe(
      "Next · about 40 min",
    );
    expect(nextLine({ estimatedDurationMinutes: null }, 0)).toBe("Next");
  });

  it("lists the next three in order, then how many more", () => {
    const { getByTestId, onOpenWorkout, onOpenProgramme } = renderCard();
    expect(getByTestId("train-programme-then-1")).toBeTruthy();
    expect(getByTestId("train-programme-then-3")).toBeTruthy();
    expect(() => getByTestId("train-programme-then-4")).toThrow();
    expect(getByTestId("train-programme-more").props.children).toBe(
      "+2 more after these",
    );
    fireEvent.press(getByTestId("train-programme-then-2"));
    expect(onOpenWorkout).toHaveBeenCalledWith("w-2");
    fireEvent.press(getByTestId("train-programme-open"));
    expect(onOpenProgramme).toHaveBeenCalled();
  });

  it("with nothing left to show: done, or back online", () => {
    const done = renderCard({
      inOrder: [],
      programme: { ...SEQ, nextAssignmentId: null },
    });
    expect(done.getByTestId("train-programme-empty").props.children).toMatch(
      /done every workout/,
    );
    done.unmount();
    const offline = renderCard({ inOrder: [] });
    expect(offline.getByTestId("train-programme-empty").props.children).toMatch(
      /back online/,
    );
  });

  it("programmeHeading without a coach or programme", () => {
    expect(programmeHeading(SEQ, null)).toBe("Lean bulk · week 6 of 12");
    expect(
      programmeHeading(
        { ...SEQ, weekOfProgramme: { week: 3, of: null } },
        null,
      ),
    ).toBe("Lean bulk · week 3");
    expect(programmeHeading(null, "Ellie Hart")).toBe("From Ellie");
  });

  it("a short list has no 'more' line and a nameless row reads Workout", () => {
    const { queryByTestId, getAllByText } = renderCard({
      inOrder: [
        { ...row(0, "x"), name: null },
        { ...row(1, "y"), name: null },
      ],
      onOpenProgramme: undefined,
    });
    expect(queryByTestId("train-programme-more")).toBeNull();
    expect(queryByTestId("train-programme-open")).toBeNull();
    expect(getAllByText("Workout").length).toBeGreaterThan(0);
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
    const { getByTestId, queryByTestId } = renderWithTheme(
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
    expect(getByTestId("train-programme-next-line").props.children).toBe(
      "Next · 7 exercises · about 55 min",
    );
    expect(queryByTestId("train-active-programme")).toBeNull();
    expect(getByTestId("todays-training-w-old")).toBeTruthy();
    expect(queryByTestId("train-workouts-empty")).toBeNull();
    fireEvent.press(getByTestId("train-programme-start"));
    expect(onStartWorkout).toHaveBeenCalledWith("w-0");
  });

  it("a dated programme keeps the old card, and Start falls back to opening", () => {
    const onOpenWorkout = jest.fn();
    const dated = { ...SEQ, scheduleMode: "dated" as const };
    const { getByTestId } = renderWithTheme(
      <TrainOverviewPresenter
        {...base}
        onOpenWorkout={onOpenWorkout}
        activeProgramme={dated}
        inOrder={[row(0, "Other plan")]}
        todaysTraining={[]}
      />,
    );
    expect(getByTestId("train-active-programme")).toBeTruthy();
    fireEvent.press(getByTestId("train-programme-start"));
    expect(onOpenWorkout).toHaveBeenCalledWith("w-0");
  });
});

import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { ClientProgrammesPresenter } from "@/ui/presenters/coach/ClientProgrammesPresenter";
import type { ClientProgramme } from "@/domain/services/coachClientProgrammes.service";
import type { CoachClientAssignment } from "@/domain/ports/api.port";

const LEAN: ClientProgramme = {
  programmeId: "p-lean",
  assignmentId: "pa-1",
  name: "Lean bulk",
  line: "Week 6 of 12 · 4 a week · 4 workouts",
  sequence: true,
  nextWorkoutId: "w-ub",
  workouts: [
    {
      key: "pw-1",
      workoutId: "w-ua",
      name: "Upper A",
      estimatedDurationMinutes: 50,
      exerciseCount: 6,
      state: "done",
      slot: "pa-1:20",
      ownVersion: false,
      doneAt: null,
    },
    {
      key: "pw-2",
      workoutId: "w-la",
      name: "Lower A",
      estimatedDurationMinutes: 60,
      exerciseCount: 7,
      state: "done",
      slot: "pa-1:21",
      ownVersion: false,
      doneAt: null,
    },
    {
      key: "pw-3",
      workoutId: "w-ub",
      name: "Upper B",
      estimatedDurationMinutes: 55,
      exerciseCount: 7,
      state: "next",
      slot: "pa-1:22",
      ownVersion: false,
      doneAt: null,
    },
    {
      key: "pw-4",
      workoutId: "w-lb",
      name: "Lower B",
      estimatedDurationMinutes: null,
      exerciseCount: null,
      state: "later",
      slot: "pa-1:23",
      ownVersion: false,
      doneAt: null,
    },
  ],
};

const MOBILITY: ClientProgramme = {
  ...LEAN,
  programmeId: "p-mob",
  assignmentId: "pa-2",
  name: "Mobility",
  line: "Week 2 of 4 · 7 a week · 3 workouts",
  workouts: [
    {
      key: "pw-9",
      workoutId: "w-hips",
      name: "Hips and ankles",
      estimatedDurationMinutes: 10,
      exerciseCount: 5,
      state: "next",
      slot: "pa-2:0",
      ownVersion: false,
      doneAt: null,
    },
  ],
};

const CORE: CoachClientAssignment = {
  assignmentId: "wa-core",
  workoutId: "w-core",
  name: "Core finisher",
  estimatedDurationMinutes: 12,
  dueDate: null,
  status: "assigned",
  isProgrammeOccurrence: false,
  occurrenceIndex: null,
  isSwapped: false,
};

function renderIt(
  over: Partial<Parameters<typeof ClientProgrammesPresenter>[0]> = {},
) {
  const handlers = {
    onAssignProgramme: jest.fn(),
    onAssignWorkout: jest.fn(),
    onStartSession: jest.fn(),
    onRetry: jest.fn(),
    onOpenWorkout: jest.fn(),
  };
  const utils = renderWithTheme(
    <ClientProgrammesPresenter
      status="ready"
      programmes={[LEAN, MOBILITY]}
      singles={[CORE]}
      versionLabel="Sam’s version"
      fallbackLine="Lean bulk · week 6 of 12"
      {...handlers}
      {...over}
    />,
  );
  return { ...utils, ...handlers };
}

describe("ClientProgrammesPresenter (C3.1b)", () => {
  it("opens the first programme with its workouts in order and Next", () => {
    const { getByTestId, getByText, queryByTestId } = renderIt();
    expect(getByTestId("client-programmes-count").props.children).toBe(
      "Assigned · 2 programmes, 1 workout",
    );
    expect(getByText("Week 6 of 12 · 4 a week · 4 workouts")).toBeTruthy();
    expect(getByTestId("client-programme-workout-pw-1")).toBeTruthy();
    // PER-262 (C14a): the exercises, then where it is in the round.
    expect(getByText("6 exercises · Done")).toBeTruthy();
    expect(getByText("7 exercises · Next")).toBeTruthy();
    expect(
      getByTestId("client-programme-workout-pw-1-status").props.children,
    ).toBe("Done");
    expect(
      getByTestId("client-programme-workout-pw-3-status").props.children,
    ).toBe("Next");
    // A later workout with nothing to say has no line.
    expect(queryByTestId("client-programme-workout-pw-4-meta")).toBeNull();
    // The second programme starts closed.
    expect(queryByTestId("client-programme-workout-pw-9")).toBeNull();
    fireEvent.press(getByTestId("client-programme-pa-2-toggle"));
    expect(getByTestId("client-programme-workout-pw-9")).toBeTruthy();
    fireEvent.press(getByTestId("client-programme-pa-1-toggle"));
    expect(queryByTestId("client-programme-workout-pw-1")).toBeNull();
  });

  it("PER-191: a done workout whose session set a record reads Done · record in gold", () => {
    const { getByTestId } = renderIt({
      // Lower A's slot this round; Upper A's record was last round's.
      recordSlots: new Set(["pa-1:21", "pa-1:16"]),
    });
    const record = getByTestId("client-programme-workout-pw-2-status");
    expect(record.props.children).toBe("Done · record");
    expect(
      getByTestId("client-programme-workout-pw-1-status").props.children,
    ).toBe("Done");
    // Next never takes the record tag.
    expect(
      getByTestId("client-programme-workout-pw-3-status").props.children,
    ).toBe("Next");
  });

  it("Start session on a programme workout and on a single workout", () => {
    const { getByTestId, onStartSession, getByText } = renderIt();
    fireEvent.press(getByTestId("client-programme-workout-pw-3-start"));
    expect(onStartSession).toHaveBeenLastCalledWith("w-ub");
    expect(getByText("Single workout · Any time")).toBeTruthy();
    fireEvent.press(getByTestId("client-single-wa-core-start"));
    expect(onStartSession).toHaveBeenLastCalledWith("w-core");
  });

  it("PER-262: a workout opens to change it, marked when it's the client's own", () => {
    const [first, ...rest] = LEAN.workouts;
    const lean = {
      ...LEAN,
      workouts: [{ ...first!, ownVersion: true }, ...rest],
    };
    const { getByTestId, queryByTestId, onOpenWorkout } = renderIt({
      programmes: [lean],
    });
    const open = getByTestId("client-programme-workout-pw-1-open");
    expect(open.props.accessibilityLabel).toBe(
      `${first!.name}, Sam’s version, 6 exercises · Done`,
    );
    fireEvent.press(open);
    expect(onOpenWorkout.mock.calls[0]![0]).toMatchObject({
      workoutId: first!.workoutId,
      name: first!.name,
    });
    expect(getByTestId("client-programme-workout-pw-1-version")).toBeTruthy();
    expect(queryByTestId("client-programme-workout-pw-3-version")).toBeNull();
    fireEvent.press(getByTestId("client-single-wa-core-open"));
    expect(onOpenWorkout).toHaveBeenLastCalledWith({
      workoutId: "w-core",
      name: "Core finisher",
    });
  });

  it("PER-262: the hero starts its own programme's Next; other rows keep Start session", () => {
    const { queryByTestId, getByTestId } = renderIt({
      hero: <></>,
      heroAssignmentId: "pa-1",
    });
    expect(queryByTestId("client-programme-workout-pw-3-start")).toBeNull();
    fireEvent.press(getByTestId("client-programme-pa-2-toggle"));
    expect(getByTestId("client-programme-workout-pw-9-start")).toBeTruthy();
    expect(getByTestId("client-single-wa-core-start")).toBeTruthy();
  });

  it("PER-190: Swap on a single workout; none without the action", () => {
    const onSwap = jest.fn();
    const { getByTestId, queryByTestId } = renderIt({ onSwap });
    const swap = getByTestId("client-single-wa-core-swap");
    expect(swap.props.accessibilityLabel).toBe("Swap Core finisher");
    fireEvent.press(swap);
    expect(onSwap).toHaveBeenCalledWith(CORE);
    // Programme workouts move with the programme: no Swap.
    expect(queryByTestId("client-programme-workout-pw-3-swap")).toBeNull();
    const without = renderIt();
    expect(without.queryByTestId("client-single-wa-core-swap")).toBeNull();
  });

  it("+ Assign opens the programme and the workout sheets", () => {
    const { getByTestId, onAssignProgramme, onAssignWorkout } = renderIt();
    fireEvent.press(getByTestId("client-programmes-assign"));
    expect(onAssignProgramme).toHaveBeenCalled();
    fireEvent.press(getByTestId("client-single-workouts-assign"));
    expect(onAssignWorkout).toHaveBeenCalled();
  });

  it("empty, loading and error states", () => {
    const empty = renderIt({ programmes: [], singles: [] });
    expect(empty.getByTestId("client-programmes-empty")).toBeTruthy();
    expect(empty.getByText("No single workouts.")).toBeTruthy();
    empty.unmount();

    const loading = renderIt({ status: "loading" });
    expect(loading.getByText("Loading programmes…")).toBeTruthy();
    expect(loading.queryByTestId("client-programmes-count")).toBeNull();
    loading.unmount();

    const error = renderIt({ status: "error" });
    expect(error.getByText("Lean bulk · week 6 of 12")).toBeTruthy();
    fireEvent.press(error.getByTestId("client-programmes-retry"));
    expect(error.onRetry).toHaveBeenCalled();
  });

  it("a nameless single workout reads Workout", () => {
    const { getByText } = renderIt({ singles: [{ ...CORE, name: null }] });
    expect(getByText("Workout")).toBeTruthy();
  });
});

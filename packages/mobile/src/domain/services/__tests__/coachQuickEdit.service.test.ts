import type { ProgramDetail } from "@/domain/models/program";
import type { WorkoutExercise } from "@/domain/models/workout";
import {
  firstName,
  heroLine,
  nextSession,
  restLabel,
  toExerciseInput,
  workoutLine,
  type NextSession,
} from "@/domain/services/coachQuickEdit.service";

const assignment = (
  over: Partial<ProgramDetail["assignments"][number]> = {},
): ProgramDetail["assignments"][number] => ({
  id: "pa-1",
  clientId: "c-sam",
  clientName: "Sam Patel",
  clientInitials: "SP",
  avatarUrl: null,
  startDate: "2026-11-01",
  endDate: null,
  status: "started",
  currentWeek: 3,
  scheduleMode: "sequence",
  nextAssignmentId: "wa-22",
  weekOfProgramme: { week: 6, of: 12 },
  next: { workoutId: "w-ub", workoutName: "Upper B", number: 22, of: 48 },
  ...over,
});

const programme = (
  over: Partial<ProgramDetail> = {},
  assignments = [assignment()],
): ProgramDetail => ({
  id: "p-lean",
  name: "Lean bulk",
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 4,
  activeClientCount: 5,
  createdAt: null,
  updatedAt: null,
  workouts: [
    {
      id: "pw-3",
      workoutId: "w-la",
      position: 2,
      name: "Lower A",
      estimatedDurationMinutes: 50,
    },
    {
      id: "pw-1",
      workoutId: "w-ua",
      position: 0,
      name: "Upper A",
      estimatedDurationMinutes: 50,
    },
    {
      id: "pw-2",
      workoutId: "w-ub",
      position: 1,
      name: "Upper B",
      estimatedDurationMinutes: 55,
    },
    {
      id: "pw-4",
      workoutId: "w-lb",
      position: 3,
      name: "Lower B",
      estimatedDurationMinutes: 50,
    },
  ],
  assignments,
  ...over,
});

const NEXT: NextSession = {
  programmeId: "p-lean",
  programmeName: "Lean bulk",
  programmeAssignmentId: "pa-1",
  nextAssignmentId: "wa-22",
  workoutId: "w-ub",
  workoutName: "Upper B",
  onProgrammeWorkout: true,
  number: 22,
  of: 48,
  week: 6,
  weeksOf: 12,
  activeClients: 5,
};

const we = (over: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: "we-1",
  exerciseId: "ex-bench",
  sortOrder: 0,
  supersetGroup: null,
  targetSets: 4,
  targetRepsMin: 5,
  targetRepsMax: 8,
  targetDurationSeconds: null,
  restSeconds: 150,
  notes: null,
  setTargets: [{ reps: 8 }, { reps: 6 }, { reps: 6 }, { reps: 5 }],
  exercise: null,
  ...over,
});

describe("nextSession", () => {
  it("reads Next, whether it's on one of the programme's own workouts, and the week", () => {
    expect(nextSession([programme()], "c-sam")).toEqual(NEXT);
  });

  it("knows when Next has been moved onto a client-only copy", () => {
    const moved = assignment({
      next: { workoutId: "w-copy", workoutName: "Upper B", number: 22, of: 48 },
    });
    expect(nextSession([programme({}, [moved])], "c-sam")).toMatchObject({
      workoutId: "w-copy",
      onProgrammeWorkout: false,
    });
  });

  it("doesn't guess Next's workout from the programme's list today", () => {
    // The programme's list changed after the client's workouts were made:
    // at Next's number (22 → place 1 of 4) the list now holds "w-new-b",
    // but Next was built on Upper B, still one of the programme's workouts.
    const changed = programme({
      workouts: [
        {
          id: "pw-1",
          workoutId: "w-ua",
          position: 0,
          name: "Upper A",
          estimatedDurationMinutes: 50,
        },
        {
          id: "pw-2",
          workoutId: "w-new-b",
          position: 1,
          name: "Push",
          estimatedDurationMinutes: 45,
        },
        {
          id: "pw-3",
          workoutId: "w-ub",
          position: 2,
          name: "Upper B",
          estimatedDurationMinutes: 55,
        },
        {
          id: "pw-4",
          workoutId: "w-lb",
          position: 3,
          name: "Lower B",
          estimatedDurationMinutes: 50,
        },
      ],
    });
    const next = nextSession([changed], "c-sam")!;
    expect(next).toMatchObject({ workoutId: "w-ub", onProgrammeWorkout: true });
    // Nothing about the slot today is carried: the server works out which
    // workouts move from Next's own row.
    expect(Object.values(next)).not.toContain("w-new-b");
  });

  it("skips dated, finished, other clients' and ended programmes; takes the first with a Next", () => {
    const dated = programme({ id: "p-dated" }, [
      assignment({ scheduleMode: "dated", next: null, nextAssignmentId: null }),
    ]);
    const done = programme({ id: "p-done" }, [
      assignment({ next: null, nextAssignmentId: null }),
    ]);
    const other = programme({ id: "p-other" }, [
      assignment({ clientId: "c-tom" }),
    ]);
    const ended = programme({ id: "p-ended" }, [
      assignment({ status: "completed" }),
    ]);
    const second = programme({ id: "p-second", name: "Mobility" });
    expect(
      nextSession([dated, done, other, ended, second], "c-sam"),
    ).toMatchObject({ programmeId: "p-second", programmeName: "Mobility" });
    expect(nextSession([dated, done, other, ended], "c-sam")).toBeNull();
  });

  it("falls back to the calendar week, and copes with a programme with no workouts", () => {
    const old = assignment({ weekOfProgramme: undefined, currentWeek: 3 });
    expect(
      nextSession([programme({ workouts: [] }, [old])], "c-sam"),
    ).toMatchObject({ week: 3, weeksOf: 12, onProgrammeWorkout: false });
  });
});

describe("lines", () => {
  it("hero line, with and without the exercise count", () => {
    expect(heroLine(NEXT, 7)).toBe("Lean bulk · week 6 · 7 exercises");
    expect(heroLine(NEXT, 1)).toBe("Lean bulk · week 6 · 1 exercise");
    expect(heroLine(NEXT, null)).toBe("Lean bulk · week 6");
  });

  it("the workout's line leaves out what isn't known", () => {
    expect(workoutLine("Lean bulk", 6, 7)).toBe(
      "Lean bulk · week 6 · 7 exercises",
    );
    expect(workoutLine("Lean bulk", null, 1)).toBe("Lean bulk · 1 exercise");
    expect(workoutLine(null, 6, 2)).toBe("2 exercises");
  });

  it("first names and rest labels", () => {
    expect(firstName("Sam Patel")).toBe("Sam");
    expect(firstName("  ")).toBeNull();
    expect(firstName(null)).toBeNull();
    expect(restLabel(150)).toBe("2:30");
    expect(restLabel(65)).toBe("1:05");
  });
});

describe("the exercise as it is sent", () => {
  it("toExerciseInput keeps every target, and per-set reps only when there are some", () => {
    expect(toExerciseInput(we())).toEqual({
      exerciseId: "ex-bench",
      sortOrder: 0,
      supersetGroup: null,
      targetSets: 4,
      targetRepsMin: 5,
      targetRepsMax: 8,
      targetDurationSeconds: null,
      restSeconds: 150,
      notes: null,
      // `repsMax` always sent, so the server knows ranges are understood.
      setTargets: [
        { reps: 8, repsMax: 8 },
        { reps: 6, repsMax: 6 },
        { reps: 6, repsMax: 6 },
        { reps: 5, repsMax: 5 },
      ],
    });
    expect(toExerciseInput(we({ setTargets: undefined }))).not.toHaveProperty(
      "setTargets",
    );
    // A per-set range rides along unchanged.
    expect(
      toExerciseInput(we({ setTargets: [{ reps: 8, repsMax: 10 }] }))
        .setTargets,
    ).toEqual([{ reps: 8, repsMax: 10 }]);
  });
});

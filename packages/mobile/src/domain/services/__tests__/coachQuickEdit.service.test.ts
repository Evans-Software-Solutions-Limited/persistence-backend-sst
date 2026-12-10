import type { ProgramDetail } from "@/domain/models/program";
import type { Workout, WorkoutExercise } from "@/domain/models/workout";
import {
  addSet,
  applyOptions,
  copyInput,
  editedExercises,
  firstName,
  heroLine,
  nextSession,
  quickEditErrorCode,
  quickEditErrorCopy,
  quickEditLine,
  restNotice,
  restLabel,
  sameRepsForAll,
  setReps,
  setsLine,
  stepReps,
  toExerciseInput,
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

  it("Quick edit line adds the duration when there is one", () => {
    const w = { exercises: [we(), we()], estimatedDurationMinutes: 55 };
    expect(quickEditLine(NEXT, w)).toBe(
      "Lean bulk · week 6 · 2 exercises · ~55 min",
    );
    expect(quickEditLine(NEXT, { ...w, estimatedDurationMinutes: 0 })).toBe(
      "Lean bulk · week 6 · 2 exercises",
    );
  });

  it("first names and rest labels", () => {
    expect(firstName("Sam Patel")).toBe("Sam");
    expect(firstName("  ")).toBeNull();
    expect(firstName(null)).toBeNull();
    expect(restLabel(150)).toBe("2:30");
    expect(restLabel(65)).toBe("1:05");
  });

  it("sets line: per-set reps, a uniform set, a range, a timed one, no rest", () => {
    expect(setsLine(we())).toBe("4 sets · 8, 6, 6, 5 reps · 2:30 rest");
    expect(
      setsLine(
        we({
          setTargets: undefined,
          targetSets: 3,
          targetRepsMin: 10,
          targetRepsMax: 10,
        }),
      ),
    ).toBe("3 sets · 10, 10, 10 reps · 2:30 rest");
    expect(
      setsLine(
        we({
          setTargets: undefined,
          targetSets: 3,
          targetRepsMin: 8,
          targetRepsMax: 12,
          restSeconds: null,
        }),
      ),
    ).toBe("3 sets · 8–12 reps");
    expect(
      setsLine(
        we({
          setTargets: [],
          targetSets: 1,
          targetRepsMin: 1,
          targetRepsMax: 1,
          targetDurationSeconds: 45,
          restSeconds: 0,
        }),
      ),
    ).toBe("1 set · 45s");
  });
});

describe("reps editing", () => {
  it("reps per set from per-set rows, else the old count × lowest reps", () => {
    expect(setReps(we())).toEqual([8, 6, 6, 5]);
    expect(
      setReps(we({ setTargets: undefined, targetSets: 3, targetRepsMin: 8 })),
    ).toEqual([8, 8, 8]);
    expect(
      setReps(
        we({ setTargets: undefined, targetSets: null, targetRepsMin: 0 }),
      ),
    ).toEqual([1]);
    expect(setReps(we({ setTargets: undefined, targetSets: 40 }))).toHaveLength(
      20,
    );
  });

  it("steppers stay within 1–100; Add set repeats the last; Same reps copies set 1", () => {
    expect(stepReps(8, 1)).toBe(9);
    expect(stepReps(1, -1)).toBe(1);
    expect(stepReps(100, 1)).toBe(100);
    expect(addSet([8, 6])).toEqual([8, 6, 6]);
    expect(addSet([])).toEqual([10]);
    expect(addSet(Array.from({ length: 20 }, () => 5))).toHaveLength(20);
    expect(sameRepsForAll([8, 6, 5])).toEqual([8, 8, 8]);
    expect(sameRepsForAll([])).toEqual([]);
  });
});

describe("edit bodies", () => {
  const workout: Pick<Workout, "exercises" | "name" | "description"> = {
    name: "Upper B",
    description: "Push and pull",
    exercises: [
      we({
        id: "we-2",
        exerciseId: "ex-row",
        sortOrder: 1,
        setTargets: undefined,
        targetSets: 4,
        targetRepsMin: 8,
        targetRepsMax: 10,
        restSeconds: 90,
      }),
      we(),
    ],
  };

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

  it("an edit keeps the range on each set whose reps the coach left alone", () => {
    const ranged = {
      exercises: [
        we({
          setTargets: [
            { reps: 8, repsMax: 10 },
            { reps: 8, repsMax: 10 },
            { reps: 6 },
          ],
        }),
      ],
    };
    const out = editedExercises(ranged, {
      index: 0,
      exerciseId: "ex-bench",
      reps: [8, 7, 6, 6],
    });
    expect(out[0]).toMatchObject({
      targetSets: 4,
      targetRepsMin: 6,
      targetRepsMax: 10,
      setTargets: [
        { reps: 8, repsMax: 10 },
        { reps: 7, repsMax: 7 },
        { reps: 6, repsMax: 6 },
        { reps: 6, repsMax: 6 },
      ],
    });
    // A swap to another exercise starts from exact reps.
    expect(
      editedExercises(ranged, {
        index: 0,
        exerciseId: "ex-db-bench",
        reps: [8],
      })[0]!.setTargets,
    ).toEqual([{ reps: 8, repsMax: 8 }]);
    expect(setsLine(ranged.exercises[0]!)).toBe(
      "3 sets · 8–10, 8–10, 6 reps · 2:30 rest",
    );
  });

  it("changes one exercise (in programme order) and leaves the rest as they were", () => {
    const out = editedExercises(workout, {
      index: 0,
      exerciseId: "ex-db-bench",
      reps: [10, 8, 8],
    });
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      exerciseId: "ex-db-bench",
      sortOrder: 0,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
      restSeconds: 150,
      targetDurationSeconds: null,
      setTargets: [
        { reps: 10, repsMax: 10 },
        { reps: 8, repsMax: 8 },
        { reps: 8, repsMax: 8 },
      ],
    });
    expect(out[1]).toEqual(toExerciseInput(workout.exercises[0]!));
  });

  it("adds a new exercise at the end", () => {
    const out = editedExercises(workout, {
      index: null,
      exerciseId: "ex-curl",
      reps: [12, 12],
    });
    expect(out).toHaveLength(3);
    expect(out[2]).toEqual({
      exerciseId: "ex-curl",
      sortOrder: 2,
      supersetGroup: null,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
      targetSets: 2,
      targetRepsMin: 12,
      targetRepsMax: 12,
      setTargets: [
        { reps: 12, repsMax: 12 },
        { reps: 12, repsMax: 12 },
      ],
    });
    expect(
      editedExercises(
        { exercises: [] },
        { index: null, exerciseId: "ex-1", reps: [5] },
      )[0],
    ).toMatchObject({ sortOrder: 0 });
  });

  it("the copy is private and kept out of the coach's own Library", () => {
    expect(copyInput(workout, [])).toEqual({
      name: "Upper B",
      description: "Push and pull",
      visibility: "private",
      showInOwnerLibrary: false,
      exercises: [],
    });
  });
});

describe("Apply to", () => {
  it("the three options, with no dates", () => {
    expect(applyOptions(NEXT, "Sam Patel")).toEqual([
      {
        scope: "session",
        title: "This session only",
        detail: "Workout 22 of 48",
        enabled: true,
      },
      {
        scope: "rest",
        title: "Rest of Sam’s programme",
        detail: "Weeks 6–12 · Sam only",
        enabled: true,
      },
      {
        scope: "library",
        title: "The programme in your Library",
        detail: "5 clients use it · they get it from their next workout",
        enabled: true,
      },
    ]);
  });

  it("ongoing and last-week programmes, one client, no name", () => {
    const ongoing = applyOptions(
      { ...NEXT, of: null, weeksOf: null, activeClients: 1 },
      null,
    );
    expect(ongoing[0]!.detail).toBe("Workout 22");
    expect(ongoing[1]).toMatchObject({
      title: "Rest of their programme",
      detail: "From week 6 · This client only",
    });
    expect(ongoing[2]!.detail).toBe(
      "1 client uses it · they get it from their next workout",
    );
    expect(applyOptions({ ...NEXT, week: 12 }, "Sam")[1]!.detail).toBe(
      "Week 12 · Sam only",
    );
  });

  it("the Library can't be changed from a client's own version", () => {
    const own = applyOptions(
      { ...NEXT, workoutId: "w-copy", onProgrammeWorkout: false },
      "Sam",
    );
    expect(own[2]).toMatchObject({
      enabled: false,
      detail: "Sam has their own version of this workout",
    });
    expect(
      applyOptions({ ...NEXT, onProgrammeWorkout: false }, null)[2],
    ).toMatchObject({
      enabled: false,
      detail: "This client has their own version of this workout",
    });
  });

  it("what a Rest save left alone is said plainly; nothing when it all applied", () => {
    const none = { nextKept: false, keptDifferent: 0 };
    expect(restNotice("Sam Patel", none)).toBeNull();
    expect(restNotice("Sam Patel", { ...none, nextKept: true })).toBe(
      "Saved for the rest of Sam’s programme. Sam has already started this session, so it keeps its current version.",
    );
    expect(restNotice(null, { ...none, nextKept: true })).toBe(
      "Saved for the rest of their programme. They've already started this session, so it keeps its current version.",
    );
    expect(restNotice("Sam Patel", { ...none, keptDifferent: 3 })).toBe(
      "Saved. 3 later sessions in Sam’s programme use a different version, so they weren't changed.",
    );
    expect(restNotice(null, { ...none, keptDifferent: 1 })).toBe(
      "Saved. 1 later session in their programme uses a different version, so it wasn't changed.",
    );
    expect(restNotice("Sam", { nextKept: true, keptDifferent: 2 })).toBe(
      "Saved for the rest of Sam’s programme. Sam has already started this session, so it keeps its current version, and 2 later sessions use a different version, so they weren't changed.",
    );
    expect(restNotice(null, { nextKept: true, keptDifferent: 1 })).toBe(
      "Saved for the rest of their programme. They have already started this session, so it keeps its current version, and 1 later session uses a different version, so it wasn't changed.",
    );
  });
});

describe("errors", () => {
  it("prefers the server's code, then a 403, then the transport code", () => {
    expect(
      quickEditErrorCode({
        programCode: "not_swappable",
        status: 409,
        code: "server",
      }),
    ).toBe("not_swappable");
    expect(quickEditErrorCode({ status: 403, code: "server" })).toBe(
      "forbidden",
    );
    expect(quickEditErrorCode({ code: "network" })).toBe("network");
  });

  it.each([
    [
      "not_swappable",
      "This workout has already started, so it can't be changed.",
    ],
    [
      "nothing_to_swap",
      "Nothing was changed: no later sessions in the programme use this version of the workout.",
    ],
    ["not_found", "This workout or programme is no longer assigned."],
    [
      "not_your_client",
      "You can only change workouts for your active clients.",
    ],
    ["invalid_workout", "You can only change your own workouts."],
    ["forbidden", "You can only change your own workouts in the Library."],
    ["network", "You're offline. Connect to save the change."],
    ["timeout", "You're offline. Connect to save the change."],
    [undefined, "Couldn't save the change. Please try again."],
  ])("%s → one line", (code, copy) => {
    expect(quickEditErrorCopy(code)).toBe(copy);
  });
});

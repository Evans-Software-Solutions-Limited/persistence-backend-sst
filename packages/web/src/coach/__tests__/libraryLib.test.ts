import { describe, expect, it, vi } from "vitest";
import { libraryApi } from "../library/api";
import {
  assignProgrammeError,
  assignProgrammeResolver,
  assignWorkoutError,
  assignWorkoutResolver,
  pickClientMessage,
  pickClientsMessage,
} from "../library/assignForm";
import { exerciseDetail, muscleIdsFor, nameMap } from "../library/exercises";
import {
  daysMessage,
  descriptionMessage,
  nameLongMessage,
  nameMessage,
  weeksMessage,
  workoutsMaxMessage,
  workoutsMessage,
  emptyProgramme,
  entryKey,
  moveEntry,
  programmeResolver,
  programmeValues,
  sameProgramme,
  toProgramInput,
  type ProgrammeValues,
} from "../library/programmeForm";
import {
  clientsLabel,
  copyName,
  cycleLine,
  editedLabel,
  filterProgrammes,
  isLive,
  lengthLabel,
  programmesUsing,
  progressLine,
  progressShare,
  runsLine,
  totalWorkouts,
  usageLine,
  whoIsOn,
  workoutLine,
  workoutsById,
} from "../library/programmes";
import {
  addSet,
  clampReps,
  duplicateInput,
  emptyWorkout,
  exerciseLine,
  fromExercise,
  moveExercise,
  newExercise,
  nextSupersetGroup,
  removeExercise,
  removeSet,
  repsOf,
  restLabel,
  sameRepsForAll,
  sameWorkout,
  setCount,
  setRepsBound,
  setsLine,
  stepRepsBound,
  stepRest,
  supersetLetters,
  supersetRuns,
  toWorkoutInput,
  workoutMeta,
  workoutValues,
  type BuilderExercise,
} from "../library/workoutBuilder";
import {
  repsOutOfRange,
  repRangeInverted,
  setsOutOfRange,
  workoutExercisesRequired,
  workoutNameRequired,
  workoutErrors,
  workoutResolver,
  workoutServerField,
} from "../library/workoutForm";
import {
  PROGRAMMES,
  WORKOUTS,
  assignment,
  detail,
  exercise,
  summary,
  workout,
} from "./libraryFixtures";

vi.mock("../api/coachAuth", async (orig) => ({
  ...(await orig<typeof import("../api/coachAuth")>()),
  getAccessToken: vi.fn().mockResolvedValue("tok"),
}));

const resolve = async <V>(r: (v: V, c: unknown, o: never) => unknown, v: V) =>
  (await r(v, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  } as never)) as { errors: Record<string, { message?: string }> };

describe("programme copy and arithmetic (C12a–c)", () => {
  it("labels length, totals, cycles and the run line", () => {
    expect(lengthLabel(summary())).toBe("12 wk · 4 a week");
    expect(lengthLabel(summary({ durationWeeks: null, daysPerWeek: 3 }))).toBe(
      "Ongoing · 3 a week",
    );
    expect(totalWorkouts(summary())).toBe(48);
    expect(totalWorkouts(summary({ durationWeeks: null }))).toBeNull();
    expect(cycleLine(summary(), 4)).toBe(
      "Repeats as a cycle · 12 rounds · 48 workouts in all",
    );
    // 10 weeks × 4 doesn't divide by 3 workouts: no rounds.
    expect(cycleLine(summary({ durationWeeks: 10 }), 3)).toBe(
      "Repeats as a cycle · 40 workouts in all",
    );
    expect(cycleLine(summary({ durationWeeks: null }), 3)).toBe(
      "Repeats as a cycle · no end",
    );
    // S15: one workout.
    expect(cycleLine(summary({ durationWeeks: 6, daysPerWeek: 3 }), 1)).toBe(
      "Repeats · 18 workouts in all",
    );
    expect(cycleLine(summary({ durationWeeks: null }), 1)).toBe(
      "Repeats · no end",
    );
    expect(cycleLine(summary({ durationWeeks: 1, daysPerWeek: 1 }), 1)).toBe(
      "Repeats · 1 workout in all",
    );
    expect(runsLine(12, 4)).toBe("Then repeats · 48 workouts over 12 weeks");
    expect(runsLine(1, 1)).toBe("Then repeats · 1 workout over 1 week");
    expect(runsLine(null, 3)).toBe("Then repeats · no end");
  });

  it("dates edits, without the year this year", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(editedLabel("2026-10-20T09:00:00Z", now)).toBe("Edited 20 Oct");
    expect(editedLabel("2025-09-14T09:00:00Z", now)).toBe(
      "Edited 14 Sept 2025",
    );
    expect(editedLabel(null, now)).toBe("");
    expect(editedLabel("nope", now)).toBe("");
  });

  it("says where each client is up to (C12b, S16, dated, done)", () => {
    expect(progressLine(assignment())).toBe("Next Lower A · workout 22 of 48");
    expect(
      progressLine(
        assignment({
          next: {
            workoutId: "w",
            workoutName: "Mobility reset",
            number: 11,
            of: null,
          },
        }),
      ),
    ).toBe("Next Mobility reset · workout 11");
    expect(progressLine(assignment({ next: null }))).toBe("All workouts done");
    expect(
      progressLine(
        assignment({
          scheduleMode: "dated",
          next: null,
          weekOfProgramme: { week: 3, of: 12 },
        }),
      ),
    ).toBe("Week 3 of 12");
    expect(
      progressLine(
        assignment({
          scheduleMode: undefined,
          next: undefined,
          weekOfProgramme: undefined,
          currentWeek: 2,
        }),
      ),
    ).toBe("Week 2");
  });

  it("filters by Active / Drafts and search", () => {
    expect(filterProgrammes(PROGRAMMES, "active", "").map((p) => p.id)).toEqual(
      ["prog-lean"],
    );
    expect(filterProgrammes(PROGRAMMES, "drafts", "").map((p) => p.id)).toEqual(
      ["prog-ppl"],
    );
    expect(filterProgrammes(PROGRAMMES, "active", "DEADLIFT")).toEqual([]);
    expect(filterProgrammes(PROGRAMMES, "active", " lean ")).toHaveLength(1);
  });

  it("names copies, workouts and who is on a programme", () => {
    expect(copyName("Strength")).toBe("Copy of Strength");
    expect(copyName("x".repeat(130))).toHaveLength(120);
    expect(workoutLine(5, 60)).toBe("5 exercises · about 60 min");
    expect(workoutLine(1, null)).toBe("1 exercise");
    expect(workoutLine(null, 55)).toBe("about 55 min");
    const d = detail();
    expect(whoIsOn(d.assignments)).toBe(
      "Sam Patel and 1 other are on this programme.",
    );
    expect(whoIsOn([assignment()])).toBe("Sam Patel is on this programme.");
    expect(whoIsOn([assignment({ clientName: "" })])).toBe(
      "A client is on this programme.",
    );
    expect(whoIsOn([assignment({ status: "skipped" })])).toBe("");
    expect(
      whoIsOn([assignment(), assignment({ id: "b" }), assignment({ id: "c" })]),
    ).toBe("Sam Patel and 2 others are on this programme.");
    expect(isLive({ status: "assigned" })).toBe(true);
    expect(isLive({ status: "completed" })).toBe(false);
  });

  it("finds the programmes a workout is in", () => {
    const uses = programmesUsing("w-lower-a", [
      detail(),
      detail({ id: "p2", name: "A first", assignments: [] }),
      detail({ id: "p3", workouts: [] }),
    ]);
    expect(uses.map((u) => u.name)).toEqual([
      "A first",
      "Lean bulk · Upper / Lower",
    ]);
    expect(usageLine(uses[1]!)).toBe("Workout 2 of 2 · 2 clients");
    expect(usageLine({ ...uses[0]!, clients: 1 })).toBe(
      "Workout 2 of 2 · 1 client",
    );
    expect(workoutsById(undefined).size).toBe(0);
    expect(workoutsById(WORKOUTS).get("w-lower-a")?.name).toBe("Lower A");
  });
});

describe("programme form (S8)", () => {
  const valid: ProgrammeValues = {
    ...emptyProgramme(),
    name: " Strength ",
    workouts: [{ key: "a", workoutId: "w1" }],
  };

  it("passes a good programme and maps it to the API", async () => {
    expect((await resolve(programmeResolver, valid)).errors).toEqual({});
    expect(toProgramInput(valid)).toEqual({
      name: "Strength",
      description: null,
      durationWeeks: 8,
      daysPerWeek: 3,
      workoutIds: ["w1"],
    });
    expect(
      toProgramInput({ ...valid, duration: "ongoing", weeks: 500 })
        .durationWeeks,
    ).toBeNull();
    // Ongoing doesn't check the hidden weeks field.
    expect(
      (
        await resolve(programmeResolver, {
          ...valid,
          duration: "ongoing",
          weeks: 500,
        })
      ).errors,
    ).toEqual({});
  });

  it("says what's wrong in the canvas copy", async () => {
    const { errors } = await resolve(programmeResolver, {
      ...valid,
      name: "  ",
      description: "d".repeat(2001),
      weeks: 120,
      daysPerWeek: 8,
      workouts: [],
    });
    expect(errors.name?.message).toBe(nameMessage());
    expect(errors.description?.message).toBe(descriptionMessage());
    expect(errors.weeks?.message).toBe(weeksMessage());
    expect(errors.daysPerWeek?.message).toBe(daysMessage());
    expect(errors.workouts?.message).toBe(workoutsMessage());
    const more = await resolve(programmeResolver, {
      ...valid,
      name: "n".repeat(121),
      weeks: Number.NaN,
      workouts: Array.from({ length: 51 }, (_, i) => ({
        key: String(i),
        workoutId: "w",
      })),
    });
    expect(more.errors.name?.message).toBe(nameLongMessage());
    expect(more.errors.weeks?.message).toBe(weeksMessage());
    expect(more.errors.workouts?.message).toBe(workoutsMaxMessage());
    expect(weeksMessage()).toBe("Between 1 and 104 weeks.");
  });

  it("reads a saved programme, compares and reorders", () => {
    const v = programmeValues(
      detail({
        description: null,
        durationWeeks: null,
        workouts: [
          {
            id: "b",
            workoutId: "w2",
            position: 1,
            name: "B",
            estimatedDurationMinutes: null,
          },
          {
            id: "a",
            workoutId: "w1",
            position: 0,
            name: "A",
            estimatedDurationMinutes: null,
          },
        ],
      }),
    );
    expect(v.duration).toBe("ongoing");
    expect(v.weeks).toBe(8);
    expect(v.workouts.map((w) => w.workoutId)).toEqual(["w1", "w2"]);
    expect(sameProgramme(v, { ...v, workouts: [...v.workouts] })).toBe(true);
    expect(sameProgramme(v, { ...v, name: "x" })).toBe(false);
    expect(moveEntry([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveEntry([1, 2, 3], 2, -5)).toEqual([3, 1, 2]);
    expect(moveEntry([1, 2, 3], 1, 1)).toEqual([1, 2, 3]);
    expect(moveEntry([1, 2, 3], 7, 0)).toEqual([1, 2, 3]);
    expect(entryKey()).not.toBe(entryKey());
  });
});

/** Exact reps as ranges: x(8, 6) = 8, then 6. */
const x = (...reps: number[]) => reps.map((n) => ({ min: n, max: n }));

describe("set editor rules (C5 on the web, PER-139's rules)", () => {
  const bench = fromExercise(exercise());

  it("reads per-set reps and old ranges", () => {
    expect(bench.reps).toEqual(x(8, 6, 6, 6));
    expect(bench.detail).toBe("Strength");
    const old = fromExercise(
      exercise({
        setTargets: undefined,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
        restSeconds: null,
        exercise: null,
        id: "",
      }),
    );
    expect(old.reps).toBeNull();
    expect(old.name).toBe("Exercise");
    expect(old.restSeconds).toBeNull();
    expect(old.key).toMatch(/^ex-/);
    expect(setsLine(old)).toBe("3 sets · 8–12 reps");
    // An old range carries onto every set once edited.
    expect(repsOf(old)).toEqual([
      { min: 8, max: 12 },
      { min: 8, max: 12 },
      { min: 8, max: 12 },
    ]);
    expect(
      repsOf({ ...old, targetSets: 0, targetRepsMin: 0, targetRepsMax: 0 }),
    ).toEqual(x(10));
    expect(fromExercise(exercise({ targetSets: null })).targetSets).toBeNull();
  });

  it("keeps a saved null set count and rest until the editor touches them", () => {
    // A timed exercise saved with only a duration: no sets, no rest.
    const timed = exercise({
      name: "Plank",
      setTargets: undefined,
      targetSets: null,
      targetRepsMin: 0,
      targetRepsMax: 0,
      targetDurationSeconds: 60,
      restSeconds: null,
    });
    const w = workout({ exercises: [timed] });
    const sent = toWorkoutInput(workoutValues(w)).exercises[0];
    expect(sent).toMatchObject({
      targetSets: null,
      restSeconds: null,
      targetDurationSeconds: 60,
    });
    expect(sent).not.toHaveProperty("setTargets");
    expect(duplicateInput(w).exercises[0]).toMatchObject({
      targetSets: null,
      restSeconds: null,
    });
    // An edit that doesn't touch it isn't a change.
    expect(sameWorkout(workoutValues(w), workoutValues(w))).toBe(true);
    expect(
      sameWorkout(
        workoutValues(w),
        workoutValues({
          ...w,
          exercises: [{ ...timed, targetSets: 3, restSeconds: 90 }],
        }),
      ),
    ).toBe(false);
    // The editor starts from the defaults once it's touched.
    const b = fromExercise(timed);
    expect(repsOf(b)).toEqual(x(10, 10, 10));
    expect(addSet(b).reps).toEqual(x(10, 10, 10, 10));
    expect(stepRest(b, 15).restSeconds).toBe(105);
    expect(stepRest(b, -15).restSeconds).toBe(75);
    expect(restLabel(b.restSeconds)).toBe("—");
    expect(setsLine(b)).toBe("0 sets · 0 reps");
  });

  it("edits sets: type, step, add, remove, same for all, rest", () => {
    // An exact number's bottom moves its top along.
    expect(setRepsBound(bench, 1, "min", 10).reps).toEqual(x(8, 10, 6, 6));
    expect(setRepsBound(bench, 1, "min", 400).reps).toEqual(x(8, 100, 6, 6));
    expect(setRepsBound(bench, 1, "min", 0, true).reps).toEqual(x(8, 0, 6, 6));
    expect(setRepsBound(bench, 1, "min", Number.NaN, true).reps).toEqual(
      x(8, 0, 6, 6),
    );
    expect(setRepsBound(bench, 9, "min", 5)).toBe(bench);
    // A top makes a range; the old columns span lowest bottom to top.
    const ranged = setRepsBound(bench, 1, "max", 10, true);
    expect(ranged.reps?.[1]).toEqual({ min: 6, max: 10 });
    expect(ranged.targetRepsMin).toBe(6);
    expect(ranged.targetRepsMax).toBe(10);
    // A range's bottom leaves its top; an emptied top makes it exact.
    expect(setRepsBound(ranged, 1, "min", 7, true).reps?.[1]).toEqual({
      min: 7,
      max: 10,
    });
    expect(setRepsBound(ranged, 1, "max", Number.NaN, true).reps?.[1]).toEqual({
      min: 6,
      max: 6,
    });
    // A backwards range is kept as typed (Save refuses it).
    expect(setRepsBound(ranged, 1, "max", 4, true).reps?.[1]).toEqual({
      min: 6,
      max: 4,
    });
    expect(stepRepsBound(bench, 0, "min", 1).reps).toEqual(x(9, 6, 6, 6));
    expect(stepRepsBound(ranged, 1, "max", 1).reps?.[1]).toEqual({
      min: 6,
      max: 11,
    });
    expect(stepRepsBound(bench, 9, "min", 1)).toBe(bench);
    expect(stepRepsBound({ ...bench, reps: x(1) }, 0, "min", -1).reps).toEqual(
      x(1),
    );
    expect(clampReps(Number.NaN)).toBe(1);
    const added = addSet(ranged);
    expect(added.reps).toEqual([...x(8), { min: 6, max: 10 }, ...x(6, 6, 6)]);
    expect(added.targetSets).toBe(5);
    const full = { ...bench, reps: x(...Array.from({ length: 20 }, () => 5)) };
    expect(addSet(full)).toBe(full);
    expect(addSet({ ...bench, reps: null, targetSets: 0 }).reps).toEqual([
      { min: 6, max: 8 },
      { min: 6, max: 8 },
    ]);
    expect(removeSet(bench, 0).reps).toEqual(x(6, 6, 6));
    expect(removeSet(bench, 9).reps).toEqual(x(8, 6, 6));
    expect(removeSet({ ...bench, reps: x(5) }, 0).reps).toEqual(x(5));
    expect(sameRepsForAll(setRepsBound(bench, 0, "max", 10)).reps).toEqual([
      { min: 8, max: 10 },
      { min: 8, max: 10 },
      { min: 8, max: 10 },
      { min: 8, max: 10 },
    ]);
    const same = sameRepsForAll(bench);
    expect(same.reps).toEqual(x(8, 8, 8, 8));
    expect(same.targetRepsMin).toBe(8);
    expect(stepRest(bench, 15).restSeconds).toBe(165);
    expect(stepRest({ ...bench, restSeconds: 5 }, -15).restSeconds).toBe(0);
    expect(stepRest({ ...bench, restSeconds: 600 }, 15).restSeconds).toBe(600);
    expect(restLabel(150)).toBe("2:30");
    expect(restLabel(65)).toBe("1:05");
  });

  it("summarises cards, workouts and supersets", () => {
    expect(setsLine(bench)).toBe("4 sets · 8, 6, 6, 6");
    expect(
      setsLine({
        reps: null,
        targetSets: 1,
        targetRepsMin: 5,
        targetRepsMax: 5,
      }),
    ).toBe("1 set · 5 reps");
    expect(exerciseLine(exercise())).toBe("4 sets · 8, 6, 6, 6");
    expect(
      exerciseLine(
        exercise({
          setTargets: [
            { reps: 8, repsMax: 10 },
            { reps: 10, repsMax: 12 },
            { reps: 12 },
          ],
        }),
      ),
    ).toBe("3 sets · 8–10, 10–12, 12");
    expect(exerciseLine(exercise({ setTargets: [], targetSets: null }))).toBe(
      "0 sets · 6–8 reps",
    );
    expect(setCount(workout())).toBe(7);
    expect(
      setCount({
        exercises: [exercise({ setTargets: undefined, targetSets: null })],
      }),
    ).toBe(0);
    expect(workoutMeta(workout())).toBe("2 exercises · 7 sets · about 60 min");
    expect(
      workoutMeta(
        workout({
          estimatedDurationMinutes: null,
          exercises: [exercise({ setTargets: [{ reps: 3 }] })],
        }),
      ),
    ).toBe("1 exercise · 1 set");
    const list = [
      { supersetGroup: null },
      { supersetGroup: 4 },
      { supersetGroup: 4 },
      { supersetGroup: 2 },
    ];
    expect([...supersetLetters(list).entries()]).toEqual([
      [4, "A"],
      [2, "B"],
    ]);
  });

  it("adds, removes and moves exercises; supersets of one dissolve", () => {
    const a = newExercise("e1", "Lat pulldown", "Back · Cable", 1);
    const b = newExercise("e2", "Lateral raise", "Shoulders", 1);
    const c = newExercise("e3", "Curl", "");
    expect(a.reps).toEqual(x(10, 10, 10));
    expect(nextSupersetGroup([a, b, c])).toBe(2);
    expect(nextSupersetGroup([])).toBe(1);
    const left = removeExercise([a, b, c], 0);
    expect(left.map((e) => e.supersetGroup)).toEqual([null, null]);
    expect(removeExercise([c, a], 0)).toEqual([a]);
    const three = [a, b, { ...c, supersetGroup: 1 }];
    expect(removeExercise(three, 0).map((e) => e.supersetGroup)).toEqual([
      1, 1,
    ]);
    expect(moveExercise([a, b, c], 0, 1).map((e) => e.name)).toEqual([
      "Lateral raise",
      "Lat pulldown",
      "Curl",
    ]);
    expect(moveExercise([a, b], 0, -1)).toEqual([a, b]);
    expect(moveExercise([a, b], 5, 1)).toEqual([a, b]);
    // Drag and drop (PER-211): any card to any place.
    expect(moveExercise([a, b, c], 2, 0).map((e) => e.name)).toEqual([
      "Curl",
      "Lat pulldown",
      "Lateral raise",
    ]);
    expect(moveExercise([a, b, c], 0, 2).map((e) => e.name)).toEqual([
      "Lateral raise",
      "Curl",
      "Lat pulldown",
    ]);
    const same = [a, b];
    expect(moveExercise(same, 1, 1)).toBe(same);
    expect(moveExercise(same, 0, 2)).toBe(same);
  });

  it("groups superset neighbours into runs (C12f, PER-211)", () => {
    const g = (supersetGroup: number | null) => ({ supersetGroup });
    expect(supersetRuns([])).toEqual([]);
    expect(
      supersetRuns([g(null), g(1), g(1), g(null), g(2), g(3), g(3), g(3)]),
    ).toEqual([
      { start: 0, indexes: [0], grouped: false },
      { start: 1, indexes: [1, 2], grouped: true },
      { start: 3, indexes: [3], grouped: false },
      { start: 4, indexes: [4], grouped: false },
      { start: 5, indexes: [5, 6, 7], grouped: true },
    ]);
    // Two singles in a row stay apart; a group split by another stays split.
    expect(supersetRuns([g(null), g(null)])).toHaveLength(2);
    expect(supersetRuns([g(1), g(null), g(1)]).map((r) => r.grouped)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("measures how far a client is through a programme (C12b bar, PER-211)", () => {
    expect(progressShare({ number: 22, of: 48 })).toBeCloseTo(21 / 48);
    expect(progressShare({ number: 1, of: 12 })).toBe(0);
    expect(progressShare({ number: 60, of: 48 })).toBe(1);
    expect(progressShare({ number: 0, of: 12 })).toBe(0);
    expect(progressShare({ number: 3, of: null })).toBeNull();
    expect(progressShare({ number: 3, of: 0 })).toBeNull();
    expect(clientsLabel(1)).toBe("1 client");
    expect(clientsLabel(5)).toBe("5 clients");
  });

  it("round-trips 10/8/8 and leaves an old range as saved", () => {
    const w = workout({
      exercises: [
        exercise({
          name: "Row",
          setTargets: [{ reps: 10 }, { reps: 8 }, { reps: 8 }],
        }),
        exercise({
          name: "Old",
          sortOrder: 1,
          setTargets: undefined,
          targetSets: 3,
          targetRepsMin: 8,
          targetRepsMax: 12,
        }),
      ],
    });
    const v = workoutValues({ ...w, description: "Tempo" });
    const input = toWorkoutInput(v);
    expect(input.description).toBe("Tempo");
    expect(input.exercises[0]).toMatchObject({
      sortOrder: 0,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
      // `repsMax` always sent, so the server knows ranges are understood.
      setTargets: [
        { reps: 10, repsMax: 10 },
        { reps: 8, repsMax: 8 },
        { reps: 8, repsMax: 8 },
      ],
    });
    expect(input.exercises[1]).not.toHaveProperty("setTargets");
    expect(input.exercises[1]).toMatchObject({
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
    });
    expect(sameWorkout(v, workoutValues(w))).toBe(false);
    expect(sameWorkout(emptyWorkout(), emptyWorkout())).toBe(true);
    expect(duplicateInput(w).name).toBe("Copy of Upper A");
    // Per-set ranges round-trip.
    const ranged = workout({
      exercises: [
        exercise({
          setTargets: [{ reps: 8, repsMax: 10 }, { reps: 12 }],
        }),
      ],
    });
    expect(toWorkoutInput(workoutValues(ranged)).exercises[0]).toMatchObject({
      targetSets: 2,
      targetRepsMin: 8,
      targetRepsMax: 12,
      setTargets: [
        { reps: 8, repsMax: 10 },
        { reps: 12, repsMax: 12 },
      ],
    });
    expect(emptyWorkout().showInOwnerLibrary).toBe(false);
  });
});

describe("workout form (S9)", () => {
  const ex: BuilderExercise = newExercise("e1", "Bench", "");

  it("accepts a good workout", async () => {
    const v = { ...emptyWorkout(), name: "Upper A", exercises: [ex] };
    expect((await resolve(workoutResolver, v)).errors).toEqual({});
    expect(workoutErrors(v)).toEqual({ byExercise: {} });
  });

  it("names, exercises, reps and sets", () => {
    expect(workoutErrors(emptyWorkout())).toMatchObject({
      name: workoutNameRequired(),
      exercises: workoutExercisesRequired(),
    });
    const bad = workoutErrors({
      ...emptyWorkout(),
      name: "x",
      exercises: [
        { ...ex, reps: x(8, 0) },
        { ...ex, reps: x(...Array.from({ length: 21 }, () => 5)) },
        { ...ex, reps: null },
        { ...ex, reps: [{ min: 10, max: 8 }] },
        { ...ex, reps: [{ min: 8, max: 10 }] },
      ],
    });
    expect(bad.byExercise[0]).toBe(repsOutOfRange());
    expect(bad.byExercise[1]).toBe(setsOutOfRange());
    expect(bad.byExercise[2]).toBeUndefined();
    expect(bad.byExercise[3]).toBe(repRangeInverted());
    expect(bad.byExercise[4]).toBeUndefined();
    expect(repsOutOfRange()).toBe("Reps must be between 1 and 100.");
  });

  it("reads the routes' worded 400s", () => {
    expect(workoutServerField("Workout name is required")?.field).toBe("name");
    expect(
      workoutServerField(
        "targetRepsMin cannot exceed targetRepsMax for any exercise",
      )?.field,
    ).toBe("exercises");
    expect(workoutServerField("Something else")).toBeNull();
  });
});

describe("assign forms and copy (C12d, S10)", () => {
  it("needs a client", async () => {
    expect(
      (
        await resolve(assignProgrammeResolver, {
          clientIds: [],
          showInPlan: true,
          showInLibrary: true,
        })
      ).errors.clientIds?.message,
    ).toBe(pickClientsMessage());
    expect(
      (await resolve(assignWorkoutResolver, { clientId: "" })).errors.clientId
        ?.message,
    ).toBe(pickClientMessage());
  });

  it("uses the iPhone sheets' copy", () => {
    expect(assignProgrammeError("already_assigned")).toBe(
      "This client already has this programme active.",
    );
    expect(assignProgrammeError("PROGRAM_EMPTY")).toBe(
      "Add workouts to this programme before assigning it.",
    );
    expect(assignProgrammeError("not_your_client")).toMatch(/active clients/);
    expect(assignProgrammeError("not_found")).toBe(
      "This programme no longer exists.",
    );
    expect(assignProgrammeError(null)).toBe(
      "Couldn't assign the programme. Please try again.",
    );
    expect(assignWorkoutError("invalid_workout")).toMatch(/own or a public/);
    expect(assignWorkoutError("not_your_client")).toMatch(/active clients/);
    expect(assignWorkoutError(null)).toMatch(/Couldn't assign the workout/);
  });
});

describe("exercise picker labels (C12g)", () => {
  const groups = [
    { id: "1", name: "Chest" },
    { id: "2", name: "Quadriceps" },
    { id: "3", name: "Glutes" },
    { id: "4", name: "Lats" },
  ];

  it("maps chips to muscle groups", () => {
    expect(muscleIdsFor("All", groups)).toEqual([]);
    expect(muscleIdsFor("Legs", groups)).toEqual(["2", "3"]);
    expect(muscleIdsFor("Back", groups)).toEqual(["4"]);
    expect(muscleIdsFor("Chest", undefined)).toEqual([]);
  });

  it("writes 'Chest, triceps · Bodyweight'", () => {
    const m = nameMap([
      { id: "c", name: "Chest" },
      { id: "t", name: "Triceps" },
    ]);
    const e = nameMap([{ id: "b", name: "Barbell" }]);
    const row = (over: object) => ({
      id: "x",
      name: "x",
      category: null,
      primaryMuscles: ["c"],
      secondaryMuscles: null,
      equipmentRequired: ["b"],
      ...over,
    });
    expect(exerciseDetail(row({}), m, e)).toBe("Chest · Barbell");
    expect(
      exerciseDetail(
        row({ primaryMuscles: ["c", "t", "?"], equipmentRequired: null }),
        m,
        e,
      ),
    ).toBe("Chest, triceps · Bodyweight");
    expect(
      exerciseDetail(
        row({ primaryMuscles: null, equipmentRequired: [] }),
        m,
        e,
      ),
    ).toBe("");
    expect(nameMap(undefined).size).toBe(0);
  });
});

describe("library API paths", () => {
  it("calls the routes the iPhone coach uses", async () => {
    vi.stubEnv("VITE_CORE_API_URL", "https://api.test/");
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: { data: [], id: "p1" } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const input = {
      name: "n",
      description: null,
      durationWeeks: 4,
      daysPerWeek: 3,
      workoutIds: [],
    };
    const workoutInput = {
      name: "w",
      description: null,
      visibility: "private" as const,
      showInOwnerLibrary: false,
      exercises: [],
    };
    await libraryApi.programmes();
    await libraryApi.programme("p 1");
    await libraryApi.createProgramme(input);
    await libraryApi.updateProgramme("p1", input);
    await libraryApi.deleteProgramme("p1");
    await libraryApi.assignProgramme("p1", {
      clientId: "c1",
      showInPlan: true,
      showInLibrary: false,
    });
    await libraryApi.unassignProgramme("p1", "a1");
    await libraryApi.workouts();
    await libraryApi.workout("w1");
    await libraryApi.createWorkout(workoutInput, "k1");
    await libraryApi.updateWorkout("w1", workoutInput);
    await libraryApi.assignWorkout("c1", "w1");
    await expect(libraryApi.exercises("press", ["m1", "m2"])).resolves.toEqual(
      [],
    );
    await libraryApi.exercises("", []);
    await libraryApi.muscleGroups();
    await libraryApi.equipment();
    const calls = (
      fetchMock.mock.calls as unknown as [string, RequestInit][]
    ).map(([url, init]) => [
      url.replace(/^https:\/\/api\.test/, ""),
      init?.method ?? "GET",
    ]);
    expect(calls).toEqual([
      ["/trainers/me/programs", "GET"],
      ["/trainers/me/programs/p%201", "GET"],
      ["/trainers/me/programs", "POST"],
      ["/trainers/me/programs/p1", "PUT"],
      ["/trainers/me/programs/p1", "DELETE"],
      ["/trainers/me/programs/p1/assign", "POST"],
      ["/trainers/me/programs/p1/assignments/a1", "DELETE"],
      ["/workouts?type=mine&limit=200", "GET"],
      ["/workouts/w1", "GET"],
      ["/workouts", "POST"],
      ["/workouts/w1", "PATCH"],
      ["/trainers/me/clients/c1/workout-assignments", "POST"],
      [
        "/exercises?limit=60&q=press&targeted_muscles_any=m1&targeted_muscles_any=m2",
        "GET",
      ],
      ["/exercises?limit=60", "GET"],
      ["/exercises/muscle-groups", "GET"],
      ["/exercises/equipment", "GET"],
    ]);
    // Assign sends no start date: the programme runs in order (PER-112).
    const assignBody = JSON.parse(
      (fetchMock.mock.calls as unknown as [string, RequestInit][])[5]![1]
        .body as string,
    ) as Record<string, unknown>;
    expect(assignBody).toEqual({
      clientId: "c1",
      showInPlan: true,
      showInLibrary: false,
    });
    expect("startDate" in assignBody).toBe(false);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});

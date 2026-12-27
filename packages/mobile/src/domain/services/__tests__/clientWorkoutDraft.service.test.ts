import {
  clientWorkout,
  workoutExercise,
} from "@/domain/models/__tests__/clientWorkoutFixtures";
import {
  REST_MAX_SECONDS,
  addDraftSet,
  removeDraftSet,
  addedExercise,
  draftChanges,
  draftInputs,
  draftOf,
  plannedLine,
  plannedSets,
  setLabel,
  stepRest,
  stepSet,
} from "../clientWorkoutDraft.service";

const { workout } = clientWorkout();
const draft = () => draftOf(workout);

describe("the draft of a client's workout (PER-262)", () => {
  it("lists the exercises in order, with sets, rest and time", () => {
    expect(draft().map((d) => [d.name, plannedLine(d)])).toEqual([
      ["Bench press", "8, 6, 6 · Rest 2:30"],
      ["Cable curl", "12, 12 · Rest 1:00"],
      ["Plank", "45s, 45s"],
    ]);
    const unnamed = workoutExercise("x", "X", 0, [5], { exercise: null });
    expect(draftOf({ exercises: [unnamed] })[0]!.name).toBe("Exercise");
  });

  it("reads old workouts that hold one rep range for all their sets", () => {
    const old = {
      setTargets: undefined,
      targetSets: 2,
      targetRepsMin: 8,
      targetRepsMax: 10,
    };
    expect(plannedSets(old)).toEqual([
      { min: 8, max: 10 },
      { min: 8, max: 10 },
    ]);
    expect(
      plannedSets({
        ...old,
        targetSets: 0,
        targetRepsMin: 0,
        targetRepsMax: 0,
      }),
    ).toEqual([{ min: 1, max: 1 }]);
  });

  it("steps one set, keeps a range's spread and stays within 1 to 100", () => {
    const [bench] = draft();
    expect(stepSet(bench!, 1, 1).sets.map((s) => s.max)).toEqual([8, 7, 6]);
    const range = { ...bench!, sets: [{ min: 1, max: 3 }] };
    expect(setLabel(stepSet(range, 0, 1), 0)).toBe("2–4");
    expect(stepSet(range, 0, -1)).toBe(range);
    const top = { ...bench!, sets: [{ min: 98, max: 100 }] };
    expect(stepSet(top, 0, 1)).toBe(top);
    expect(stepSet(bench!, 9, 1)).toBe(bench);
    expect(setLabel(bench!, 9)).toBe("");
  });

  it("steps a timed exercise's seconds, within limits, and sends it timed", () => {
    const plank = draft()[2]!;
    const longer = stepSet(plank, 0, 1);
    expect(plannedLine(longer)).toBe("50s, 50s");
    const shortest = { ...plank, durationSeconds: 5 };
    expect(stepSet(shortest, 0, -1)).toBe(shortest);
    const longest = { ...plank, durationSeconds: 3600 };
    expect(stepSet(longest, 0, 1)).toBe(longest);
    const sent = draftInputs(workout, [longer])[0]!;
    expect(sent.targetDurationSeconds).toBe(50);
    expect(sent.setTargets).toBeUndefined();
  });

  it("Add set repeats the last, up to 20", () => {
    let [bench] = draft();
    bench = addDraftSet(bench!);
    expect(plannedLine(bench)).toBe("8, 6, 6, 6 · Rest 2:30");
    for (let i = 0; i < 30; i++) bench = addDraftSet(bench);
    expect(bench.sets).toHaveLength(20);
    expect(addDraftSet({ ...bench, sets: [] }).sets).toEqual([]);
  });

  it("rest moves by 15 seconds between none and 10 minutes", () => {
    const [bench] = draft();
    expect(stepRest(bench!, -1).restSeconds).toBe(135);
    expect(stepRest({ ...bench!, restSeconds: null }, 1).restSeconds).toBe(15);
    expect(stepRest({ ...bench!, restSeconds: 0 }, -1).restSeconds).toBe(0);
    const most = { ...bench!, restSeconds: REST_MAX_SECONDS };
    expect(stepRest(most, 1).restSeconds).toBe(REST_MAX_SECONDS);
    // Set longer on the website: down one step, never up.
    const long = { ...bench!, restSeconds: 900 };
    expect(stepRest(long, -1).restSeconds).toBe(885);
    expect(stepRest(long, 1).restSeconds).toBe(900);
  });

  it("names what changed; nothing when a change is undone", () => {
    const before = draft();
    const [bench, curl, plank] = before;
    expect(draftChanges(before, draft())).toEqual([]);
    expect(
      draftChanges(before, [
        stepSet(stepSet(bench!, 0, 1), 0, -1),
        curl!,
        plank!,
      ]),
    ).toEqual([]);
    // No rest and 0 seconds are the same thing.
    expect(
      draftChanges(before, [bench!, curl!, { ...plank!, restSeconds: 0 }]),
    ).toEqual([]);
    const added = addedExercise(before, { id: "ex-fly", name: "Fly" });
    expect(
      draftChanges(before, [
        { ...bench!, note: "Slow" },
        { ...curl!, exerciseId: "ex-db", name: "Incline DB curl" },
        added,
      ]),
    ).toEqual([
      { kind: "edited", exerciseId: "ex-bench", name: "Bench press" },
      {
        kind: "swapped",
        from: { exerciseId: "ex-curl", name: "Cable curl" },
        to: { exerciseId: "ex-db", name: "Incline DB curl" },
      },
      { kind: "added", exerciseId: "ex-fly", name: "Fly" },
      { kind: "removed", exerciseId: "ex-plank", name: "Plank" },
    ]);
  });

  it("added exercises keep separate keys, even after one is removed", () => {
    const one = addedExercise(draft(), { id: "a", name: "A" });
    const two = addedExercise([one], { id: "b", name: "B" });
    expect([one.key, two.key]).toEqual(["new-1", "new-2"]);
    expect(addedExercise([two], { id: "c", name: "C" }).key).toBe("new-3");
  });

  it("sends what was left alone as it was stored", () => {
    const old = {
      exercises: [
        workoutExercise("row", "Row", 5, [8], {
          setTargets: undefined,
          targetSets: 3,
          targetRepsMin: 8,
          targetRepsMax: 12,
          restSeconds: null,
          notes: "Pause",
        }),
      ],
    };
    const [row] = draftOf(old);
    const kept = draftInputs(old, [{ ...row!, restSeconds: 0 }])[0]!;
    expect(kept).toMatchObject({
      sortOrder: 0,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
      restSeconds: null,
      notes: "Pause",
    });
    expect(kept.setTargets).toBeUndefined();
  });

  it("a swap carries sets, reps and rest over; a new one is sent whole", () => {
    const [bench] = draft();
    const swapped = { ...bench!, exerciseId: "ex-db", name: "DB press" };
    const added = addedExercise([bench!], { id: "ex-fly", name: "Fly" });
    const [a, b] = draftInputs(workout, [swapped, { ...added, note: " x " }]);
    expect(a).toMatchObject({
      exerciseId: "ex-db",
      targetSets: 3,
      restSeconds: 150,
      notes: null,
    });
    expect(a!.setTargets!.map((s) => s.reps)).toEqual([8, 6, 6]);
    expect(b).toMatchObject({
      exerciseId: "ex-fly",
      sortOrder: 1,
      targetSets: 3,
      targetRepsMin: 10,
      restSeconds: 90,
      notes: "x",
      supersetGroup: null,
    });
  });

  it("a superset left with one exercise is no longer a superset", () => {
    const pair = {
      exercises: [
        workoutExercise("a", "A", 0, [8], { supersetGroup: 1 }),
        workoutExercise("b", "B", 1, [8], { supersetGroup: 1 }),
      ],
    };
    const both = draftOf(pair);
    expect(draftInputs(pair, both).map((e) => e.supersetGroup)).toEqual([1, 1]);
    expect(draftInputs(pair, [both[0]!])[0]!.supersetGroup).toBeNull();
  });
});

it("Remove set takes the last set off, and never the only one", () => {
  const two = {
    sets: [
      { min: 8, max: 10 },
      { min: 6, max: 6 },
    ],
  } as never;
  const one = removeDraftSet(two);
  expect(one.sets).toEqual([{ min: 8, max: 10 }]);
  expect(removeDraftSet(one)).toBe(one);
});

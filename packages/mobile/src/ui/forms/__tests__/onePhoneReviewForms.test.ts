import {
  PLAN_HINGE,
  PLAN_SQUAT,
  SETS,
  waitingDetail,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { messageAt } from "@/shared/form";
import {
  effortOf,
  repsRule,
  reviewAccepts,
  reviewedExecution,
  reviewResolver,
  reviewValues,
  reviewVolumeKg,
  weightMax,
  weightRule,
} from "../onePhoneReviewForms";

const { workout } = waitingDetail();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

it("shows logged sets in plan order, without skipped or empty exercises", () => {
  const values = reviewValues(workout, "kg");
  expect(values.effort).toBe(6);
  expect(values.exercises.map((e) => e.planExerciseId)).toEqual([
    PLAN_SQUAT,
    PLAN_HINGE,
  ]);
  expect(values.exercises[0].sets[1]).toEqual({
    setId: SETS[1],
    completed: true,
    reps: "6",
    weight: "72.5",
  });
  const partly = clone(workout);
  partly.execution.exercises[0].skipped = true;
  partly.execution.exercises[1].sets[0].completed = false;
  const shown = reviewValues(partly, "kg").exercises;
  expect(shown).toHaveLength(1);
  expect(shown[0].sets).toHaveLength(1);
});

it("sends an untouched workout back exactly, in pounds too", () => {
  for (const unit of ["kg", "lb"] as const)
    expect(
      reviewedExecution(workout, reviewValues(workout, unit), unit),
    ).toEqual(workout.execution);
});

it("sends only what was retyped, in kilograms", () => {
  const values = reviewValues(workout, "lb");
  values.exercises[0].sets[0].weight = "165";
  values.exercises[0].sets[0].reps = " 9 ";
  values.exercises[1].sets[0].weight = "";
  const sent = reviewedExecution(workout, values, "lb").exercises;
  expect(sent[1].sets[0]).toMatchObject({ reps: 9, weightKg: 74.84 });
  expect(sent[1].sets[1]).toEqual(workout.execution.exercises[1].sets[1]);
  expect(sent[0].sets[0].weightKg).toBe(0);
});

it("keeps swaps and unshown sets as they were logged", () => {
  const swapped = clone(workout);
  swapped.execution.exercises[0].substituteExerciseId = PLAN_SQUAT;
  swapped.execution.exercises[0].sets[0].completed = false;
  expect(reviewedExecution(swapped, reviewValues(swapped, "kg"), "kg")).toEqual(
    swapped.execution,
  );
});

it("refuses reps and weights the server would refuse, on their own cell", async () => {
  const values = reviewValues(workout, "kg");
  expect(reviewAccepts(values, "kg")).toBe(true);
  const check = async (
    field: "reps" | "weight",
    text: string,
    unit: "kg" | "lb" = "kg",
  ) => {
    const v = clone(values);
    v.exercises[0].sets[0][field] = text;
    const { errors } = await reviewResolver(unit)(v, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    });
    return messageAt(errors, `exercises.0.sets.0.${field}`);
  };
  for (const bad of ["", "8.5", "10001", "-1", "x"])
    expect(await check("reps", bad)).toBe(repsRule());
  for (const good of ["0", "10000"])
    expect(await check("reps", good)).toBeUndefined();
  expect(await check("weight", "7o")).toBe(weightRule());
  expect(await check("weight", "10000")).toBe(weightMax());
  expect(await check("weight", "10000", "lb")).toBeUndefined();
  for (const good of ["", "72,5", "9999.99", ".5"])
    expect(await check("weight", good)).toBeUndefined();
});

it("adds up what is typed so far, ignoring reps that are not a number", () => {
  const values = reviewValues(workout, "kg");
  expect(reviewVolumeKg(values, "kg")).toBe(8 * 70 + 6 * 72.5 + 500);
  values.exercises[0].sets[0].reps = "x";
  expect(reviewVolumeKg(values, "kg")).toBe(6 * 72.5 + 500);
});

it("reads the effort from either field", () => {
  expect(effortOf({ difficultyRanking: null, overallRpe: 7 })).toBe(7);
  expect(effortOf({ difficultyRanking: null, overallRpe: null })).toBeNull();
});

it("reads a comma as a decimal mark in a corrected weight (PER-246)", () => {
  const values = reviewValues(workout, "kg");
  values.exercises[0].sets[0].weight = "82,5";
  expect(
    reviewedExecution(workout, values, "kg").exercises[1].sets[0].weightKg,
  ).toBe(82.5);
});

import type { PlannedExercise } from "@persistence/db";
import { describe, expect, it } from "vitest";
import { compareOpen, nextOf, type OpenWorkout } from "../clientPlan";
import { isBelowPlan } from "../finishedWorkout";
import { changedExerciseIds, diffPlans } from "../planDiff";

const e = (
  exerciseId: string,
  more: Partial<PlannedExercise> = {},
): PlannedExercise => ({
  exerciseId,
  sortOrder: 0,
  supersetGroup: null,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 8,
  targetDurationSeconds: null,
  restSeconds: 90,
  notes: null,
  setTargets: null,
  ...more,
});
const diff = (before: PlannedExercise[], after: PlannedExercise[]) =>
  diffPlans(before, after, (id) => id.toUpperCase());
const kinds = (before: string, after: string) =>
  diff(
    [...before].map((id) => e(id)),
    [...after].map((id) => e(id)),
  ).map((c) =>
    c.kind === "swapped"
      ? `${c.fromExerciseId}>${c.toExerciseId}`
      : c.kind === "reordered"
        ? c.kind
        : `${c.kind} ${c.exerciseId}`,
  );

describe("diffPlans", () => {
  it.each([
    ["abc", "abc", []],
    ["abc", "axc", ["b>x"]],
    ["abc", "xyc", ["a>x", "b>y"]],
    ["abc", "abcd", ["added d"]],
    ["abc", "ac", ["removed b"]],
    ["abc", "cab", ["reordered"]],
    ["abc", "xbca", ["added x", "reordered"]],
    // Repeats are matched in order.
    ["aba", "ab", ["removed a"]],
    ["ab", "aba", ["added a"]],
    ["", "a", ["added a"]],
  ])("%s to %s", (before, after, changes) => {
    expect(kinds(before, after)).toEqual(changes);
  });

  it("names the parts of an exercise that differ", () => {
    expect(
      diff(
        [e("a", { targetDurationSeconds: 30, notes: " " })],
        [e("a", { targetDurationSeconds: 45, restSeconds: null })],
      ),
    ).toEqual([
      {
        kind: "edited",
        exerciseId: "a",
        name: "A",
        fields: ["duration", "rest"],
      },
    ]);
  });

  it("also says what changed on an exercise that was swapped in", () => {
    const changes = diff([e("a")], [e("b", { targetSets: 5 })]);
    expect(changes.map((c) => c.kind)).toEqual(["swapped", "edited"]);
    expect(changedExerciseIds(changes)).toEqual(["b"]);
  });

  it("knows a superset by its members, not its number, through a swap", () => {
    const pair = (a: string, b: string, group: number) => [
      e(a, { supersetGroup: group }),
      e(b, { supersetGroup: group }),
    ];
    expect(diff(pair("a", "b", 1), pair("a", "b", 7))).toEqual([]);
    expect(
      diff(pair("a", "b", 1), pair("a", "c", 1)).map((c) => c.kind),
    ).toEqual(["swapped"]);
  });

  it("marks nothing to do for what was removed or moved", () => {
    expect(
      changedExerciseIds([
        { kind: "removed", exerciseId: "a", name: "A" },
        { kind: "reordered" },
      ]),
    ).toEqual([]);
  });
});

describe("compareOpen", () => {
  const row = (
    assignmentId: string,
    dueDate: string | null,
    sequenceIndex: number | null = null,
  ): OpenWorkout => ({
    assignmentId,
    workoutId: "w",
    libraryWorkoutId: "w",
    scope: null,
    status: "assigned",
    programmeAssignmentId: null,
    sequenceIndex,
    dueDate,
  });
  it("today, the programme's order, the next due, undated, then missed", () => {
    const rows = [
      row("missed long ago", "2026-01-01"),
      row("missed", "2026-12-24"),
      row("undated b", null),
      row("undated a", null),
      row("soon", "2026-12-26"),
      row("later", "2027-01-01"),
      row("second", null, 2),
      row("first", null, 1),
      row("today", "2026-12-25"),
    ];
    expect(
      rows.sort(compareOpen("2026-12-25")).map((r) => r.assignmentId),
    ).toEqual([
      "today",
      "first",
      "second",
      "soon",
      "later",
      "undated a",
      "undated b",
      "missed",
      "missed long ago",
    ]);
  });
  it("a started one isn't next", () => {
    const started = { ...row("x", null), status: "started" };
    expect(nextOf("w", [started], new Map())).toEqual({
      workoutId: "w",
      version: "library",
      next: null,
    });
    expect(nextOf("w", [], new Map([["w", "own"]]))).toMatchObject({
      workoutId: "own",
      version: "ongoing",
    });
  });
});

describe("isBelowPlan", () => {
  const timed = { reps: null, repsMax: null, durationSeconds: 60 };
  const reps = { reps: 8, repsMax: 10, durationSeconds: null };
  it.each([
    [{ reps: 7, durationSeconds: null }, reps, true],
    [{ reps: 8, durationSeconds: null }, reps, false],
    [{ reps: null, durationSeconds: 5 }, reps, false],
    [{ reps: null, durationSeconds: 59 }, timed, true],
    [{ reps: null, durationSeconds: 60 }, timed, false],
    [{ reps: 3, durationSeconds: null }, timed, false],
    [{ reps: 1, durationSeconds: 1 }, undefined, false],
  ])("%o against %o is %s", (done, plan, below) => {
    expect(isBelowPlan(done, plan)).toBe(below);
  });
});

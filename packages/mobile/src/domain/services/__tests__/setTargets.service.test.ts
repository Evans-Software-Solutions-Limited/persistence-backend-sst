import type {
  WorkoutExercise,
  WorkoutExerciseInput,
} from "@/domain/models/workout";
import {
  MAX_SETS,
  MAX_SET_REPS,
  clampReps,
  cloneSetTargets,
  deriveFromSetRanges,
  lastTimeHint,
  latestSessionSets,
  prescriptionSummary,
  rangeLabel,
  rangeOfTarget,
  setCountLabel,
  setRangesOf,
  setTargetLabels,
  setTargetsAfterUpdate,
  toSetTargets,
} from "@/domain/services/setTargets.service";

const cachedExercise = (
  overrides: Partial<WorkoutExercise> = {},
): WorkoutExercise => ({
  id: "we-1",
  exerciseId: "ex-1",
  sortOrder: 0,
  supersetGroup: null,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 10,
  targetDurationSeconds: null,
  restSeconds: 90,
  notes: null,
  setTargets: [{ reps: 10 }, { reps: 8 }, { reps: 8 }],
  exercise: null,
  ...overrides,
});

const input = (
  overrides: Partial<WorkoutExerciseInput> = {},
): WorkoutExerciseInput => ({
  exerciseId: "ex-1",
  sortOrder: 0,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 10,
  ...overrides,
});

describe("setTargets.service (PER-139)", () => {
  it("uses the shared API limits", () => {
    expect(MAX_SETS).toBe(20);
    expect(MAX_SET_REPS).toBe(100);
  });

  it("setRangesOf reads per-set reps and ranges, or null for the old range", () => {
    expect(
      setRangesOf({ setTargets: [{ reps: 10 }, { reps: 8, repsMax: 10 }] }),
    ).toEqual([
      { min: 10, max: 10 },
      { min: 8, max: 10 },
    ]);
    expect(setRangesOf({ setTargets: [] })).toBeNull();
    expect(setRangesOf({ setTargets: null })).toBeNull();
    expect(setRangesOf({})).toBeNull();
  });

  it("rangeOfTarget ignores a missing, null or non-increasing top", () => {
    expect(rangeOfTarget({ reps: 8 })).toEqual({ min: 8, max: 8 });
    expect(rangeOfTarget({ reps: 8, repsMax: null })).toEqual({
      min: 8,
      max: 8,
    });
    expect(rangeOfTarget({ reps: 8, repsMax: 6 })).toEqual({ min: 8, max: 8 });
    expect(rangeOfTarget({ reps: 8, repsMax: 12 })).toEqual({
      min: 8,
      max: 12,
    });
  });

  it("labels each set: exact reps or a range", () => {
    expect(
      setTargetLabels({
        setTargets: [{ reps: 8, repsMax: 10 }, { reps: 12 }],
      }),
    ).toEqual(["8–10", "12"]);
    expect(setTargetLabels({})).toBeNull();
  });

  it("sends repsMax on every set; the cache copy keeps it only for a real range", () => {
    expect(
      toSetTargets([
        { min: 8, max: 10 },
        { min: 12, max: 12 },
      ]),
    ).toEqual([
      { reps: 8, repsMax: 10 },
      { reps: 12, repsMax: 12 },
    ]);
    expect(
      cloneSetTargets([
        { reps: 8, repsMax: 10 },
        { reps: 12, repsMax: 12 },
        { reps: 6 },
      ]),
    ).toEqual([{ reps: 8, repsMax: 10 }, { reps: 12 }, { reps: 6 }]);
  });

  it("derives the old columns: count, lowest bottom, highest top", () => {
    expect(
      deriveFromSetRanges([
        { min: 10, max: 10 },
        { min: 8, max: 8 },
        { min: 8, max: 8 },
      ]),
    ).toEqual({ targetSets: 3, targetRepsMin: 8, targetRepsMax: 10 });
    expect(
      deriveFromSetRanges([
        { min: 8, max: 10 },
        { min: 10, max: 12 },
        { min: 12, max: 15 },
      ]),
    ).toEqual({ targetSets: 3, targetRepsMin: 8, targetRepsMax: 15 });
  });

  it("clamps reps to 1–100", () => {
    expect(clampReps(0)).toBe(1);
    expect(clampReps(101)).toBe(100);
    expect(clampReps(7.6)).toBe(8);
  });

  it("labels counts, ranges and the collapsed summary", () => {
    expect(setCountLabel(1)).toBe("1 set");
    expect(setCountLabel(3)).toBe("3 sets");
    expect(rangeLabel(8, 12)).toBe("8–12");
    expect(rangeLabel(10, 10)).toBe("10");
    expect(
      prescriptionSummary({
        setRanges: [
          { min: 12, max: 12 },
          { min: 10, max: 10 },
          { min: 10, max: 10 },
        ],
        targetSets: 3,
        targetRepsMin: 10,
        targetRepsMax: 12,
      }),
    ).toBe("3 sets · 12, 10, 10");
    expect(
      prescriptionSummary({
        setRanges: [
          { min: 8, max: 10 },
          { min: 10, max: 12 },
          { min: 12, max: 12 },
        ],
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
      }),
    ).toBe("3 sets · 8–10, 10–12, 12");
    expect(
      prescriptionSummary({
        setRanges: null,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
      }),
    ).toBe("3 sets · 8–12 reps");
  });

  describe("setTargetsAfterUpdate (mirrors the server's rule)", () => {
    it("a list replaces, null drops, an empty list drops", () => {
      expect(
        setTargetsAfterUpdate(
          [
            input({ setTargets: [{ reps: 6 }] }),
            input({ setTargets: null }),
            input({ setTargets: [] }),
          ],
          [cachedExercise()],
        ),
      ).toEqual([[{ reps: 6 }], undefined, undefined]);
    });

    it("not sent: keeps the stored reps when the old columns still match", () => {
      expect(setTargetsAfterUpdate([input()], [cachedExercise()])).toEqual([
        [{ reps: 10 }, { reps: 8 }, { reps: 8 }],
      ]);
    });

    it("keeps per-set ranges: a sent list as sent, a kept list matched on its derived range", () => {
      const ranged = cachedExercise({
        targetRepsMin: 8,
        targetRepsMax: 12,
        setTargets: [
          { reps: 8, repsMax: 10 },
          { reps: 10, repsMax: 12 },
          { reps: 12 },
        ],
      });
      expect(
        setTargetsAfterUpdate(
          [input({ targetRepsMin: 8, targetRepsMax: 12 })],
          [ranged],
        ),
      ).toEqual([ranged.setTargets]);
      expect(
        setTargetsAfterUpdate(
          [
            input({
              setTargets: [
                { reps: 6, repsMax: 8 },
                { reps: 6, repsMax: 6 },
              ],
            }),
          ],
          [ranged],
        ),
      ).toEqual([[{ reps: 6, repsMax: 8 }, { reps: 6 }]]);
    });

    it("not sent: drops them when the range changed or the position moved", () => {
      expect(
        setTargetsAfterUpdate([input({ targetSets: 4 })], [cachedExercise()]),
      ).toEqual([undefined]);
      expect(
        setTargetsAfterUpdate([input({ sortOrder: 1 })], [cachedExercise()]),
      ).toEqual([undefined]);
      expect(
        setTargetsAfterUpdate(
          [input()],
          [cachedExercise({ setTargets: undefined })],
        ),
      ).toEqual([undefined]);
    });

    it("a repeated exercise at one position uses each stored list once", () => {
      expect(
        setTargetsAfterUpdate(
          [input(), input()],
          [
            cachedExercise(),
            cachedExercise({
              id: "we-2",
              setTargets: [{ reps: 8 }, { reps: 9 }, { reps: 10 }],
            }),
          ],
        ),
      ).toEqual([
        [{ reps: 10 }, { reps: 8 }, { reps: 8 }],
        [{ reps: 8 }, { reps: 9 }, { reps: 10 }],
      ]);
    });
  });

  describe("latestSessionSets", () => {
    const row = (
      exerciseId: string,
      setNumber: number,
      reps: number,
      recordedAt: string,
    ) => ({ exerciseId, setNumber, weightKg: 50, reps, recordedAt });

    it("keeps only the newest session's rows per exercise (older extra set numbers excluded)", () => {
      const monday = "2026-11-23T18:00:00.000Z";
      const tuesday = "2026-11-24T18:00:00.000Z";
      expect(
        latestSessionSets([
          row("ex-1", 1, 8, tuesday),
          row("ex-1", 2, 6, tuesday),
          row("ex-1", 3, 6, tuesday),
          row("ex-1", 4, 10, monday),
          row("ex-1", 5, 10, monday),
          row("ex-2", 1, 12, monday),
          row("ex-2", 2, 9, "not a date"),
        ]),
      ).toEqual({
        "ex-1": {
          1: { weightKg: 50, reps: 8 },
          2: { weightKg: 50, reps: 6 },
          3: { weightKg: 50, reps: 6 },
        },
        "ex-2": { 1: { weightKg: 50, reps: 12 } },
      });
    });

    it("matches the same instant written in another ISO form", () => {
      expect(
        latestSessionSets([
          row("ex-1", 1, 8, "2026-11-24T18:00:00Z"),
          row("ex-1", 2, 6, "2026-11-24T18:00:00.000Z"),
        ]),
      ).toEqual({
        "ex-1": {
          1: { weightKg: 50, reps: 8 },
          2: { weightKg: 50, reps: 6 },
        },
      });
      expect(latestSessionSets([])).toEqual({});
    });
  });

  describe("lastTimeHint", () => {
    it("is null for an exercise never logged", () => {
      expect(lastTimeHint({}, "kg")).toBeNull();
    });

    it("one weight: 'Last time 92.5 kg × 8, 6, 6, 5', in set order", () => {
      expect(
        lastTimeHint(
          {
            2: { weightKg: 92.5, reps: 6 },
            1: { weightKg: 92.5, reps: 8 },
            3: { weightKg: 92.5, reps: 6 },
            4: { weightKg: 92.5, reps: 5 },
          },
          "kg",
        ),
      ).toBe("Last time 92.5 kg × 8, 6, 6, 5");
    });

    it("different weights per set, in the user's unit", () => {
      expect(
        lastTimeHint(
          { 1: { weightKg: 100, reps: 5 }, 2: { weightKg: 90, reps: 8 } },
          "lb",
        ),
      ).toBe("Last time 220.5 lb × 5, 198.4 lb × 8");
    });

    it("bodyweight (no weight) shows reps only", () => {
      expect(
        lastTimeHint(
          { 1: { weightKg: 0, reps: 12 }, 2: { weightKg: 0, reps: 10 } },
          "kg",
        ),
      ).toBe("Last time 12, 10 reps");
    });
  });
});

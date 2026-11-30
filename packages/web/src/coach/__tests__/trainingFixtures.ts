import { vi } from "vitest";
import type { TrainingApi } from "../training/api";
import type { TrainingReview, WorkedRow } from "../training/types";

/** PER-142 fixtures: Sam's week from the canvas (C3, C3.1, C8). */

const row = (
  muscle: WorkedRow["muscle"],
  label: string,
  hardSets: number,
  volumeKg: number,
  level: WorkedRow["level"],
  pr = false,
): WorkedRow => ({
  muscle,
  label,
  credit: hardSets,
  hardSets,
  weeklyGuide: 10,
  ratio: Math.min(1, hardSets / 10),
  share: 10,
  level,
  volumeKg,
  pr,
});

export const REVIEW: TrainingReview = {
  window: "7d",
  timezone: "Europe/London",
  bodyType: "male",
  from: "2026-10-21",
  to: "2026-10-27",
  strengthFrom: "2026-09-30",
  worked: [
    row("quads", "Quads", 14, 6400, 4, true),
    row("back", "Back", 13, 4100, 4),
    row("chest", "Chest", 12, 3600, 4),
    row("glutes", "Glutes", 10, 5200, 4, true),
    row("hamstrings", "Hamstrings", 9, 3900, 3, true),
    row("shoulders", "Shoulders", 8, 1400, 3),
    row("arms", "Arms", 8, 900, 3),
    row("core", "Core", 6, 0, 4),
    row("calves", "Calves", 4, 1100, 3),
  ],
  strength: [
    {
      muscle: "quads",
      exerciseId: "squat",
      lift: "Barbell back squat",
      oneRepMaxKg: 160.3,
      change1RmPct: 4.2,
      record: true,
    },
    {
      muscle: "chest",
      exerciseId: "bench",
      lift: "Bench press",
      oneRepMaxKg: 110,
      change1RmPct: 1.6,
      record: false,
    },
    {
      muscle: "shoulders",
      exerciseId: "ohp",
      lift: "Overhead press",
      oneRepMaxKg: 62,
      change1RmPct: -2,
      record: false,
    },
    {
      muscle: "back",
      exerciseId: "row",
      lift: "Barbell row",
      oneRepMaxKg: null,
      change1RmPct: null,
      record: false,
    },
  ],
  prsHit: [
    {
      exerciseId: "hip",
      exerciseName: "Hip thrust",
      recordType: "max_weight",
      value: 160,
      achievedAt: "2026-10-24T08:00:00.000Z",
      sessionId: "s2",
      setId: "x2",
      muscles: ["glutes"],
    },
    {
      exerciseId: "squat",
      exerciseName: "Barbell back squat",
      recordType: "max_weight",
      value: 142.5,
      achievedAt: "2026-10-21T08:00:00.000Z",
      sessionId: "s1",
      setId: "x1",
      muscles: ["quads", "glutes"],
    },
    {
      exerciseId: "squat",
      exerciseName: "Barbell back squat",
      recordType: "3rm",
      value: 142.5,
      achievedAt: "2026-10-21T08:00:00.000Z",
      sessionId: "s1",
      setId: "x1",
      muscles: ["quads", "glutes"],
    },
    {
      exerciseId: "rdl",
      exerciseName: "Romanian deadlift",
      recordType: "max_weight",
      value: 130,
      achievedAt: "2026-10-21T09:00:00.000Z",
      sessionId: "s1",
      setId: "x3",
      muscles: ["hamstrings"],
    },
  ],
  totals: { workouts: 4, durationSeconds: 14700, volumeKg: 18600, sets: 84 },
  asOf: "2026-10-27T12:00:00.000Z",
};

export const EMPTY_REVIEW: TrainingReview = {
  ...REVIEW,
  worked: [],
  strength: [],
  prsHit: [],
  totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
};

/** A training-review read that answers `review` (an empty week by default). */
export function fakeTrainingApi(
  review: TrainingReview = EMPTY_REVIEW,
): TrainingApi & { review: ReturnType<typeof vi.fn> } {
  return { review: vi.fn(async () => review) };
}

import type { ExercisePerformanceSummary } from "./exercisePerformance";

/** `GET /exercises/:id/history` (PER-247): one exercise, workout by workout. */
export type ExerciseHistorySet = {
  id: string;
  weightKg: number | null;
  reps: number | null;
  /** Null when the set doesn't count towards a 1 rep max. */
  estimatedOneRepMaxKg: number | null;
  volumeKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
};

export type ExerciseHistoryWorkout = {
  id: string;
  name: string | null;
  startedAt: string;
  /** The person's local day, the one History files the workout under. */
  day: string;
  sets: ExerciseHistorySet[];
};

/** One workout on the chart. */
export type ExerciseHistoryPoint = {
  sessionId: string;
  startedAt: string;
  day: string;
  weightKg: number | null;
  reps: number | null;
  estimatedOneRepMaxKg: number | null;
  volumeKg: number | null;
  /** The longest in one set, and the workout's total. */
  bestDistanceMeters: number | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
};

export type ExerciseHistoryOverview = {
  workouts: number;
  longestDistanceMeters: number | null;
  longestDurationSeconds: number | null;
  performance: ExercisePerformanceSummary | null;
  /** The last 12 months, oldest first. */
  points: ExerciseHistoryPoint[];
};

export type ExerciseHistoryPage = {
  /** On the first page only. */
  overview: ExerciseHistoryOverview | null;
  /** Newest first. */
  workouts: ExerciseHistoryWorkout[];
  nextCursor: string | null;
};

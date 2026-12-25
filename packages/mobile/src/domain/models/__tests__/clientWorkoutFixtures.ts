import type {
  ClientWorkout,
  ClientWorkoutRow,
  FinishedExercise,
  FinishedWorkout,
  LoggedSet,
} from "@/domain/models/clientWorkout";
import type { WorkoutExercise } from "@/domain/models/workout";

/** PER-262: Sam Patel's Upper B, as the canvas (C14) draws it. */

export const clientWorkoutRow = (
  over: Partial<ClientWorkoutRow> = {},
): ClientWorkoutRow => ({
  workoutId: "w-ub",
  libraryWorkoutId: "w-ub",
  name: "Upper B",
  exerciseCount: 3,
  version: "library",
  programme: {
    programmeId: "p-lean",
    programmeAssignmentId: "pa-1",
    name: "Lean bulk",
    position: 1,
  },
  nextAssignmentId: null,
  isNext: false,
  openCount: 4,
  lastDone: null,
  ...over,
});

export const loggedSet = (
  reps: number | null,
  weightKg: number | null,
  over: Partial<LoggedSet> = {},
): LoggedSet => ({
  setNumber: 1,
  reps,
  weightKg,
  durationSeconds: null,
  distanceMeters: null,
  rpe: null,
  isPersonalRecord: false,
  belowPlan: false,
  ...over,
});

const planned = (...reps: number[]) =>
  reps.map((r) => ({ reps: r, repsMax: r, durationSeconds: null }));

export const finishedExercise = (
  over: Partial<FinishedExercise> = {},
): FinishedExercise => ({
  exerciseId: "ex-bench",
  name: "Bench press",
  supersetGroup: null,
  insteadOf: null,
  notes: null,
  planned: planned(8, 6, 6),
  sets: [loggedSet(8, 92.5), loggedSet(6, 92.5), loggedSet(6, 92.5)],
  ...over,
});

export const finishedWorkout = (
  over: Partial<FinishedWorkout> = {},
): FinishedWorkout => ({
  sessionId: "s-1",
  workoutId: "w-ub",
  currentWorkoutId: "w-ub",
  name: "Upper B",
  startedAt: "2026-10-22T17:00:00Z",
  completedAt: "2026-10-22T17:52:00Z",
  loggedBy: "client",
  durationSeconds: 3120,
  setsDone: 21,
  volumeKg: 8900,
  effort: 7,
  notes: null,
  exercises: [
    finishedExercise(),
    finishedExercise({
      exerciseId: "ex-curl",
      name: "Cable curl",
      notes: "Elbow was sore, stopped early.",
      planned: planned(12, 12),
      sets: [loggedSet(12, 20), loggedSet(8, 20, { belowPlan: true })],
    }),
  ],
  ...over,
});

export const workoutExercise = (
  id: string,
  name: string,
  sortOrder: number,
  reps: number[],
  over: Partial<WorkoutExercise> = {},
): WorkoutExercise => ({
  id: `we-${id}`,
  exerciseId: `ex-${id}`,
  sortOrder,
  supersetGroup: null,
  targetSets: reps.length,
  targetRepsMin: Math.min(...reps),
  targetRepsMax: Math.max(...reps),
  targetDurationSeconds: null,
  restSeconds: 60,
  notes: null,
  setTargets: reps.map((r) => ({ reps: r })),
  exercise: {
    id: `ex-${id}`,
    name,
    category: "",
    difficultyLevel: "",
    videoUrl: null,
    thumbnailUrl: null,
  },
  ...over,
});

const YES = { available: true, reason: null };

export const clientWorkout = (
  over: Partial<ClientWorkout> = {},
): ClientWorkout => ({
  revision: "rev-1",
  workout: {
    id: "w-ub",
    name: "Upper B",
    description: null,
    createdBy: "coach-1",
    visibility: "private",
    estimatedDurationMinutes: 55,
    exercises: [
      // Out of order on purpose: the screen sorts them.
      workoutExercise("curl", "Cable curl", 1, [12, 12]),
      workoutExercise("bench", "Bench press", 0, [8, 6, 6], {
        restSeconds: 150,
      }),
      workoutExercise("plank", "Plank", 2, [1, 1], {
        setTargets: undefined,
        targetDurationSeconds: 45,
        restSeconds: null,
      }),
    ],
    showInOwnerLibrary: true,
    createdAt: "",
    updatedAt: "",
  },
  version: "library",
  assignmentId: "wa-22",
  isNext: true,
  trainingNow: false,
  programme: {
    programmeId: "p-lean",
    programmeAssignmentId: "pa-1",
    name: "Lean bulk",
  },
  library: {
    workoutId: "w-ub",
    name: "Upper B",
    programmes: [{ programmeId: "p-lean", name: "Lean bulk" }],
    clientCount: 4,
  },
  differences: [],
  reach: {
    fromNowOn: YES,
    nextTime: YES,
    everyone: {
      ...YES,
      changes: [
        { clientId: "c-sam", name: "Sam Patel" },
        { clientId: "c-jade", name: "Jade Lee" },
        { clientId: "c-dan", name: "Dan Roy" },
      ],
      keepsOwn: [{ clientId: "c-bo", name: "Bo King" }],
    },
  },
  doneExerciseIds: [],
  otherWorkouts: [
    { workoutId: "w-ua", name: "Upper A", exerciseIds: ["ex-curl"] },
    { workoutId: "w-la", name: "Lower A", exerciseIds: ["ex-squat"] },
  ],
  lastTime: { status: "done", session: finishedWorkout() },
  ...over,
});

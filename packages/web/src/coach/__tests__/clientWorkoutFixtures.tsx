import { Route, Routes } from "react-router";
import { vi } from "vitest";
import { CheckinReviewContainer } from "../checkins/CheckinReviewContainer";
import { ClientPage } from "../clients/ClientPage";
import type { ClientWorkoutApi } from "../clients/workout/api";
import { ClientWorkoutContainer } from "../clients/workout/ClientWorkoutContainer";
import { FinishedWorkoutContainer } from "../clients/workout/FinishedWorkoutContainer";
import type {
  ClientWorkoutDetail,
  ClientWorkoutRow,
  FinishedExercise,
  FinishedSet,
  FinishedWorkout,
  SavedClientWorkout,
} from "../clients/workout/types";
import { SAM, exercise, workout } from "./libraryFixtures";

/** PER-262 fixtures: Sam's Upper B from the C13 boards. */

export const TRAINING = `/coach/clients/${SAM}/training`;
export const UPPER_B = `${TRAINING}/workouts/w-upper-b`;

export const set = (over: Partial<FinishedSet> = {}): FinishedSet => ({
  setNumber: 1,
  reps: 8,
  weightKg: null,
  durationSeconds: null,
  distanceMeters: null,
  rpe: null,
  isPersonalRecord: false,
  belowPlan: false,
  ...over,
});

export const done = (
  over: Partial<FinishedExercise> & { name: string },
): FinishedExercise => ({
  exerciseId: `ex-${over.name}`,
  supersetGroup: null,
  insteadOf: null,
  notes: null,
  planned: null,
  sets: [],
  ...over,
});

const planned = (reps: number, repsMax: number | null = null) => ({
  reps,
  repsMax,
  durationSeconds: null,
});

export function finished(over: Partial<FinishedWorkout> = {}): FinishedWorkout {
  return {
    sessionId: "s-1",
    workoutId: "w-upper-b",
    currentWorkoutId: "w-upper-b",
    name: "Upper B",
    startedAt: "2026-10-23T17:00:00.000Z",
    completedAt: "2026-10-23T18:02:00.000Z",
    loggedBy: "client",
    durationSeconds: 3720,
    setsDone: 9,
    volumeKg: 8400,
    effort: 8,
    notes: null,
    exercises: [
      done({
        name: "Bench press",
        planned: [planned(8), planned(6), planned(6)],
        sets: [
          set({ setNumber: 1, weightKg: 92.5, reps: 8 }),
          set({
            setNumber: 2,
            weightKg: 95,
            reps: 6,
            isPersonalRecord: true,
          }),
          set({ setNumber: 3, weightKg: 92.5, reps: 5, belowPlan: true }),
        ],
      }),
      done({
        name: "Cable curl",
        notes: "Elbow sore",
        insteadOf: { exerciseId: "ex-Barbell curl", name: "Barbell curl" },
        sets: [set({ reps: 12 })],
      }),
      done({ name: "Plank", planned: [planned(1)] }),
    ],
    ...over,
  };
}

export function opened(
  over: Partial<ClientWorkoutDetail> = {},
): ClientWorkoutDetail {
  return {
    revision: "r1",
    workout: workout({
      id: "w-upper-b",
      name: "Upper B",
      exercises: [
        exercise(),
        exercise({ name: "Cable curl", sortOrder: 1, targetSets: 2 }),
        exercise({ name: "Lateral raise", sortOrder: 2 }),
      ],
    }),
    version: "library",
    assignmentId: "wa-22",
    isNext: true,
    trainingNow: false,
    programme: {
      programmeId: "prog-lean",
      programmeAssignmentId: "pa-sam",
      name: "Lean bulk · Upper / Lower",
    },
    library: {
      workoutId: "w-upper-b",
      name: "Upper B",
      programmes: [
        { programmeId: "prog-lean", name: "Lean bulk · Upper / Lower" },
      ],
      clientCount: 4,
    },
    differences: [],
    reach: {
      fromNowOn: { available: true, reason: null },
      nextTime: { available: true, reason: null },
      everyone: {
        available: true,
        reason: null,
        changes: [
          { clientId: SAM, name: "Sam Patel" },
          { clientId: "c-jade", name: "Jade Okafor" },
          { clientId: "c-dan", name: "Dan Reid" },
        ],
        keepsOwn: [{ clientId: "c-bo", name: "Bo Lind" }],
      },
    },
    otherWorkouts: [
      {
        workoutId: "w-upper-a",
        name: "Upper A",
        exerciseIds: ["ex-Cable curl"],
      },
      { workoutId: "w-lower-a", name: "Lower A", exerciseIds: ["ex-Squat"] },
    ],
    lastTime: { status: "done", session: finished() },
    ...over,
  };
}

/** Sam already has their own version (C13g). */
export const ownVersion = (over: Partial<ClientWorkoutDetail> = {}) =>
  opened({
    version: "ongoing",
    differences: [
      {
        kind: "swapped",
        fromExerciseId: "ex-Barbell curl",
        fromName: "Barbell curl",
        toExerciseId: "ex-Cable curl",
        toName: "Cable curl",
      },
      {
        kind: "edited",
        exerciseId: "ex-Bench press",
        name: "Bench press",
        fields: ["reps"],
      },
    ],
    ...over,
  });

export function saved(
  over: Partial<SavedClientWorkout> = {},
): SavedClientWorkout {
  return {
    changeId: "ch-1",
    workoutId: "w-sam-upper-b",
    name: "Upper B",
    version: "ongoing",
    changes: [
      {
        kind: "swapped",
        fromExerciseId: "ex-Cable curl",
        fromName: "Cable curl",
        toExerciseId: "ex-incline",
        toName: "Incline DB press",
      },
    ],
    alsoChanged: [],
    clientsChanged: [{ clientId: SAM, name: "Sam Patel" }],
    clientsKept: [],
    ...over,
  };
}

export function row(over: Partial<ClientWorkoutRow> = {}): ClientWorkoutRow {
  return {
    workoutId: "w-upper-a",
    libraryWorkoutId: "w-upper-a",
    name: "Upper A",
    exerciseCount: 6,
    version: "library",
    programme: {
      programmeId: "prog-lean",
      programmeAssignmentId: "pa-sam",
      name: "Lean bulk · Upper / Lower",
      position: 0,
    },
    nextAssignmentId: "wa-23",
    isNext: false,
    openCount: 3,
    lastDone: null,
    ...over,
  };
}

export type FakeClientWorkoutApi = {
  [K in keyof ClientWorkoutApi]: ReturnType<typeof vi.fn>;
};

export function fakeClientWorkoutApi(
  over: Partial<FakeClientWorkoutApi> = {},
): FakeClientWorkoutApi {
  return {
    list: vi
      .fn()
      .mockResolvedValue({ workouts: [], sharing: { workouts: true } }),
    open: vi.fn().mockResolvedValue(opened()),
    save: vi.fn().mockResolvedValue(saved()),
    dropVersion: vi
      .fn()
      .mockResolvedValue(saved({ version: "library", changes: [] })),
    finished: vi.fn().mockResolvedValue(finished()),
    ...over,
  };
}

/**
 * The client's pages as the app routes them, for moving between them. In
 * `<main>`, as the site has it: links outside it are the site's menu.
 */
export const CLIENT_ROUTES = (
  <main>
    <Routes>
      <Route path="clients/:clientId/:tab?" element={<ClientPage />} />
      <Route
        path="clients/:clientId/training/workouts/:workoutId"
        element={<ClientWorkoutContainer />}
      />
      <Route
        path="clients/:clientId/training/sessions/:sessionId"
        element={<FinishedWorkoutContainer />}
      />
      <Route
        path="clients/:clientId/check-ins/:responseId"
        element={<CheckinReviewContainer />}
      />
    </Routes>
  </main>
);

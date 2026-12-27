import type { ApiError } from "@/shared/errors";
import type { Workout, WorkoutExerciseInput } from "./workout";

/**
 * PER-262 (canvas C14): a client's workouts as their coach opens, changes and
 * saves them, and a finished one as the coach reads it. The shapes are the API
 * contract's, except that a swap's two exercises are objects here.
 */

/**
 * Who gets a change (C14e), the same three as the website:
 * - `client`: this client only, from now on (their own version).
 * - `next`: this client only, just the next time.
 * - `everyone`: the Library copy, so every client using it.
 */
export type WorkoutChangeScope = "client" | "next" | "everyone";

/**
 * Whose copy the client has: the Library's, their own from now on, or one
 * made for the next time only.
 */
export type ClientWorkoutVersion = "library" | "ongoing" | "once";

export type ClientRef = { clientId: string; name: string };

/** The difference between two versions of a workout. */
export type ClientWorkoutChange =
  | {
      kind: "swapped";
      from: { exerciseId: string; name: string };
      to: { exerciseId: string; name: string };
    }
  | { kind: "added"; exerciseId: string; name: string }
  | { kind: "removed"; exerciseId: string; name: string }
  /** Sets, reps, a time, rest, the note or a superset. */
  | { kind: "edited"; exerciseId: string; name: string }
  /** The same exercises in another order (made on the website). */
  | { kind: "reordered" };

/** One row of `GET /trainers/me/clients/:clientId/workouts`. */
export type ClientWorkoutRow = {
  workoutId: string;
  libraryWorkoutId: string | null;
  name: string;
  exerciseCount: number;
  version: ClientWorkoutVersion;
  /** Null for a single workout. */
  programme: {
    programmeId: string;
    programmeAssignmentId: string;
    name: string;
    position: number;
  } | null;
  nextAssignmentId: string | null;
  isNext: boolean;
  openCount: number;
  /** Null when never done, or when the client doesn't share workouts. */
  lastDone: { sessionId: string; completedAt: string } | null;
};

export type ClientWorkouts = {
  workouts: ClientWorkoutRow[];
  sharing: { workouts: boolean };
};

export type ReachReason =
  | "no_open_workout"
  | "client_has_own_version"
  | "not_your_workout"
  | "library_copy_deleted";

export type Reach = { available: boolean; reason: ReachReason | null };

/** `GET /trainers/me/clients/:clientId/workouts/:workoutId`. */
export type ClientWorkout = {
  /** Sent back with a save; a 409 means the workout moved on. */
  revision: string;
  /** The workout the client has now. */
  workout: Workout;
  version: ClientWorkoutVersion;
  assignmentId: string | null;
  isNext: boolean;
  /** The client is in the middle of it (C14k). */
  trainingNow: boolean;
  programme: {
    programmeId: string;
    programmeAssignmentId: string;
    name: string;
  } | null;
  /** Null once the coach deleted the Library copy. */
  library: {
    workoutId: string;
    name: string;
    programmes: { programmeId: string; name: string }[];
    clientCount: number;
  } | null;
  /** What the client's version changes from the Library copy. */
  differences: ClientWorkoutChange[];
  reach: {
    fromNowOn: Reach;
    nextTime: Reach;
    everyone: Reach & { changes: ClientRef[]; keepsOwn: ClientRef[] };
  };
  /** The client's other workouts, for "Swap it in Upper A too". */
  /** Exercises the client has done in a finished workout, when they share them. */
  doneExerciseIds: string[];
  otherWorkouts: { workoutId: string; name: string; exerciseIds: string[] }[];
  lastTime: {
    status: "done" | "never" | "not_shared";
    session: FinishedWorkout | null;
  };
};

/** One set as it was logged. Weights are always kg. */
export type LoggedSet = {
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  rpe: number | null;
  isPersonalRecord: boolean;
  /** Fewer reps than planned: the orange sets. */
  belowPlan: boolean;
};

export type FinishedExercise = {
  exerciseId: string;
  name: string;
  supersetGroup: number | null;
  /** The planned exercise, when the client swapped it themself. */
  insteadOf: { exerciseId: string; name: string } | null;
  notes: string | null;
  /** The plan as it was that day; null when it can't be known. */
  planned:
    | {
        reps: number | null;
        repsMax: number | null;
        durationSeconds: number | null;
      }[]
    | null;
  /** Empty for an exercise that was planned but not done. */
  sets: LoggedSet[];
};

/** `GET /trainers/me/clients/:clientId/sessions/:sessionId`. */
export type FinishedWorkout = {
  sessionId: string;
  workoutId: string | null;
  /** What "Change this workout" opens; null when it's off their plan. */
  currentWorkoutId: string | null;
  name: string;
  startedAt: string;
  completedAt: string;
  loggedBy: "client" | "coach";
  durationSeconds: number;
  setsDone: number;
  volumeKg: number;
  /** 1 to 10, as the client gave it. */
  effort: number | null;
  notes: string | null;
  exercises: FinishedExercise[];
};

export type SaveClientWorkoutInput = {
  revision: string;
  scope: WorkoutChangeScope;
  /** The whole list, in order. */
  exercises: WorkoutExerciseInput[];
  /** The same swap in the client's other workouts. Not with `everyone`. */
  alsoSwap?: {
    fromExerciseId: string;
    toExerciseId: string;
    workoutIds: string[];
  }[];
  /** Opened from a chat message: the client's push waits for the reply. */
  replyFollows?: boolean;
};

/** What a save, or going back to the Library copy, changed. */
export type SavedClientWorkout = {
  /** The chat reply carries it, so the client gets one alert. */
  changeId: string;
  workoutId: string;
  name: string;
  version: ClientWorkoutVersion;
  changes: ClientWorkoutChange[];
  alsoChanged: { workoutId: string; name: string }[];
  clientsChanged: ClientRef[];
  clientsKept: ClientRef[];
};

/** A refused read or save, with the server's own code. */
export type ClientWorkoutError = ApiError & {
  serverCode?: string;
  /** 422 `invalid_reps_range`: the exercise it's about. */
  index?: number;
  /** 422 `exercise_not_found`. */
  exerciseIds?: string[];
};

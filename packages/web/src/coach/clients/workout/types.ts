import type { CoachWorkout, WorkoutExerciseInput } from "../../library/types";

/**
 * PER-262: the wire shapes for one client's workouts, as the server's API
 * contract on the ticket has them (version 1, 25 Dec 2026).
 */

/** Whose copy: the Library's, the client's own, or for one time only. */
export type WorkoutVersion = "library" | "ongoing" | "once";

/** One row of `GET /trainers/me/clients/:clientId/workouts`. */
export interface ClientWorkoutRow {
  workoutId: string;
  libraryWorkoutId: string | null;
  name: string;
  exerciseCount: number;
  version: WorkoutVersion;
  programme: {
    programmeId: string;
    programmeAssignmentId: string;
    name: string;
    position: number;
  } | null;
  nextAssignmentId: string | null;
  isNext: boolean;
  openCount: number;
  lastDone: { sessionId: string; completedAt: string } | null;
}

export interface ClientWorkouts {
  workouts: ClientWorkoutRow[];
  sharing: { workouts: boolean };
}

export type EditedField =
  | "sets"
  | "reps"
  | "duration"
  | "rest"
  | "notes"
  | "superset";

export type WorkoutChange =
  | {
      kind: "swapped";
      fromExerciseId: string;
      fromName: string;
      toExerciseId: string;
      toName: string;
    }
  | { kind: "added"; exerciseId: string; name: string }
  | { kind: "removed"; exerciseId: string; name: string }
  | {
      kind: "edited";
      exerciseId: string;
      name: string;
      fields: EditedField[];
    }
  | { kind: "reordered" };

export interface NamedClient {
  clientId: string;
  name: string;
}

export type ReachReason =
  | "no_open_workout"
  | "client_has_own_version"
  | "not_your_workout"
  | "library_copy_deleted";

interface ReachState {
  available: boolean;
  reason: ReachReason | null;
}

/** `GET /trainers/me/clients/:clientId/workouts/:workoutId`. */
export interface ClientWorkoutDetail {
  /** Opaque: sent back with a save, so an older copy can't win. */
  revision: string;
  workout: CoachWorkout;
  version: WorkoutVersion;
  assignmentId: string | null;
  isNext: boolean;
  trainingNow: boolean;
  programme: {
    programmeId: string;
    programmeAssignmentId: string;
    name: string;
  } | null;
  library: {
    workoutId: string;
    name: string;
    programmes: { programmeId: string; name: string }[];
    clientCount: number;
  } | null;
  /** From the Library copy to this one. */
  differences: WorkoutChange[];
  reach: {
    fromNowOn: ReachState;
    nextTime: ReachState;
    everyone: ReachState & { changes: NamedClient[]; keepsOwn: NamedClient[] };
  };
  otherWorkouts: { workoutId: string; name: string; exerciseIds: string[] }[];
  lastTime: {
    status: "done" | "never" | "not_shared";
    session: FinishedWorkout | null;
  };
  /**
   * The exercises the client has done before (C13c). Asked for on 25 Dec
   * 2026 and not in the contract yet: absent shows no tag.
   */
  doneExerciseIds?: string[];
}

export type SaveReach = "from_now_on" | "next_time" | "everyone";

export interface AlsoSwap {
  fromExerciseId: string;
  toExerciseId: string;
  workoutIds: string[];
}

/** `PUT /trainers/me/clients/:clientId/workouts/:workoutId`. */
export interface SaveClientWorkout {
  revision: string;
  reach: SaveReach;
  exercises: WorkoutExerciseInput[];
  alsoSwap?: AlsoSwap[];
  /** Opened from a message: the client's push waits for the reply. */
  replyFollows?: boolean;
}

export interface SavedClientWorkout {
  changeId: string;
  workoutId: string;
  name: string;
  version: WorkoutVersion;
  changes: WorkoutChange[];
  alsoChanged: { workoutId: string; name: string }[];
  clientsChanged: NamedClient[];
  clientsKept: NamedClient[];
}

export interface FinishedSet {
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  rpe: number | null;
  isPersonalRecord: boolean;
  belowPlan: boolean;
}

export interface PlannedSet {
  reps: number | null;
  repsMax: number | null;
  durationSeconds: number | null;
}

export interface FinishedExercise {
  exerciseId: string;
  name: string;
  supersetGroup: number | null;
  insteadOf: { exerciseId: string; name: string } | null;
  notes: string | null;
  planned: PlannedSet[] | null;
  sets: FinishedSet[];
}

/** `GET /trainers/me/clients/:clientId/sessions/:sessionId`. */
export interface FinishedWorkout {
  sessionId: string;
  workoutId: string | null;
  /** What "Change this workout" opens; null once it has left their plan. */
  currentWorkoutId: string | null;
  name: string;
  startedAt: string;
  completedAt: string;
  loggedBy: "client" | "coach";
  durationSeconds: number;
  setsDone: number;
  volumeKg: number;
  effort: number | null;
  notes: string | null;
  exercises: FinishedExercise[];
}

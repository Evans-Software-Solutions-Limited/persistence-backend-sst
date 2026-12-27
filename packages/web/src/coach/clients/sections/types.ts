import type { SharingAreas } from "../../api/types";
import type { WorkoutChange } from "../workout/types";

/**
 * PER-159: wire shapes for the coach client Overview (C3) and Training (C3.1)
 * sections. The three new reads are under `coaching/clientSections` in
 * microservices/core; the rest are existing reads (the Client Detail
 * aggregate and the body trend).
 */

/** `GET /trainers/me/clients/:clientId/training-week`. */
export interface TrainingWeek {
  timezone: string;
  /** YYYY-MM-DD, the client's local days. */
  from: string;
  to: string;
  days: {
    date: string;
    sessions: { id: string; name: string }[];
    record: { exerciseName: string; recordType: string; value: number } | null;
  }[];
  /** Newest first. */
  sessions: {
    id: string;
    name: string;
    date: string;
    startedAt: string;
    durationSeconds: number;
    volumeKg: number;
    sets: number;
    record: boolean;
  }[];
  totals: {
    workouts: number;
    durationSeconds: number;
    volumeKg: number;
    sets: number;
  };
  prs: number;
  /** This coach's sessions-per-week target (C3.9), or null. */
  sessionsTarget: number | null;
  asOf: string;
}

/** `GET /trainers/me/clients/:clientId/habits-week`. */
export interface HabitsWeek {
  from: string;
  to: string;
  habits: {
    goalId: string;
    category: string;
    label: string;
    targetValue: number | null;
    unit: string;
    daysDone: number;
    days: boolean[];
  }[];
  asOf: string;
}

export type CoachChangeKind =
  | "programme_added"
  | "workout_added"
  | "workout_swapped"
  | "workout_removed";

/** `GET /trainers/me/clients/:clientId/coach-changes`. */
export interface CoachChanges {
  changes: {
    kind: CoachChangeKind;
    at: string;
    name: string | null;
    fromName: string | null;
    /**
     * PER-262: a `workout_swapped` made in one client's workout names the
     * workout and what changed in it.
     */
    workoutName?: string | null;
    changes?: WorkoutChange[];
  }[];
  asOf: string;
}

/** The parts of `GET /trainers/me/clients/:clientId` these sections read. */
export interface ClientDetailSlice {
  /**
   * PER-212: what the client lets this coach see, per area. Absent from an
   * older server. PER-225 shows it in Settings; an area that is off reads
   * "Not shared" wherever it would show.
   */
  sharing?: SharingAreas;
  /** PER-203: the header's facts. `clientSince` is absent from an older API. */
  client?: {
    ageYears: number | null;
    heightCm: number | null;
    clientSince?: string | null;
  };
  goal: {
    id: string;
    title: string;
    targetDate: string | null;
    weight: {
      startKg: number | null;
      nowKg: number | null;
      targetKg: number | null;
    };
  } | null;
  /** Recent personal records, newest first. */
  prs: {
    type: string;
    exerciseName: string;
    value: number;
    unit: string;
    achievedAt: string | null;
  }[];
  /** This coach's notes on the client, newest first. */
  notes: {
    id: string;
    noteType: string;
    title: string;
    content: string;
    createdAt: string;
  }[];
}

/** One `GET /clients/:clientId/body-trend` point (oldest first). */
export interface BodyTrendPoint {
  date: string;
  weightKg: number | null;
  bodyFat: number | null;
}

/**
 * PER-221 (C10f): one `GET /trainers/me/clients/:clientId/expected-week`.
 * Programme work has no dates, so the week is the rolling 7 days the This
 * week band uses.
 */
export interface ExpectedWeek {
  /** The Next workout against the weekly target; null with neither. */
  workout: ExpectedWorkout | null;
  /** One row per form: open first, then the next sends, then done. */
  forms: ExpectedForm[];
  asOf: string;
}

export interface ExpectedWorkout {
  /** Next in programme order; null once the week's target is met. */
  name: string | null;
  programmeName: string | null;
  /** Sessions in the last 7 days; null when training isn't tracked. */
  done: number | null;
  /** Sessions per week; null with no target. */
  target: number | null;
  status: "notYet" | "done";
}

export interface ExpectedForm {
  formId: string;
  title: string;
  status: "outstanding" | "overdue" | "notSent" | "done";
  sentAt: string | null;
  dueAt: string | null;
  /** Outstanding: the next reminder still to go out. */
  reminderAt: string | null;
  /** Not sent yet: when the rule next sends it. */
  nextSendAt: string | null;
  doneAt: string | null;
}

/**
 * PER-159: the coach client Overview (C3) and Training tab (C3.1) reads
 * added for the sections no other read served. The backend emits camelCase,
 * so the wire shape IS the domain shape (microservices/core
 * `coaching/clientSections`). Both are cached per coach and client so the
 * sections show offline.
 */

/** `GET /trainers/me/clients/:clientId/training-week`. */
export type CoachClientTrainingWeek = {
  timezone: string;
  /** YYYY-MM-DD, the client's local days. */
  from: string;
  to: string;
  /** Each of the 7 days, oldest first. */
  days: {
    date: string;
    sessions: { id: string; name: string }[];
    record: { exerciseName: string; recordType: string; value: number } | null;
  }[];
  /** Newest first. */
  sessions: {
    id: string;
    /** PER-191: the workout it ran (absent from an older server). */
    workoutId?: string | null;
    /**
     * PER-191: the slot of this coach's sequence programme it completed
     * (absent from an older server, null for none).
     */
    programmeSlot?: { assignmentId: string; sequenceIndex: number } | null;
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
};

export type CoachChangeKind =
  | "programme_added"
  | "workout_added"
  | "workout_swapped"
  | "workout_removed";

/** `GET /trainers/me/clients/:clientId/coach-changes`. */
export type CoachClientChanges = {
  /** Newest first. */
  changes: {
    kind: CoachChangeKind;
    at: string;
    name: string | null;
    fromName: string | null;
  }[];
  asOf: string;
};

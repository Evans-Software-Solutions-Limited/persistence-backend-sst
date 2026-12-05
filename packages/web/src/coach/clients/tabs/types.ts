/**
 * PER-218: wire shapes for the client Body, Habits and Notes tabs (C3.5a,
 * C3.5c, C3.8a). Body reads the existing measurement list and body trend;
 * Habits reads habits-week over 28 days; Notes reads the notes timeline.
 */

/** One `GET /trainers/me/clients/:clientId/measurements` row (newest first). */
export interface Measurement {
  id: string;
  /** ISO time the measurement was taken. */
  measuredAt: string | null;
  /** Numbers arrive as strings (Postgres numeric), or null. */
  weightKg: string | number | null;
  bodyFatPercentage: string | number | null;
  chestCm: string | number | null;
  waistCm: string | number | null;
  hipsCm: string | number | null;
  leftArmCm: string | number | null;
  rightArmCm: string | number | null;
  leftThighCm: string | number | null;
  rightThighCm: string | number | null;
  /** Set when a coach logged it for the client. */
  loggedByUserId?: string | null;
}

/** The body `POST /trainers/me/clients/:clientId/measurements` takes. */
export interface MeasurementInput {
  weightKg?: number;
  bodyFatPercentage?: number;
  chestCm?: number;
  waistCm?: number;
  hipsCm?: number;
  leftArmCm?: number;
  rightArmCm?: number;
  leftThighCm?: number;
  rightThighCm?: number;
}

/** `GET /trainers/me/clients/:clientId/habits-week?days=28`. */
export interface HabitsMonth {
  from: string;
  to: string;
  habits: {
    goalId: string;
    category: string;
    label: string;
    targetValue: number | null;
    unit: string;
    /** Absent from an API before PER-218. */
    period?: "daily" | "weekly";
    /** True when this coach set the habit; absent before PER-218. */
    setByYou?: boolean;
    daysDone: number;
    /** One per day in the window, oldest first. */
    days: boolean[];
    /**
     * Gym (weekly count) habits only: completed sessions on each day, oldest
     * first. The server's weekMet counts sessions, not days.
     */
    sessions?: number[];
  }[];
  asOf: string;
}

export type NoteKind = "private" | "brief" | "session";

/** `GET /trainers/me/clients/:clientId/notes-timeline`. */
export interface NotesTimeline {
  entries: { id: string; kind: NoteKind; at: string; text: string }[];
  asOf: string;
}

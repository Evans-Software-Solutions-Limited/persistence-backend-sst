/**
 * PER-189 (C3.5d): the coach's read of one client's habits,
 * `GET /trainers/me/clients/:clientId/habits-week?days=28` (PER-218's
 * route, the same one the coach web Habits tab reads). The wire shape is
 * the domain shape.
 *
 * Backend source of truth:
 *   microservices/core/src/application/coaching/clientSections/clientSectionsModels.ts
 *   (`habitsWeekModel`).
 */
export type CoachClientHabit = {
  goalId: string;
  category: string;
  label: string;
  targetValue: number | null;
  unit: string;
  /** Absent from an API before PER-218. */
  period?: "daily" | "weekly";
  /** True when this coach set the habit. */
  setByYou?: boolean;
  daysDone: number;
  /** One per day in the window, oldest first. */
  days: boolean[];
  /**
   * Gym (weekly count) habits only: completed sessions on each day, oldest
   * first. The server's weekMet counts sessions, not days.
   */
  sessions?: number[];
};

export type CoachClientHabits = {
  /** YYYY-MM-DD, the window's first and last day (the client's days). */
  from: string;
  to: string;
  habits: CoachClientHabit[];
  asOf: string;
};

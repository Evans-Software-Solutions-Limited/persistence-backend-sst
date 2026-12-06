/**
 * Per-area adherence, as the server's one calculation returns it (PER-114
 * `computeAdherence`, Linear "Backend design B" D2/D3). Read by PER-127's
 * screens; the phone never recalculates it. An area key is present only when
 * the coach tracks that area, and areas are never blended into one score.
 */

export type TrainingState = "met" | "behind" | "noTarget";

export type TrainingAdherence = {
  from: string;
  to: string;
  /** sessions_per_week; null = no target set. */
  target: number | null;
  done: number;
  /** e.g. "3 of 4 in the last 7 days". */
  label: string;
  state: TrainingState;
};

export type CalorieDayResult =
  | "on"
  | "over"
  | "under"
  | "notLogged"
  | "noTarget"
  | "beforeCoaching";

export type CalorieDay = {
  /** `YYYY-MM-DD` in the athlete's time zone. */
  date: string;
  kcal: number | null;
  targetKcal: number | null;
  result: CalorieDayResult;
};

export type CalorieAdherence = {
  from: string;
  to: string;
  daysOnTarget: number;
  daysCounted: number;
  daysNotLogged: number;
  daysOver?: number;
  daysUnder?: number;
  /** Oldest first, one per day (yesterday back 6). */
  perDay?: CalorieDay[];
};

/** Roster and client detail `adherenceByArea`. */
export type AdherenceByArea = {
  training?: Pick<TrainingAdherence, "done" | "target" | "label" | "state">;
  calories?: Pick<
    CalorieAdherence,
    "daysOnTarget" | "daysCounted" | "daysNotLogged"
  >;
};

/** PER-222: the newest weekly check-in sent in the last 7 days. */
export type WeekCheckIn = {
  state: "done" | "waiting" | "missed";
  formTitle: string;
  sentAt: string;
  dueAt: string | null;
  submittedAt: string | null;
  late: boolean;
  reviewed: boolean;
};

/** PER-222: one-off and intake forms the client still owes. */
export type WeekForms = {
  outstanding: number;
  newest: { title: string; sentAt: string } | null;
};

/**
 * Client detail `last7Days`. PER-222 (C10m): the server's check-in, forms,
 * Next and calories pill, computed once server-side (`clientWeek.ts`). Each
 * is absent from an older server or cache, and null when there is nothing to
 * show (or the server couldn't read it).
 */
export type Last7Days = {
  training: TrainingAdherence | null;
  calories: CalorieAdherence | null;
  checkIn?: WeekCheckIn | null;
  forms?: WeekForms | null;
  nextWorkout?: string | null;
  caloriesOnTrack?: boolean | null;
};

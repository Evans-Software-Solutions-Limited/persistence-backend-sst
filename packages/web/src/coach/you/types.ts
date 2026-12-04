/**
 * PER-217 (C9a): `GET /trainers/me/practice` (coaching/practice on the
 * server). Adherence isn't here: the page reads it per area from Today.
 */
export interface PracticeSummary {
  timezone: string;
  month: {
    from: string;
    to: string;
    previousFrom: string;
    previousTo: string;
  };
  trainer: { name: string; coachSince: string | null };
  activeClients: { count: number; previous: number };
  retention: {
    pct: number | null;
    windowDays: number;
    left: { month: string | null; count: number };
  };
  records: { count: number; names: string[] };
  checkIns: {
    answered: number;
    reviewed: number;
    avgReplyMinutes: number | null;
  };
  seats: { used: number; limit: number | null; plan: string | null };
  asOf: string;
}

/** The parts of `GET /users/me/recap?period=week` the page shows. */
export interface WeekRecap {
  totals: {
    workouts: number;
    durationSeconds: number;
    volumeKg: number;
    sets: number;
  };
  records: unknown[];
}

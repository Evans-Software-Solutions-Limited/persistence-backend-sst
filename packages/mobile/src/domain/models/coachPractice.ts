/**
 * PER-216 (C2c): `GET /trainers/me/practice`, the coach's "Your practice"
 * numbers for this local month (PER-217 built the read for the web You
 * place; the iPhone Coach You shares it). The phone keeps the last answer in
 * `cached_coach_practice`, so You opens offline.
 *
 * Adherence isn't here: Coach You reads it per area from Today's strip
 * (`CoachTodayPayload.strip`), never as one blended score (Brad, 3 Dec).
 */
export type CoachPractice = {
  timezone: string;
  month: {
    /** First day of this local month, "YYYY-MM-DD". */
    from: string;
    to: string;
    /** First day of last month, "YYYY-MM-DD". */
    previousFrom: string;
    previousTo: string;
  };
  trainer: { name: string; coachSince: string | null };
  /** Active clients now, and at the start of this month. */
  activeClients: { count: number; previous: number };
  retention: {
    /** Percent of clients kept over `windowDays`; null with nobody to count. */
    pct: number | null;
    windowDays: number;
    left: { month: string | null; count: number };
  };
  /** Client records set this month. */
  records: { count: number; names: string[] };
  checkIns: {
    answered: number;
    reviewed: number;
    avgReplyMinutes: number | null;
  };
  /** Seats as the seat cap counts them, and the live plan. */
  seats: { used: number; limit: number | null; plan: string | null };
  setup: { steps: { key: string; done: boolean }[]; done: number };
  asOf: string;
};

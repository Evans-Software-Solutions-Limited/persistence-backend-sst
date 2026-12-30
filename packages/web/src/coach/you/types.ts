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
  /** C9a "Setup checklist", worked out from data that already exists. */
  setup: { steps: { key: SetupStepKey; done: boolean }[]; done: number };
  asOf: string;
}

export type SetupStepKey =
  | "profile"
  | "plan"
  | "inviteCode"
  | "firstClient"
  | "programme"
  | "notifications";

/**
 * The coach's own live programme, from `GET /users/me/home`
 * (`activeProgramme`). Week progress only: the page shows no dates.
 */
export interface OwnProgramme {
  name: string;
  weekOfProgramme: { week: number; of: number | null };
  assignedByName: string | null;
  /** The assigner's user id: "set by you" is decided by this, not the name. */
  assignedById: string | null;
}

/**
 * `GET /subscriptions/me/management`: where the coach manages their plan
 * (RevenueCat's `management_url`) and which store bills it. Null when there's
 * no active subscription with a link.
 */
export interface SubscriptionManagement {
  managementUrl: string;
  store: string | null;
}

/** A plan bought by card on this website: cancelled here, not in a store. */
export interface WebPlan {
  id: string;
  /** The next renewal, or the last day once `cancelled`. */
  periodEndsAt: string | null;
  cancelled: boolean;
  /** The last payment failed: the workspace is closed until it's paid. */
  pastDue: boolean;
}

/** Where a plan is managed: a store's page, this website, or neither. */
export interface PlanManagement {
  link: SubscriptionManagement | null;
  webPlan: WebPlan | null;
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

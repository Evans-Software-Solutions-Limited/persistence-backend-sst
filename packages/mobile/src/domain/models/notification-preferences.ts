/**
 * Notification preferences domain model — the per-type opt-in map backing
 * the Preferences screen (09.4) and the first-open default write.
 *
 * Spec: specs/09-notifications-social/design.md § Frontend —
 *       NotificationPreferencesPresenter (Revised 2026-06-07)
 *       requirements.md STORY-003
 *
 * Backend contract (PR #81): `POST /notifications/preferences` validates
 * every key against the `NOTIFICATION_TYPES` enum and 400s on an unknown
 * key, then atomically JSONB-merges the partial. `GET` applies defaults for
 * missing keys (empty column reads as "all enabled") and drops stale keys.
 * So the client preference map is keyed by the known types only — sending an
 * unregistered key (e.g. a streak type still on the forward-compat path)
 * would be rejected. The M8 Coach Mode Phase 3 on-behalf types were added to
 * both sides (backend enum + this union) together, so they validate.
 */

import type { NotificationType } from "./notification";
import { NOTIFICATION_TYPES } from "./notification";
import { t } from "@persistence/i18n";

/**
 * Per-type opt-in map. Partial because both the wire payload (a partial
 * merge) and a freshly-defaulted column may omit keys. Read sites should
 * treat a missing key as opted-in (the backend default), via
 * `isTypeEnabled`.
 */
export type NotificationPreferences = Partial<
  Record<NotificationType, boolean>
>;

/**
 * A category grouping for the Preferences screen. Data-driven: registering
 * a new notification type later means adding its value to the relevant
 * `types` array here (and the enum + icon map) — a one-line additive
 * change, per the enum-extension contract.
 *
 * Groupings reconciled to the 9 shipped types (Revised 2026-06-07).
 * design.md's original Streaks/Goals/Trainer/Nutrition groupings were
 * built on the not-yet-shipped taxonomy; these mirror the live producers.
 */
export type NotificationCategory = {
  title: string;
  types: NotificationType[];
};

export const CATEGORIES: readonly NotificationCategory[] = [
  {
    get title() {
      return t("account:notices.group.workouts");
    },
    types: ["workout_assigned", "workout_reminder"],
  },
  {
    get title() {
      return t("account:notices.group.goals");
    },
    types: ["goal_milestone"],
  },
  {
    get title() {
      return t("account:notices.group.trainer");
    },
    types: [
      "pt_request",
      "pt_accepted",
      "physio_request",
      "physio_accepted",
      "trainer_feedback",
      // M8 Coach Mode Phase 3 — coach on-behalf / assignment events. Grouped
      // here (rather than split across Workouts/Goals) because every one is a
      // "your coach did X for you" notification; a single coach bucket is the
      // clearer mental model than scattering them by domain.
      "goal_assigned_by_trainer",
      "workout_logged_on_behalf",
      "measurement_logged_on_behalf",
      "nutrition_target_set_by_trainer",
      // M17 Send brief — coach → client free-text brief.
      "coach_brief",
      // Trainer-client-caps — trainer-facing "a client couldn't join, your
      // plan is full" nudge.
      "trainer_client_limit_reached",
      // Coach Mode Phase 8 (invite/QR) — athlete-facing "your coach accepted
      // your request" confirmation.
      "coach_request_accepted",
    ],
  },
  {
    get title() {
      return t("account:notices.group.social");
    },
    types: ["friend_request"],
  },
];

/** Sent only to coaches: a client joined, accepted, or hit the plan's cap. */
export const COACH_ONLY_TYPES: readonly NotificationType[] = [
  "pt_accepted",
  "physio_accepted",
  "trainer_client_limit_reached",
];

/** Sent only to an athlete who has (or is joining) a coach. */
export const COACHED_ATHLETE_TYPES: readonly NotificationType[] = [
  "trainer_feedback",
  "goal_assigned_by_trainer",
  "workout_logged_on_behalf",
  "measurement_logged_on_behalf",
  "nutrition_target_set_by_trainer",
  "coach_brief",
  "coach_request_accepted",
];

/** Either side of a coaching request (a coach's invite, a client's code). */
export const COACHING_REQUEST_TYPES: readonly NotificationType[] = [
  "pt_request",
  "physio_request",
];

/** Who is looking at the Preferences screen. */
export type PreferencesAudience = {
  /** On a coach plan (can switch to coach mode). */
  isCoach: boolean;
  /** Has at least one coach. */
  hasCoach: boolean;
};

/**
 * The categories this user should see: coach-only toggles for coaches,
 * coached-athlete toggles for athletes with a coach, coaching requests for
 * either. A category left empty is dropped.
 */
export function categoriesFor(
  audience: PreferencesAudience,
): NotificationCategory[] {
  const shown = (type: NotificationType): boolean => {
    if (COACH_ONLY_TYPES.includes(type)) return audience.isCoach;
    if (COACHED_ATHLETE_TYPES.includes(type)) return audience.hasCoach;
    if (COACHING_REQUEST_TYPES.includes(type)) {
      return audience.isCoach || audience.hasCoach;
    }
    return true;
  };
  return CATEGORIES.map((c) => ({
    title: c.title,
    types: c.types.filter(shown),
  })).filter((c) => c.types.length > 0);
}

/**
 * Default opt-in map. Every known type defaults ON — mirrors the
 * backend's read-path default (an empty `notification_preferences`
 * column reads as "all enabled"). Written on first open of the
 * Preferences screen (STORY-003 AC 3.7) so the stored column matches the
 * UI from the first interaction.
 */
export const DEFAULT_OPT_IN: NotificationPreferences = Object.freeze(
  NOTIFICATION_TYPES.reduce<Record<NotificationType, boolean>>(
    (acc, type) => {
      acc[type] = true;
      return acc;
    },
    {} as Record<NotificationType, boolean>,
  ),
);

/**
 * Resolve whether a type is enabled, applying the backend's
 * default-true semantics for any key absent from the stored map.
 */
export function isTypeEnabled(
  preferences: NotificationPreferences,
  type: NotificationType,
): boolean {
  return preferences[type] ?? true;
}

/**
 * Normalise an arbitrary wire object (the GET / POST response JSONB) into
 * a `NotificationPreferences` keyed only by known types. Unknown / stale
 * keys are dropped (the backend already reconciles, but the client
 * defends too); non-boolean values are ignored. Keeps the local cache
 * honest regardless of server drift.
 */
export function normalizePreferences(
  raw: Record<string, unknown> | null | undefined,
): NotificationPreferences {
  const out: NotificationPreferences = {};
  if (!raw) return out;
  for (const type of NOTIFICATION_TYPES) {
    const value = raw[type];
    if (typeof value === "boolean") {
      out[type] = value;
    }
  }
  return out;
}

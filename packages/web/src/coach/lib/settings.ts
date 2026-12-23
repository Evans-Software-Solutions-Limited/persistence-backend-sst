import { CLIENT_SETTINGS_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import type { ClientSettings, SettingsPatch } from "../api/types";

/** C3.9 settings changes, kept pure for the container's optimistic update. */

export const DEFAULT_SESSIONS_PER_WEEK = 3;

export function clampSessions(n: number): number {
  const { sessionsPerWeekMin: min, sessionsPerWeekMax: max } =
    CLIENT_SETTINGS_LIMITS;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Turning training tracking on needs a target; start at three a week. */
export function trainingPatch(
  settings: ClientSettings,
  on: boolean,
): SettingsPatch {
  return on && settings.sessionsPerWeek === null
    ? { trackTraining: true, sessionsPerWeek: DEFAULT_SESSIONS_PER_WEEK }
    : { trackTraining: on };
}

export function applyPatch(
  settings: ClientSettings,
  patch: SettingsPatch,
): ClientSettings {
  return {
    ...settings,
    ...(patch.trackTraining !== undefined
      ? { trackTraining: patch.trackTraining }
      : {}),
    ...(patch.trackCalories !== undefined
      ? { trackCalories: patch.trackCalories }
      : {}),
    ...(patch.sessionsPerWeek !== undefined
      ? { sessionsPerWeek: patch.sessionsPerWeek }
      : {}),
    ...(patch.alertMode !== undefined ? { alertMode: patch.alertMode } : {}),
    features: { ...settings.features, ...(patch.features ?? {}) },
  };
}

/** True when none of the settings `patch` changes moved between two reads. */
export function untouchedBy(
  patch: SettingsPatch,
  before: ClientSettings,
  latest: ClientSettings,
): boolean {
  const scalar = (
    ["trackTraining", "trackCalories", "sessionsPerWeek", "alertMode"] as const
  ).every((k) => patch[k] === undefined || before[k] === latest[k]);
  const features = Object.keys(patch.features ?? {}).every(
    (k) =>
      before.features[k as keyof ClientSettings["features"]] ===
      latest.features[k as keyof ClientSettings["features"]],
  );
  return scalar && features;
}

// ─── PER-208 (C3.9a) · Coaching details ─────────────────────────────────────

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export interface CoachingDetail {
  label: string;
  value: string;
}

export interface CoachingFacts {
  /** When coaching with this coach began (ISO), from the Client Detail read. */
  since?: string | null;
  delivery?: "in_person" | "online" | null;
  /** Where an in-person client trains ("Studio A"). */
  place?: string | null;
  /** The coach's plan's client cap; null when unknown or uncapped. */
  seatLimit?: number | null;
}

/** "4 Aug 2026", or null for a missing or bad date. */
export function sinceDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const locale = displayLocale();
  return locale === undefined
    ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
    : d.toLocaleDateString(locale, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

/**
 * The C3.9a "Coaching" rows: Client since, Type and Seat, in the board's
 * order. A row shows only when its fact is known. The board's Tag row has no
 * data behind it yet, so it isn't drawn.
 */
export function coachingDetails(f: CoachingFacts): CoachingDetail[] {
  const rows: CoachingDetail[] = [];
  const since = sinceDate(f.since);
  if (since) {
    rows.push({
      label: t("webCoachTools:coachSettings.clientSince"),
      value: since,
    });
  }
  if (f.delivery === "in_person") {
    const place = f.place?.trim();
    const inPerson = t("webCoachTools:say.inPerson");
    rows.push({
      label: t("webCoachTools:coachSettings.type"),
      value: place ? `${inPerson} · ${place}` : inPerson,
    });
  } else if (f.delivery === "online") {
    rows.push({
      label: t("webCoachTools:coachSettings.type"),
      value: t("webCoachTools:coachSettings.online"),
    });
  }
  if (typeof f.seatLimit === "number" && f.seatLimit > 0) {
    rows.push({
      label: t("webCoachTools:coachSettings.seat"),
      value: t("webCoachTools:coachSettings.seatOf", { limit: f.seatLimit }),
    });
  }
  return rows;
}

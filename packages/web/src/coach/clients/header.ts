import { currentLanguage, t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import type { FormResponse } from "../api/types";

/**
 * PER-203: the client header's meta line (K2a): "Age 27 · 181 cm · Lean
 * bulk week 6 of 12 · client since Aug · active 2h ago". Each part shows
 * only when it's known.
 */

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

/**
 * The roster's "Lean bulk · Wk 6 / 12" as the canvas words it: "Lean bulk
 * week 6 of 12" ("Cut week 4" with no set length). Any other label is kept.
 */
export function programmePhrase(label: string | null): string | null {
  if (!label) return null;
  const m = /^(.+) · Wk (\d+)(?: \/ (\d+))?$/.exec(label);
  if (!m) return label;
  return m[3]
    ? t("webCoach:clientPage.programmeWeekOf", {
        name: m[1],
        week: m[2],
        weeks: m[3],
      })
    : t("webCoach:clientPage.programmeWeek", { name: m[1], week: m[2] });
}

/** "client since Aug"; a start in an earlier year adds it: "since Aug 2025". */
export function clientSince(
  iso: string | null | undefined,
  now: number = Date.now(),
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const month =
    currentLanguage() === "en"
      ? MONTHS[d.getMonth()]!
      : d.toLocaleDateString(displayLocale(), { month: "short" });
  const date =
    d.getFullYear() === new Date(now).getFullYear()
      ? month
      : `${month} ${d.getFullYear()}`;
  return t("webCoach:clientPage.since", { date });
}

export interface HeaderFacts {
  ageYears?: number | null;
  heightCm?: number | null;
  clientSince?: string | null;
}

/** The meta line's parts, in the canvas order. */
export function headerMeta(
  programLabel: string | null,
  facts: HeaderFacts | null | undefined,
  active: string | null,
  now: number = Date.now(),
): string {
  return [
    facts?.ageYears != null
      ? t("webCoach:clientPage.age", { age: facts.ageYears })
      : null,
    facts?.heightCm != null ? `${Math.round(facts.heightCm)} cm` : null,
    programmePhrase(programLabel),
    clientSince(facts?.clientSince, now),
    active ? t("webCoach:clientPage.activeAgo", { time: active }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The Check-ins tab's count: check-ins the coach hasn't reviewed yet. */
export function unreviewedCount(
  responses: readonly Pick<FormResponse, "reviewedAt">[] | undefined,
): number {
  return responses ? responses.filter((r) => !r.reviewedAt).length : 0;
}

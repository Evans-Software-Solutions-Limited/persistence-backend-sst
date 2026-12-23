import { currentLanguage, formatNumber, t } from "@persistence/i18n";
import { displayLocale, volumeInUnit, type WeightUnit } from "@/shared/utils";

/**
 * Pure display formatters for the workout-detail history block. Kept out of
 * the presenter so they're unit-testable without rendering (the presenter
 * imports these).
 *
 * `formatVolumeKg` renders the caller's `weightUnit` preference (device-QA
 * #8b) via the shared `volumeInUnit` helper — `kg` passes through unchanged
 * (identical output to before this was threaded), `lb` converts. Thousands
 * are grouped with the file's own deterministic `groupThousands` (not
 * `toLocaleString`, which varies by locale) in both units.
 *
 * Spec: specs/milestones/WORKOUT-AUTHORING-V2/design.md § 10 (History block)
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * "Today" / "Yesterday" / "3d ago" / "2w ago" / "5mo ago" / "1y ago" from an
 * ISO timestamp. Returns null for an unparseable / empty input so the caller
 * can omit the stat rather than render "NaN". `now` is injectable for tests.
 */
export function formatRelativeDay(
  iso: string | null,
  now: number = Date.now(),
): string | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const days = Math.floor((now - then) / MS_PER_DAY);
  if (days <= 0) return t("train:workout.date.today");
  if (days === 1) return t("train:workout.date.yesterday");
  if (days < 7) return t("train:workout.date.daysAgo", { number: days });
  if (days < 30) {
    return t("train:workout.date.weeksAgo", { number: Math.floor(days / 7) });
  }
  if (days < 365) {
    return t("train:workout.date.monthsAgo", { number: Math.floor(days / 30) });
  }
  return t("train:workout.date.yearsAgo", { number: Math.floor(days / 365) });
}

/** "Mar 21" ("21. März" in German) — short date from an ISO timestamp. */
export function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(displayLocale("en-US"), {
    month: "short",
    day: "numeric",
  });
}

/**
 * "6,240 kg" (or "13,768 lb") — rounded integer volume in the given display
 * unit, with thousands separators. Defaults to "kg" — identical output to
 * the pre-threading `formatVolumeKg(kg)`.
 */
export function formatVolumeKg(
  kg: number,
  weightUnit: WeightUnit = "kg",
): string {
  const rounded = Math.max(0, volumeInUnit(kg, weightUnit));
  return `${groupThousands(rounded)} ${weightUnit}`;
}

/** "44m" — mean/session seconds rounded to whole minutes. */
export function formatMinutesFromSeconds(
  seconds: number | null,
): string | null {
  if (seconds === null || Number.isNaN(seconds)) return null;
  return t("train:workout.date.minutesShort", {
    number: Math.max(0, Math.round(seconds / 60)),
  });
}

/** Deterministic thousands grouping (avoids locale-varying toLocaleString). */
function groupThousands(n: number): string {
  const language = currentLanguage();
  if (language !== "en") return formatNumber(n, language);
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

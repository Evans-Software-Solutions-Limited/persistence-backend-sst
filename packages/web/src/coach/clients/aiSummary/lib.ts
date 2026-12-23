import { currentLanguage, t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import { weekdayName } from "../../lib/schedule";
import type {
  WeeklySummary,
  WeeklySummaryArea,
  WeeklySummaryStatus,
} from "./types";

/**
 * PER-128: how the coach's AI weekly summary is worded (canvas C1 / C3a
 * grid, C8a row, C10f header, C10n first week). Pure.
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

/** A `YYYY-MM-DD` day as a UTC date, so no time zone shifts it. */
function utcDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** "27 Oct"; German "27. Okt.". */
function dayMonth(d: Date): string {
  return currentLanguage() === "en"
    ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
    : d.toLocaleDateString(displayLocale(), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
}

/** "21–27 Oct" (or "28 Oct–3 Nov"): the 7 days ending on `coversDate`. */
export function summaryRange(coversDate: string | null): string | null {
  const end = coversDate ? utcDay(coversDate) : null;
  if (!end) return null;
  const start = new Date(end.getTime() - 6 * 86_400_000);
  return start.getUTCMonth() === end.getUTCMonth()
    ? t("webCoach:aiSummary.rangeSameMonth", {
        start: start.getUTCDate(),
        end: dayMonth(end),
      })
    : t("webCoach:aiSummary.rangeMonths", {
        start: dayMonth(start),
        end: dayMonth(end),
      });
}

/** "Week 6 of 12", or "Week 6" for a programme with no end. */
export function summaryWeek(
  week: WeeklySummary["weekOfProgramme"],
): string | null {
  if (!week) return null;
  return week.of == null
    ? t("webCoach:aiSummary.week", { week: week.week })
    : t("webCoach:aiSummary.weekOf", { week: week.week, weeks: week.of });
}

/** "3h ago", "just now": how long ago the summary was made. */
export function summaryAge(
  generatedAt: string | null,
  now: number,
): string | null {
  if (!generatedAt) return null;
  const made = new Date(generatedAt).getTime();
  if (Number.isNaN(made)) return null;
  const mins = Math.max(0, Math.floor((now - made) / 60_000));
  if (mins < 1) return t("webCoach:aiSummary.justNow");
  if (mins < 60) return t("webCoach:aiSummary.minutesAgo", { number: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("webCoach:aiSummary.hoursAgo", { number: hours });
  return t("webCoach:aiSummary.daysAgo", { number: Math.floor(hours / 24) });
}

/** "Sun 9 Nov" for the first summary's day. */
export function firstSummaryDay(date: string | undefined): string | null {
  const d = date ? utcDay(date) : null;
  if (!d) return null;
  if (currentLanguage() !== "en") {
    // The month in full: the sentence ends here, and "Nov.." reads wrong.
    return d.toLocaleDateString(displayLocale(), {
      weekday: "short",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
  }
  return `${weekdayName(d.getUTCDay() || 7, "abbr")} ${dayMonth(d)}`;
}

/** The canvas labels and order (C3 grid): Training, Nutrition, Meal plan, Check-in. */
const AREA_KEYS = {
  training: "webCoach:say.training",
  calories: "webCoach:say.nutrition",
  mealPlan: "webCoach:say.mealPlan",
  checkIns: "webCoach:say.checkIn",
} as const satisfies Record<WeeklySummaryArea, string>;
const AREA_ORDER: WeeklySummaryArea[] = [
  "training",
  "calories",
  "mealPlan",
  "checkIns",
];

/** What a screen reader hears before a line (the dot is colour). */
export const STATUS_KEYS = {
  good: "webCoach:aiSummary.statusGood",
  check: "webCoach:aiSummary.statusCheck",
  info: "webCoach:aiSummary.statusInfo",
} as const satisfies Record<WeeklySummaryStatus, string>;

export interface SummaryLineView {
  area: WeeklySummaryArea;
  label: string;
  status: WeeklySummaryStatus;
  text: string;
}

/** The area lines in the canvas order; unknown areas are dropped. */
export function summaryLines(areas: WeeklySummary["areas"]): SummaryLineView[] {
  return AREA_ORDER.flatMap((area) =>
    areas
      .filter((a) => a.area === area && a.text.trim().length > 0)
      .map((a) => ({
        area,
        label: t(AREA_KEYS[area]),
        status: STATUS_KEYS[a.status] ? a.status : "info",
        text: a.text,
      })),
  );
}

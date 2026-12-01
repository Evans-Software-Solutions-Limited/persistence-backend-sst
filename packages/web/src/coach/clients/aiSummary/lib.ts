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
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A `YYYY-MM-DD` day as a UTC date, so no time zone shifts it. */
function utcDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** "21–27 Oct" (or "28 Oct–3 Nov"): the 7 days ending on `coversDate`. */
export function summaryRange(coversDate: string | null): string | null {
  const end = coversDate ? utcDay(coversDate) : null;
  if (!end) return null;
  const start = new Date(end.getTime() - 6 * 86_400_000);
  const endText = `${end.getUTCDate()} ${MONTHS[end.getUTCMonth()]}`;
  return start.getUTCMonth() === end.getUTCMonth()
    ? `${start.getUTCDate()}–${endText}`
    : `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]}–${endText}`;
}

/** "Week 6 of 12", or "Week 6" for a programme with no end. */
export function summaryWeek(
  week: WeeklySummary["weekOfProgramme"],
): string | null {
  if (!week) return null;
  return week.of == null
    ? `Week ${week.week}`
    : `Week ${week.week} of ${week.of}`;
}

/** "3h ago", "just now": how long ago the summary was made. */
export function summaryAge(
  generatedAt: string | null,
  now: number,
): string | null {
  if (!generatedAt) return null;
  const t = new Date(generatedAt).getTime();
  if (Number.isNaN(t)) return null;
  const mins = Math.max(0, Math.floor((now - t) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** "Sun 9 Nov" for the first summary's day. */
export function firstSummaryDay(date: string | undefined): string | null {
  const d = date ? utcDay(date) : null;
  if (!d) return null;
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The canvas labels and order (C3 grid): Training, Nutrition, Meal plan, Check-in. */
const AREA_LABELS: Record<WeeklySummaryArea, string> = {
  training: "Training",
  calories: "Nutrition",
  mealPlan: "Meal plan",
  checkIns: "Check-in",
};
const AREA_ORDER: WeeklySummaryArea[] = [
  "training",
  "calories",
  "mealPlan",
  "checkIns",
];

/** What a screen reader hears before a line (the dot is colour). */
export const STATUS_WORDS: Record<WeeklySummaryStatus, string> = {
  good: "good",
  check: "worth a look",
  info: "info",
};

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
        label: AREA_LABELS[area],
        status: STATUS_WORDS[a.status] ? a.status : "info",
        text: a.text,
      })),
  );
}

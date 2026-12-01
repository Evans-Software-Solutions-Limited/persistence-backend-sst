import type {
  CoachWeeklySummary,
  WeeklySummaryArea,
  WeeklySummaryStatus,
} from "@/domain/models/coachWeeklySummary";
import type { ApiError } from "@/shared/errors";
import { clockTime } from "./coachClientSections.service";

/**
 * PER-128: how the coach's AI weekly summary is worded and which state it is
 * in (canvas C1 / C3b AI summary grid, C8c row, C10m, C10n first week). Pure.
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

/** "week 6 of 12", or "week 6" for a programme with no end. */
export function summaryWeek(
  week: CoachWeeklySummary["weekOfProgramme"],
): string | null {
  if (!week) return null;
  return week.of == null
    ? `week ${week.week}`
    : `week ${week.week} of ${week.of}`;
}

/** "Updated 3h ago", "Updated just now", from the summary's time. */
export function summaryUpdated(
  generatedAt: string | null,
  now: number,
): string | null {
  if (!generatedAt) return null;
  const t = new Date(generatedAt).getTime();
  if (Number.isNaN(t)) return null;
  const mins = Math.max(0, Math.floor((now - t) / 60_000));
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Updated ${hours}h ago`;
  return `Updated ${Math.floor(hours / 24)}d ago`;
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

export type SummaryLineView = {
  area: WeeklySummaryArea;
  label: string;
  status: WeeklySummaryStatus;
  text: string;
};

/** The area lines in the canvas order; unknown areas are dropped. */
export function summaryLines(
  areas: CoachWeeklySummary["areas"],
): SummaryLineView[] {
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

/** What the summary section shows. */
export type WeeklySummaryView =
  | { kind: "loading" }
  | { kind: "generating" }
  | { kind: "firstWeek"; firstOn: string | null }
  /** A summary was due but there was nothing to make it from. */
  | { kind: "empty" }
  /** No AI access, the daily limit, or the AI failed, with nothing cached. */
  | { kind: "unavailable" }
  /** The server refused (coaching ended): nothing saved is shown. */
  | { kind: "refused" }
  | { kind: "error"; offline: boolean }
  | {
      kind: "ready";
      range: string | null;
      week: string | null;
      updated: string | null;
      headline: string;
      lines: SummaryLineView[];
      ask: string | null;
      /** "09:14" when this is the saved copy shown offline. */
      offlineAsOf: string | null;
    };

const isConnection = (e: ApiError | null) =>
  e !== null && (e.code === "network" || e.code === "timeout");

/** 402 no AI access, 429 daily limit / budget, 503 the AI failed. */
const UNAVAILABLE = new Set([402, 429, 503]);

/** The read (cached copy and last error) as the section's state. */
export function weeklySummaryView(p: {
  data: CoachWeeklySummary | null;
  error: ApiError | null;
  online: boolean;
  now: number;
}): WeeklySummaryView {
  const { data, error } = p;
  // A refusal wins over anything saved: a former client's summary never shows.
  if (error?.status === 403) return { kind: "refused" };
  const offline = !p.online || isConnection(error);
  // "Generating" is no answer to show once a later read failed: say why,
  // with Try again (the re-read timer only runs on a fresh answer).
  if (data && !(data.state === "generating" && error)) {
    if (data.state === "firstWeek")
      return {
        kind: "firstWeek",
        firstOn: firstSummaryDay(data.firstSummaryOn),
      };
    if (data.state === "generating") return { kind: "generating" };
    const headline = data.headline ?? data.summary;
    if (!headline) return { kind: "empty" };
    return {
      kind: "ready",
      range: summaryRange(data.coversDate),
      week: summaryWeek(data.weekOfProgramme),
      updated: summaryUpdated(data.generatedAt, p.now),
      headline,
      lines: data.headline ? summaryLines(data.areas) : [],
      ask: data.headline ? data.ask : null,
      offlineAsOf: offline && data.readAt ? clockTime(data.readAt) : null,
    };
  }
  if (error) {
    if (error.status !== undefined && UNAVAILABLE.has(error.status))
      return { kind: "unavailable" };
    return { kind: "error", offline };
  }
  return { kind: "loading" };
}

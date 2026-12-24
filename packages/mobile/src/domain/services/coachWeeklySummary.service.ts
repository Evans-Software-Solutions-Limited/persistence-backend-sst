import { t } from "@persistence/i18n";
import type {
  CoachWeeklySummary,
  WeeklySummaryArea,
  WeeklySummaryStatus,
} from "@/domain/models/coachWeeklySummary";
import type { ApiError } from "@/shared/errors";
import { clockTime } from "./coachClientSections.service";
import { dayAndMonth, longDay } from "./coachCalendar.service";

/**
 * PER-128: how the coach's AI weekly summary is worded and which state it is
 * in (canvas C1 / C3b AI summary grid, C8c row, C10m, C10n first week). Pure.
 */

/** A `YYYY-MM-DD` day at midnight here, so no time zone shifts it. */
function localDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** "21–27 Oct" (or "28 Oct–3 Nov"): the 7 days ending on `coversDate`. */
export function summaryRange(coversDate: string | null): string | null {
  const end = coversDate ? localDay(coversDate) : null;
  if (!end) return null;
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
  const to = dayAndMonth(end);
  return start.getMonth() === end.getMonth()
    ? t("coach:summary.range", { from: start.getDate(), to })
    : `${dayAndMonth(start)}–${to}`;
}

/** "week 6 of 12", or "week 6" for a programme with no end. */
export function summaryWeek(
  week: CoachWeeklySummary["weekOfProgramme"],
): string | null {
  if (!week) return null;
  return week.of == null
    ? t("coach:words.week", { week: week.week })
    : t("coach:words.weekOf", { week: week.week, total: week.of });
}

/** "Updated 3h ago", "Updated just now", from the summary's time. */
export function summaryUpdated(
  generatedAt: string | null,
  now: number,
): string | null {
  if (!generatedAt) return null;
  const at = new Date(generatedAt).getTime();
  if (Number.isNaN(at)) return null;
  const mins = Math.max(0, Math.floor((now - at) / 60_000));
  if (mins < 1) return t("coach:summary.updatedNow");
  if (mins < 60) return t("coach:summary.updatedMinutes", { number: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("coach:summary.updatedHours", { number: hours });
  return t("coach:summary.updatedDays", { number: Math.floor(hours / 24) });
}

/** "Sun 9 Nov" for the first summary's day. */
export function firstSummaryDay(date: string | undefined): string | null {
  const d = date ? localDay(date) : null;
  return d ? longDay(d) : null;
}

/** The canvas labels and order (C3 grid): Training, Nutrition, Meal plan, Check-in. */
const AREA_LABELS: Record<WeeklySummaryArea, string> = {
  get training() {
    return t("coach:words.training");
  },
  get calories() {
    return t("coach:overview.nutrition");
  },
  get mealPlan() {
    return t("coach:plans.mealPlan");
  },
  get checkIns() {
    return t("coach:setup.checkIn");
  },
};
const AREA_ORDER: WeeklySummaryArea[] = [
  "training",
  "calories",
  "mealPlan",
  "checkIns",
];

/** What a screen reader hears before a line (the dot is colour). */
export const STATUS_WORDS: Record<WeeklySummaryStatus, string> = {
  get good() {
    return t("coach:summary.status.good");
  },
  get check() {
    return t("coach:summary.status.check");
  },
  get info() {
    return t("coach:summary.status.info");
  },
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

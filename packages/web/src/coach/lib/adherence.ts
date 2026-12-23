import { t } from "@persistence/i18n";
import { fixedNumber, plainNumber } from "@/lib/locale";
import type {
  AdherenceByArea,
  BodyTrendPoint,
  CalorieAdherence,
  CalorieDay,
  ClientAdherence,
  ClientWeek,
  TrainingAdherence,
  TrainingState,
  WeekCheckIn,
} from "../api/types";
import type { CoachSession } from "../calendar/types";
import { KIND_LABEL, clock, longDay, weekdayName } from "../calendar/lib";
import { kcalText } from "./mealPlans";
import { notShared } from "./sharing";

/**
 * PER-127: display helpers for per-area adherence. Every number comes from
 * the server's one calculation (PER-114 `computeAdherence`); nothing here
 * recalculates adherence. Areas are never blended into one score, and an
 * area shows only when the coach tracks it (the server leaves it out
 * otherwise).
 */

export const notTracked = () => t("webCoachTools:week.notTracked");

export type Area = "Training" | "Calories";

/** The area as the coach reads it; `Area` itself is only an identifier. */
export function areaName(area: Area): string {
  return area === "Training"
    ? t("webCoachTools:say.training")
    : t("webCoachTools:week.calories");
}

export interface AreaFigure {
  area: Area;
  /** "4/4", "6/7"; "3" with no training target; "–" with no counted days. */
  value: string;
}

type TrainingFigure = Pick<TrainingAdherence, "done" | "target">;
type CalorieFigure = Pick<CalorieAdherence, "daysOnTarget" | "daysCounted">;

export function trainingFigure(t: TrainingFigure): string {
  return t.target === null ? String(t.done) : `${t.done}/${t.target}`;
}

export function calorieFigure(c: CalorieFigure): string {
  return c.daysCounted === 0 ? "–" : `${c.daysOnTarget}/${c.daysCounted}`;
}

/**
 * C8 Adherence column: one figure per tracked area, in a fixed order. `[]`
 * means nothing is tracked ("Not tracked"); null means the server sent no
 * adherence (a pending client, or an older server).
 */
export function areaFigures(
  byArea: AdherenceByArea | null | undefined,
): AreaFigure[] | null {
  if (byArea == null) return null;
  const out: AreaFigure[] = [];
  if (byArea.training) {
    out.push({ area: "Training", value: trainingFigure(byArea.training) });
  }
  if (byArea.calories) {
    out.push({ area: "Calories", value: calorieFigure(byArea.calories) });
  }
  return out;
}

/** "Adherence: Training 4/4, Calories 6/7" (the canvas's aria-label). */
export function areaLabel(figures: AreaFigure[]): string {
  if (figures.length === 0) return t("webCoachTools:week.adherenceNotTracked");
  const list = figures.map((f) => `${areaName(f.area)} ${f.value}`).join(", ");
  return t("webCoachTools:week.adherence", { list });
}

export type Tone = "ok" | "warn" | "idle";

/** The training pill (C10f): words, not colour alone. */
export function trainingStatus(state: TrainingState): {
  text: string;
  tone: Tone;
} {
  if (state === "met")
    return { text: t("webCoachTools:week.onTrack"), tone: "ok" };
  if (state === "behind")
    return { text: t("webCoachTools:week.behind"), tone: "warn" };
  return { text: t("webCoachTools:week.noTarget"), tone: "idle" };
}

/** The calories line under the figure in the This week band. */
export function calorieSub(c: CalorieAdherence): string {
  if (c.daysCounted === 0) {
    const noTarget = (c.perDay ?? []).some((d) => d.result === "noTarget");
    return noTarget
      ? t("webCoachTools:week.noTargetSet")
      : t("webCoachTools:week.noFullDays");
  }
  const within = t("webCoachTools:week.withinTarget");
  return c.daysNotLogged > 0
    ? `${within} · ${t("webCoachTools:week.daysNotLogged", { count: c.daysNotLogged })}`
    : within;
}

// ─── C3.2 "What Sam ate · 7 days" ──────────────────────────────────────────

export interface DayRow {
  date: string;
  /** "Mon". */
  day: string;
  /** "2,480", or "–" when nothing was logged. */
  kcal: string;
  /** "+30" / "-750" against that day's target, or the reason it isn't. */
  vs: string;
  result: CalorieDay["result"];
}

/** "Mon" for a `YYYY-MM-DD`, read as a calendar day (no time-zone shift). */
export function dayName(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return weekdayName(new Date(y!, m! - 1, d!));
}

function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${kcalText(r)}` : r < 0 ? `-${kcalText(-r)}` : "0";
}

const NOT_SCORED = {
  notLogged: "webCoachTools:week.notLogged",
  noTarget: "webCoachTools:week.noTarget",
  beforeCoaching: "webCoachTools:week.beforeCoaching",
} as const;

function notScored(result: CalorieDay["result"]): string | undefined {
  const key = NOT_SCORED[result as keyof typeof NOT_SCORED];
  return key ? t(key) : undefined;
}

export function dayRows(perDay: CalorieDay[]): DayRow[] {
  return perDay.map((d) => ({
    date: d.date,
    day: dayName(d.date),
    kcal: d.kcal === null ? "–" : kcalText(d.kcal),
    vs:
      notScored(d.result) ??
      (d.kcal !== null && d.targetKcal !== null
        ? signed(d.kcal - d.targetKcal)
        : "–"),
    result: d.result,
  }));
}

// ─── C8a expanded row: Weight and Next session ─────────────────────────────

/** "82.4 kg · +0.4" from the last 7 days' weigh-ins, or null with none. */
export function weightLine(points: BodyTrendPoint[]): string | null {
  const kg = points
    .map((p) => p.weightKg)
    .filter((w): w is number => w != null);
  if (kg.length === 0) return null;
  const now = kg[kg.length - 1]!;
  const head = `${plainNumber(Number(now.toFixed(1)))} kg`;
  if (kg.length < 2) return head;
  const change = Math.round((now - kg[0]!) * 10) / 10;
  const sign = change > 0 ? "+" : change < 0 ? "-" : "±";
  return `${head} · ${sign}${fixedNumber(Math.abs(change), 1)}`;
}

/** The client's next booked session (not cancelled or declined), if any. */
export function nextSession(
  sessions: CoachSession[],
  clientId: string,
  now: number,
): CoachSession | null {
  const mine = sessions
    .filter(
      (s) =>
        s.cancelledAt === null &&
        Date.parse(s.startsAt) > now &&
        s.attendees.some(
          (a) =>
            a.clientId === clientId &&
            a.status !== "cancelled" &&
            a.status !== "declined",
        ),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return mine[0] ?? null;
}

/** "Thu 07:00 · Upper B" (the workout, or the kind of session). */
export function nextSessionLine(s: CoachSession): string {
  const at = new Date(s.startsAt);
  return `${weekdayName(at)} ${clock(at)} · ${s.workout?.name ?? KIND_LABEL[s.kind]}`;
}

// ─── C10f This week band (PER-222) ─────────────────────────────────────────

export interface BandCell {
  key: "training" | "check-in" | "forms" | "calories" | "messages";
  area: string;
  /** The big figure: "3", "Done", "–". */
  value: string;
  /** The smaller "/4" after it, when there is one. */
  of?: string;
  status?: { text: string; tone: Tone };
  sub: string;
}

const DAY_MS = 86_400_000;

/** A weekday within the last 6 days ("Sat"), else "Thu 30 Oct". */
function dayOf(iso: string, now: number): string {
  const d = new Date(iso);
  return now - d.getTime() < 6 * DAY_MS ? weekdayName(d) : longDay(d);
}

/** "Sun 10:14". */
function momentOf(iso: string, now: number): string {
  return `${dayOf(iso, now)} ${clock(new Date(iso))}`;
}

function trainingCell(
  training: TrainingAdherence,
  next: string | null | undefined,
): BandCell {
  return {
    key: "training",
    area: t("webCoachTools:say.training"),
    value: String(training.done),
    of: training.target === null ? undefined : `/${training.target}`,
    status: trainingStatus(training.state),
    sub: next
      ? t("webCoachTools:week.next", { session: next })
      : training.label,
  };
}

function caloriesCell(
  c: CalorieAdherence,
  onTrack: boolean | null | undefined,
): BandCell {
  return {
    key: "calories",
    area: t("webCoachTools:week.calories"),
    value: c.daysCounted === 0 ? "–" : String(c.daysOnTarget),
    of: c.daysCounted === 0 ? undefined : `/${c.daysCounted}`,
    status:
      onTrack == null
        ? undefined
        : onTrack
          ? { text: t("webCoachTools:week.onTrack"), tone: "ok" }
          : { text: t("webCoachTools:week.behind"), tone: "warn" },
    sub: calorieSub(c),
  };
}

/**
 * PER-225: an area the client hasn't shared (PER-212). The server leaves it
 * out of the report; the cell says so instead of disappearing.
 */
function notSharedCell(key: "training" | "calories", area: string): BandCell {
  return {
    key,
    area,
    value: "–",
    status: { text: notShared(), tone: "idle" },
    sub: t("webCoachTools:week.setByThem"),
  };
}

function checkInCell(c: WeekCheckIn | null, now: number): BandCell {
  const area = t("webCoachTools:week.weeklyCheckIn");
  if (!c) {
    return {
      key: "check-in",
      area,
      value: "–",
      sub: t("webCoachTools:week.noneSent"),
    };
  }
  if (c.state === "done") {
    const at = momentOf(c.submittedAt ?? c.sentAt, now);
    return {
      key: "check-in",
      area,
      value: t("webCoachTools:say.done"),
      status: c.late
        ? { text: t("webCoachTools:week.late"), tone: "warn" }
        : { text: t("webCoachTools:week.onTime"), tone: "ok" },
      sub: `${at} · ${c.reviewed ? t("webCoachTools:week.reviewed") : t("webCoachTools:week.toReview")}`,
    };
  }
  if (c.state === "missed") {
    return {
      key: "check-in",
      area,
      value: t("webCoachTools:week.missed"),
      status: { text: t("webCoachTools:week.overdue"), tone: "warn" },
      sub: c.dueAt
        ? t("webCoachTools:week.wasDue", { when: momentOf(c.dueAt, now) })
        : t("webCoachTools:week.sentWhen", { when: dayOf(c.sentAt, now) }),
    };
  }
  return {
    key: "check-in",
    area,
    value: t("webCoachTools:week.sent"),
    status: { text: t("webCoachTools:week.notYet"), tone: "idle" },
    sub: c.dueAt
      ? t("webCoachTools:week.dueWhen", { when: momentOf(c.dueAt, now) })
      : t("webCoachTools:week.sentWhen", { when: dayOf(c.sentAt, now) }),
  };
}

function formsCell(f: ClientWeek["forms"], now: number): BandCell {
  if (f.outstanding === 0 || !f.newest) {
    return {
      key: "forms",
      area: t("webCoachTools:week.forms"),
      value: "0",
      status: { text: t("webCoachTools:week.allDone"), tone: "ok" },
      sub: t("webCoachTools:week.nothingOutstanding"),
    };
  }
  const more = f.outstanding > 1 ? ` +${f.outstanding - 1}` : "";
  return {
    key: "forms",
    area: t("webCoachTools:week.forms"),
    value: String(f.outstanding),
    status: { text: t("webCoachTools:week.outstanding"), tone: "warn" },
    sub: `${f.newest.title}${more} · ${t("webCoachTools:week.sentLower", { when: dayOf(f.newest.sentAt, now) })}`,
  };
}

function messagesCell(
  m: NonNullable<ClientWeek["messages"]>,
  now: number,
): BandCell {
  if (m.waiting === 0 || !m.oldestAt) {
    return {
      key: "messages",
      area: t("webCoachTools:say.messages"),
      value: "0",
      status: { text: t("webCoachTools:week.upToDate"), tone: "ok" },
      sub: t("webCoachTools:week.nothingWaiting"),
    };
  }
  return {
    key: "messages",
    area: t("webCoachTools:say.messages"),
    value: String(m.waiting),
    status: { text: t("webCoachTools:week.toReply"), tone: "warn" },
    sub: t("webCoachTools:week.waitingSince", {
      when: momentOf(m.oldestAt, now),
    }),
  };
}

/**
 * The band's cells in the canvas order (C10f): Training, Weekly check-in,
 * Forms, Calories, Messages. Training and Calories only when tracked, never
 * blended; the other three only when the server sent `week` (Messages only
 * when the client has a chat).
 */
export function bandCells(r: ClientAdherence, now: number): BandCell[] {
  const w = r.week;
  const out: BandCell[] = [];
  if (r.training) out.push(trainingCell(r.training, w?.nextWorkout));
  else if (r.sharing?.workouts === false)
    out.push(notSharedCell("training", t("webCoachTools:say.training")));
  if (w) {
    out.push(checkInCell(w.checkIn, now));
    out.push(formsCell(w.forms, now));
  }
  if (r.calories) out.push(caloriesCell(r.calories, w?.caloriesOnTrack));
  else if (r.sharing?.food === false)
    out.push(notSharedCell("calories", t("webCoachTools:week.calories")));
  if (w?.messages) out.push(messagesCell(w.messages, now));
  return out;
}

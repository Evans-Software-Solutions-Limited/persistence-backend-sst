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
import { NOT_SHARED } from "./sharing";

/**
 * PER-127: display helpers for per-area adherence. Every number comes from
 * the server's one calculation (PER-114 `computeAdherence`); nothing here
 * recalculates adherence. Areas are never blended into one score, and an
 * area shows only when the coach tracks it (the server leaves it out
 * otherwise).
 */

export const NOT_TRACKED = "Not tracked";

export type Area = "Training" | "Calories";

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
  if (figures.length === 0) return `Adherence: ${NOT_TRACKED.toLowerCase()}`;
  return `Adherence: ${figures.map((f) => `${f.area} ${f.value}`).join(", ")}`;
}

export type Tone = "ok" | "warn" | "idle";

/** The training pill (C10f): words, not colour alone. */
export function trainingStatus(state: TrainingState): {
  text: string;
  tone: Tone;
} {
  if (state === "met") return { text: "On track", tone: "ok" };
  if (state === "behind") return { text: "Behind", tone: "warn" };
  return { text: "No target", tone: "idle" };
}

/** The calories line under the figure in the This week band. */
export function calorieSub(c: CalorieAdherence): string {
  if (c.daysCounted === 0) {
    const noTarget = (c.perDay ?? []).some((d) => d.result === "noTarget");
    return noTarget ? "No target set yet" : "No full days yet";
  }
  return c.daysNotLogged > 0
    ? `Days within target · ${c.daysNotLogged} not logged`
    : "Days within target";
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

const NOT_SCORED: Partial<Record<CalorieDay["result"], string>> = {
  notLogged: "Not logged",
  noTarget: "No target",
  beforeCoaching: "Before coaching",
};

export function dayRows(perDay: CalorieDay[]): DayRow[] {
  return perDay.map((d) => ({
    date: d.date,
    day: dayName(d.date),
    kcal: d.kcal === null ? "–" : kcalText(d.kcal),
    vs:
      NOT_SCORED[d.result] ??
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
  const head = `${Number(now.toFixed(1))} kg`;
  if (kg.length < 2) return head;
  const change = Math.round((now - kg[0]!) * 10) / 10;
  const sign = change > 0 ? "+" : change < 0 ? "-" : "±";
  return `${head} · ${sign}${Math.abs(change).toFixed(1)}`;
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
  t: TrainingAdherence,
  next: string | null | undefined,
): BandCell {
  return {
    key: "training",
    area: "Training",
    value: String(t.done),
    of: t.target === null ? undefined : `/${t.target}`,
    status: trainingStatus(t.state),
    sub: next ? `Next: ${next}` : t.label,
  };
}

function caloriesCell(
  c: CalorieAdherence,
  onTrack: boolean | null | undefined,
): BandCell {
  return {
    key: "calories",
    area: "Calories",
    value: c.daysCounted === 0 ? "–" : String(c.daysOnTarget),
    of: c.daysCounted === 0 ? undefined : `/${c.daysCounted}`,
    status:
      onTrack == null
        ? undefined
        : onTrack
          ? { text: "On track", tone: "ok" }
          : { text: "Behind", tone: "warn" },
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
    status: { text: NOT_SHARED, tone: "idle" },
    sub: "Set in their Train › Plan",
  };
}

function checkInCell(c: WeekCheckIn | null, now: number): BandCell {
  const area = "Weekly check-in";
  if (!c) {
    return { key: "check-in", area, value: "–", sub: "None sent this week" };
  }
  if (c.state === "done") {
    const at = momentOf(c.submittedAt ?? c.sentAt, now);
    return {
      key: "check-in",
      area,
      value: "Done",
      status: c.late
        ? { text: "Late", tone: "warn" }
        : { text: "On time", tone: "ok" },
      sub: `${at} · ${c.reviewed ? "reviewed" : "to review"}`,
    };
  }
  if (c.state === "missed") {
    return {
      key: "check-in",
      area,
      value: "Missed",
      status: { text: "Overdue", tone: "warn" },
      sub: c.dueAt
        ? `Was due ${momentOf(c.dueAt, now)}`
        : `Sent ${dayOf(c.sentAt, now)}`,
    };
  }
  return {
    key: "check-in",
    area,
    value: "Sent",
    status: { text: "Not yet", tone: "idle" },
    sub: c.dueAt
      ? `Due ${momentOf(c.dueAt, now)}`
      : `Sent ${dayOf(c.sentAt, now)}`,
  };
}

function formsCell(f: ClientWeek["forms"], now: number): BandCell {
  if (f.outstanding === 0 || !f.newest) {
    return {
      key: "forms",
      area: "Forms",
      value: "0",
      status: { text: "All done", tone: "ok" },
      sub: "Nothing outstanding",
    };
  }
  const more = f.outstanding > 1 ? ` +${f.outstanding - 1}` : "";
  return {
    key: "forms",
    area: "Forms",
    value: String(f.outstanding),
    status: { text: "Outstanding", tone: "warn" },
    sub: `${f.newest.title}${more} · sent ${dayOf(f.newest.sentAt, now)}`,
  };
}

function messagesCell(
  m: NonNullable<ClientWeek["messages"]>,
  now: number,
): BandCell {
  if (m.waiting === 0 || !m.oldestAt) {
    return {
      key: "messages",
      area: "Messages",
      value: "0",
      status: { text: "Up to date", tone: "ok" },
      sub: "Nothing waiting",
    };
  }
  return {
    key: "messages",
    area: "Messages",
    value: String(m.waiting),
    status: { text: "To reply", tone: "warn" },
    sub: `Waiting since ${momentOf(m.oldestAt, now)}`,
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
    out.push(notSharedCell("training", "Training"));
  if (w) {
    out.push(checkInCell(w.checkIn, now));
    out.push(formsCell(w.forms, now));
  }
  if (r.calories) out.push(caloriesCell(r.calories, w?.caloriesOnTrack));
  else if (r.sharing?.food === false)
    out.push(notSharedCell("calories", "Calories"));
  if (w?.messages) out.push(messagesCell(w.messages, now));
  return out;
}

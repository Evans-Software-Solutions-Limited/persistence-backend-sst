import type {
  AdherenceByArea,
  BodyTrendPoint,
  CalorieAdherence,
  CalorieDay,
  TrainingAdherence,
  TrainingState,
} from "../api/types";
import type { CoachSession } from "../calendar/types";
import { KIND_LABEL, clock, weekdayName } from "../calendar/lib";
import { kcalText } from "./mealPlans";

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

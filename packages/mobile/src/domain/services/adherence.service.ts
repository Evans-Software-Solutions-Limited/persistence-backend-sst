import type {
  AdherenceByArea,
  CalorieAdherence,
  CalorieDay,
  TrainingAdherence,
  TrainingState,
} from "@/domain/models/adherence";

/**
 * PER-127: display helpers for per-area adherence on iPhone. Every number is
 * the server's (PER-114's one calculation); nothing here recalculates
 * adherence. Areas are never blended, and only tracked areas appear (the
 * server leaves the others out).
 */

export const NOT_TRACKED = "Not tracked";

export type Area = "Training" | "Calories";

export type AreaFigure = { area: Area; value: string };

export function trainingFigure(
  t: Pick<TrainingAdherence, "done" | "target">,
): string {
  return t.target === null ? String(t.done) : `${t.done}/${t.target}`;
}

export function calorieFigure(
  c: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted">,
): string {
  return c.daysCounted === 0 ? "–" : `${c.daysOnTarget}/${c.daysCounted}`;
}

/**
 * C8 row: one figure per tracked area. `[]` = nothing tracked; null = the
 * server sent nothing (a pending client, an older server or cache).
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

/** "Adherence: Training 4/4, Calories 6/7" (the canvas's label). */
export function areaLabel(figures: AreaFigure[]): string {
  if (figures.length === 0) return "Adherence: not tracked";
  return `Adherence: ${figures.map((f) => `${f.area} ${f.value}`).join(", ")}`;
}

export type StatusTone = "ok" | "warn" | "idle";

/** The training marker (C10m): words, not colour alone. */
export function trainingStatus(state: TrainingState): {
  text: string;
  tone: StatusTone;
} {
  if (state === "met") return { text: "On track", tone: "ok" };
  if (state === "behind") return { text: "Behind", tone: "warn" };
  return { text: "No target", tone: "idle" };
}

/** The line under Calories in the This week band. */
export function calorieSub(c: CalorieAdherence): string {
  if (c.daysCounted === 0) {
    const noTarget = (c.perDay ?? []).some((d) => d.result === "noTarget");
    return noTarget ? "No target set yet" : "No full days yet";
  }
  return c.daysNotLogged > 0
    ? `Days within target · ${c.daysNotLogged} not logged`
    : "Days within target";
}

// ─── C3.2b "7 days · 6 on target" ─────────────────────────────────────────

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Mon" for a `YYYY-MM-DD`, read as a calendar day (no time-zone shift). */
export function dayName(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return WEEKDAY[new Date(y!, m! - 1, d!).getDay()]!;
}

const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");

function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${kcal(r)}` : r < 0 ? `-${kcal(-r)}` : "0";
}

const NOT_SCORED: Partial<Record<CalorieDay["result"], string>> = {
  notLogged: "Not logged",
  noTarget: "No target",
  beforeCoaching: "Before coaching",
};

export type DayRow = {
  date: string;
  day: string;
  kcal: string;
  vs: string;
  result: CalorieDay["result"];
};

export function dayRows(perDay: readonly CalorieDay[]): DayRow[] {
  return perDay.map((d) => ({
    date: d.date,
    day: dayName(d.date),
    kcal: d.kcal === null ? "–" : kcal(d.kcal),
    vs:
      NOT_SCORED[d.result] ??
      (d.kcal !== null && d.targetKcal !== null
        ? signed(d.kcal - d.targetKcal)
        : "–"),
    result: d.result,
  }));
}

/** "7 days · 6 on target" (C3.2b heading). */
export function daysHeading(
  c: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted">,
): string {
  return c.daysCounted === 0
    ? "7 days"
    : `7 days · ${c.daysOnTarget} on target`;
}

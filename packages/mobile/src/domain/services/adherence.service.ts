import { NOT_SHARED } from "@/domain/models/coachSharing";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import type {
  AdherenceByArea,
  CalorieAdherence,
  CalorieDay,
  Last7Days,
  TrainingAdherence,
  TrainingState,
  WeekCheckIn,
  WeekForms,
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

// ─── C10m This week band (PER-222) ─────────────────────────────────────────

export type BandRow = {
  key: "training" | "check-in" | "forms" | "calories";
  area: string;
  sub: string;
  value: string;
  status?: { text: string; tone: StatusTone };
};

const pad = (n: number) => String(n).padStart(2, "0");

/** "Sun 10:14", in the phone's time zone. */
function momentOf(iso: string): string {
  const d = new Date(iso);
  return `${WEEKDAY[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Sun". */
function weekdayOf(iso: string): string {
  return WEEKDAY[new Date(iso).getDay()]!;
}

function checkInRow(c: WeekCheckIn | null): BandRow {
  const area = "Weekly check-in";
  if (!c)
    return { key: "check-in", area, value: "–", sub: "None sent this week" };
  if (c.state === "done") {
    return {
      key: "check-in",
      area,
      value: "Done",
      status: c.late
        ? { text: "Late", tone: "warn" }
        : { text: "On time", tone: "ok" },
      sub: momentOf(c.submittedAt ?? c.sentAt),
    };
  }
  if (c.state === "missed") {
    return {
      key: "check-in",
      area,
      value: "Missed",
      status: { text: "Overdue", tone: "warn" },
      sub: c.dueAt
        ? `Was due ${momentOf(c.dueAt)}`
        : `Sent ${weekdayOf(c.sentAt)}`,
    };
  }
  return {
    key: "check-in",
    area,
    value: "Sent",
    status: { text: "Not yet", tone: "idle" },
    sub: c.dueAt ? `Due ${momentOf(c.dueAt)}` : `Sent ${weekdayOf(c.sentAt)}`,
  };
}

function formsRow(f: WeekForms): BandRow {
  if (f.outstanding === 0 || !f.newest) {
    return {
      key: "forms",
      area: "Forms",
      value: "0",
      status: { text: "All done", tone: "ok" },
      sub: "Nothing outstanding",
    };
  }
  return {
    key: "forms",
    area: "Forms",
    value: String(f.outstanding),
    status: { text: "Outstanding", tone: "warn" },
    sub:
      f.outstanding > 1
        ? `${f.newest.title} +${f.outstanding - 1}`
        : f.newest.title,
  };
}

/**
 * The band's rows in the canvas order (C10m): Training, Weekly check-in,
 * Forms, Calories. Training and Calories only when tracked, never blended;
 * check-in and forms only when the server sent them (an older server or
 * cache leaves them out). Every value is the server's.
 */
export function bandRows(
  w: Last7Days,
  sharing?: SharingAreas | null,
): BandRow[] {
  const out: BandRow[] = [];
  if (!w.training && sharing?.workouts === false) {
    out.push(notSharedRow("training", "Training"));
  } else if (w.training) {
    out.push({
      key: "training",
      area: "Training",
      sub: w.nextWorkout ? `Next: ${w.nextWorkout}` : w.training.label,
      value: trainingFigure(w.training),
      status: trainingStatus(w.training.state),
    });
  }
  if (w.checkIn !== undefined && w.forms) {
    out.push(checkInRow(w.checkIn));
    out.push(formsRow(w.forms));
  }
  if (!w.calories && sharing?.food === false) {
    out.push(notSharedRow("calories", "Calories"));
  } else if (w.calories) {
    const onTrack = w.caloriesOnTrack;
    out.push({
      key: "calories",
      area: "Calories",
      sub: calorieSub(w.calories),
      value: calorieFigure(w.calories),
      ...(onTrack == null
        ? {}
        : {
            status: onTrack
              ? { text: "On track", tone: "ok" as const }
              : { text: "Behind", tone: "warn" as const },
          }),
    });
  }
  return out;
}

/**
 * PER-193: an area the client hasn't shared (PER-212). The server leaves it
 * out; the row says so instead of disappearing.
 */
function notSharedRow(key: "training" | "calories", area: string): BandRow {
  return {
    key,
    area,
    sub: "Set in their Train › Plan",
    value: "–",
    status: { text: NOT_SHARED, tone: "idle" },
  };
}

/** "7 days · 6 on target" (C3.2b heading). */
export function daysHeading(
  c: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted">,
): string {
  return c.daysCounted === 0
    ? "7 days"
    : `7 days · ${c.daysOnTarget} on target`;
}

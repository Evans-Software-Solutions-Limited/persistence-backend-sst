import { currentLanguage, formatNumber, t } from "@persistence/i18n";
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
import { clock, weekdayName } from "./coachCalendar.service";

/**
 * PER-127: display helpers for per-area adherence on iPhone. Every number is
 * the server's (PER-114's one calculation); nothing here recalculates
 * adherence. Areas are never blended, and only tracked areas appear (the
 * server leaves the others out).
 */

/** "Not tracked". */
export function notTracked(): string {
  return t("coach:adherence.notTracked");
}

/** `area` is the area's name in the language in use. */
export type AreaFigure = { area: string; value: string };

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
    out.push({
      area: t("coach:words.training"),
      value: trainingFigure(byArea.training),
    });
  }
  if (byArea.calories) {
    out.push({
      area: t("coach:words.calories"),
      value: calorieFigure(byArea.calories),
    });
  }
  return out;
}

/** "Adherence: Training 4/4, Calories 6/7" (the canvas's label). */
export function areaLabel(figures: AreaFigure[]): string {
  if (figures.length === 0) return t("coach:adherence.labelNone");
  return t("coach:adherence.label", {
    figures: figures.map((f) => `${f.area} ${f.value}`).join(", "),
  });
}

export type StatusTone = "ok" | "warn" | "idle";

/** The training marker (C10m): words, not colour alone. */
export function trainingStatus(state: TrainingState): {
  text: string;
  tone: StatusTone;
} {
  if (state === "met")
    return { text: t("coach:adherence.onTrack"), tone: "ok" };
  if (state === "behind")
    return { text: t("coach:adherence.behind"), tone: "warn" };
  return { text: t("coach:adherence.noTarget"), tone: "idle" };
}

/** The line under Calories in the This week band. */
export function calorieSub(c: CalorieAdherence): string {
  if (c.daysCounted === 0) {
    const noTarget = (c.perDay ?? []).some((d) => d.result === "noTarget");
    return noTarget
      ? t("coach:adherence.noTargetYet")
      : t("coach:adherence.noFullDays");
  }
  return c.daysNotLogged > 0
    ? t("coach:adherence.daysInTargetMissing", { number: c.daysNotLogged })
    : t("coach:adherence.daysInTarget");
}

// ─── C3.2b "7 days · 6 on target" ─────────────────────────────────────────

/** "Mon" for a `YYYY-MM-DD`, read as a calendar day (no time-zone shift). */
export function dayName(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return weekdayName(new Date(y!, m! - 1, d!));
}

const kcal = (n: number) => formatNumber(Math.round(n), currentLanguage());

function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${kcal(r)}` : r < 0 ? `-${kcal(-r)}` : "0";
}

const NOT_SCORED: Partial<Record<CalorieDay["result"], string>> = {
  get notLogged() {
    return t("coach:adherence.notLogged");
  },
  get noTarget() {
    return t("coach:adherence.noTarget");
  },
  get beforeCoaching() {
    return t("coach:adherence.beforeCoaching");
  },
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

/** "Sun 10:14", in the phone's time zone. */
function momentOf(iso: string): string {
  const d = new Date(iso);
  return `${weekdayName(d)} ${clock(d)}`;
}

/** "Sun". */
function weekdayOf(iso: string): string {
  return weekdayName(new Date(iso));
}

function checkInRow(c: WeekCheckIn | null): BandRow {
  const area = t("coach:adherence.weeklyCheckIn");
  if (!c)
    return {
      key: "check-in",
      area,
      value: "–",
      sub: t("coach:adherence.noneSent"),
    };
  if (c.state === "done") {
    return {
      key: "check-in",
      area,
      value: t("coach:adherence.done"),
      status: c.late
        ? { text: t("coach:adherence.late"), tone: "warn" }
        : { text: t("coach:adherence.onTime"), tone: "ok" },
      sub: momentOf(c.submittedAt ?? c.sentAt),
    };
  }
  if (c.state === "missed") {
    return {
      key: "check-in",
      area,
      value: t("coach:adherence.missed"),
      status: { text: t("coach:adherence.overdue"), tone: "warn" },
      sub: c.dueAt
        ? t("coach:adherence.wasDue", { when: momentOf(c.dueAt) })
        : t("coach:adherence.sentOn", { when: weekdayOf(c.sentAt) }),
    };
  }
  return {
    key: "check-in",
    area,
    value: t("coach:adherence.sent"),
    status: { text: t("coach:adherence.notYet"), tone: "idle" },
    sub: c.dueAt
      ? t("coach:adherence.due", { when: momentOf(c.dueAt) })
      : t("coach:adherence.sentOn", { when: weekdayOf(c.sentAt) }),
  };
}

function formsRow(f: WeekForms): BandRow {
  if (f.outstanding === 0 || !f.newest) {
    return {
      key: "forms",
      area: t("coach:adherence.forms"),
      value: "0",
      status: { text: t("coach:adherence.allDone"), tone: "ok" },
      sub: t("coach:adherence.nothingOutstanding"),
    };
  }
  return {
    key: "forms",
    area: t("coach:adherence.forms"),
    value: String(f.outstanding),
    status: { text: t("coach:adherence.outstanding"), tone: "warn" },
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
    out.push(notSharedRow("training", t("coach:words.training")));
  } else if (w.training) {
    out.push({
      key: "training",
      area: t("coach:words.training"),
      sub: w.nextWorkout
        ? t("coach:adherence.next", { name: w.nextWorkout })
        : w.training.label,
      value: trainingFigure(w.training),
      status: trainingStatus(w.training.state),
    });
  }
  if (w.checkIn !== undefined && w.forms) {
    out.push(checkInRow(w.checkIn));
    out.push(formsRow(w.forms));
  }
  if (!w.calories && sharing?.food === false) {
    out.push(notSharedRow("calories", t("coach:words.calories")));
  } else if (w.calories) {
    const onTrack = w.caloriesOnTrack;
    out.push({
      key: "calories",
      area: t("coach:words.calories"),
      sub: calorieSub(w.calories),
      value: calorieFigure(w.calories),
      ...(onTrack == null
        ? {}
        : {
            status: onTrack
              ? { text: t("coach:adherence.onTrack"), tone: "ok" as const }
              : { text: t("coach:adherence.behind"), tone: "warn" as const },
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
    sub: t("coach:adherence.setInPlan"),
    value: "–",
    status: { text: t("coach:words.notShared"), tone: "idle" },
  };
}

/** "7 days · 6 on target" (C3.2b heading). */
export function daysHeading(
  c: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted">,
): string {
  return c.daysCounted === 0
    ? t("coach:adherence.sevenDays")
    : t("coach:adherence.sevenDaysOnTarget", { number: c.daysOnTarget });
}

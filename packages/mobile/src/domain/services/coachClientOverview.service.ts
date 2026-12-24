import { t } from "@persistence/i18n";
import type { CalorieAdherence, CalorieDay } from "@/domain/models/adherence";
import type { CoachClientTrainingWeek } from "@/domain/models/coachClientSections";
import type { FormResponse } from "@/domain/models/coachForms";
import type { ActiveProgramme, BodyTrendPoint } from "@/domain/models/progress";
import type { ClientProgramme } from "@/domain/services/coachClientProgrammes.service";
import {
  dayMonth,
  minutesText,
  weekdayOf,
} from "@/domain/services/coachClientSections.service";
import { kgToLb, type WeightUnit } from "@/shared/utils/units";
import { displayLocale } from "@/shared/utils/locale";

/**
 * PER-190: the coach's iPhone client Overview as the canvas draws it (C3b,
 * C3c, C10n). The plan line, the Nutrition and Weight rows and the first
 * week's "So far" list. Pure. The weight maths follows the coach web's K2a
 * Body section (PER-203, `packages/web/src/coach/clients/sections/lib.ts`).
 *
 * Product rules kept over the canvas: calories are their own area (never
 * blended with training), and programme work has no dates.
 */

// ── Plan line (C3b) ─────────────────────────────────────────────────────────

export type PlanLineView = {
  /** "Lean bulk · Upper / Lower", or null with no programme. */
  name: string | null;
  /** "Week 6 of 12 · + Mobility · 10 min daily". */
  sub: string;
  /** How many programmes the client is on (the "2 plans" pill). */
  count: number;
};

function weekText(week: number, of: number | null): string {
  return of == null
    ? t("coach:overview.week", { week })
    : t("coach:overview.weekOf", { week, total: of });
}

/**
 * The live programme first, then "+ <name>" for each other programme. Until
 * the programme list loads (or if it fails), the live programme alone.
 */
export function planLine(
  active: ActiveProgramme | null,
  programmes: readonly ClientProgramme[] | null,
): PlanLineView {
  const list = programmes ?? [];
  const primary =
    list.find((p) => p.programmeId === active?.programId) ?? list[0] ?? null;
  const others = list.filter((p) => p !== primary).map((p) => `+ ${p.name}`);
  if (active && (!primary || primary.programmeId === active.programId)) {
    return {
      name: active.name,
      sub: [weekText(active.week, active.totalWeeks), ...others].join(" · "),
      count: Math.max(list.length, 1),
    };
  }
  if (primary) {
    // The programme list's line starts "Week 6 of 12".
    const week = primary.line.split(" · ")[0] ?? "";
    return {
      name: primary.name,
      sub: [week, ...others].filter(Boolean).join(" · "),
      count: list.length,
    };
  }
  return { name: null, sub: t("coach:overview.noProgramme"), count: 0 };
}

/** "2 plans" / "1 plan". */
export function plansLabel(count: number): string {
  return t("coach:overview.plans", { count });
}

// ── Nutrition row (C3c) ─────────────────────────────────────────────────────

export type NutritionBar = {
  date: string;
  /** "M", "T", … */
  letter: string;
  /** Bar height, 0–1 of the chart (0 when nothing was logged). */
  height: number;
  /** The day's target, 0–1 of the chart; null with no target. */
  target: number | null;
  /** Cyan within 10% of the target, amber over or under, none otherwise. */
  tone: "on" | "off" | "none";
  /** For screen readers: "Wed, 1,750 of 2,500 kcal, under". */
  label: string;
};

const RESULT_WORDS: Record<CalorieDay["result"], string> = {
  get on() {
    return t("coach:overview.result.on");
  },
  get over() {
    return t("coach:overview.result.over");
  },
  get under() {
    return t("coach:overview.result.under");
  },
  get notLogged() {
    return t("coach:overview.result.notLogged");
  },
  get noTarget() {
    return t("coach:overview.result.noTarget");
  },
  get beforeCoaching() {
    return t("coach:overview.result.beforeCoaching");
  },
};

const kcal = (n: number) =>
  Math.round(n).toLocaleString(displayLocale("en-GB"));

/**
 * The seven days as bars against each day's own target (C3c). The chart's
 * top is the largest of the kcal and targets, so no bar runs off it.
 */
export function nutritionBars(perDay: readonly CalorieDay[]): NutritionBar[] {
  const top = Math.max(
    1,
    ...perDay.flatMap((d) => [d.kcal ?? 0, d.targetKcal ?? 0]),
  );
  return perDay.map((d) => {
    const day = weekdayOf(d.date);
    const amount =
      d.kcal == null
        ? t("coach:overview.nothingLogged")
        : d.targetKcal == null
          ? t("coach:overview.kcal", { kcal: kcal(d.kcal) })
          : t("coach:overview.kcalOf", {
              kcal: kcal(d.kcal),
              target: kcal(d.targetKcal),
            });
    return {
      date: d.date,
      letter: day.charAt(0),
      height: d.kcal == null ? 0 : d.kcal / top,
      target: d.targetKcal == null ? null : d.targetKcal / top,
      tone:
        d.result === "on"
          ? "on"
          : d.result === "over" || d.result === "under"
            ? "off"
            : "none",
      label: `${day}, ${amount}, ${RESULT_WORDS[d.result]}`,
    };
  });
}

/** "Nutrition · 6 of 7 days on target". Calories only, never blended. */
export function nutritionHeading(
  c: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted">,
): string {
  if (c.daysCounted === 0) return t("coach:overview.nutrition");
  return t("coach:overview.nutritionDays", {
    done: c.daysOnTarget,
    count: c.daysCounted,
  });
}

// ── Weight row (C3c) ────────────────────────────────────────────────────────

/** A `YYYY-MM-DD` day as UTC ms, so no time zone shifts it. */
function dayMs(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Up to one decimal, no trailing ".0". */
function num(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString(displayLocale("en-GB"), {
    maximumFractionDigits: 1,
  });
}

/** "+0.4" / "−0.3" / "0". */
export function signed(n: number): string {
  if (n > 0) return `+${num(n)}`;
  if (n < 0) return `−${num(-n)}`;
  return "0";
}

/** The weight line's box (the canvas' 362 × 78 viewBox). */
export const SPARK = { width: 362, height: 78 } as const;

export type WeightView = {
  /** "Weight · 82.4 kg, +0.4"; "Weight" with no weigh-in. */
  heading: string;
  /** The line, or null with fewer than two weigh-ins. */
  spark: {
    path: string;
    last: { x: number; y: number };
    /** The dashed target's y, or null with no goal weight. */
    targetY: number | null;
    /** "Target 84". */
    targetLabel: string | null;
    /** "16 Sep" and "27 Oct". */
    from: string;
    to: string;
    /** For screen readers. */
    label: string;
  } | null;
};

/**
 * The Weight row: the latest weigh-in, its change since a week before (a
 * weekly weigh-in counts, as on the web), and the line with the goal's
 * dashed target. Weights are stored in kg and shown in the coach's unit.
 */
export function weightView(
  trend: readonly BodyTrendPoint[],
  targetKg: number | null,
  unit: WeightUnit,
): WeightView {
  const shown = (kg: number) => (unit === "lb" ? kgToLb(kg) : kg);
  const points = trend
    .filter(
      (p): p is BodyTrendPoint & { weightKg: number } => p.weightKg != null,
    )
    .slice()
    .sort((a, b) => dayMs(a.date) - dayMs(b.date));
  const last = points[points.length - 1];
  if (!last) return { heading: t("coach:body.weight"), spark: null };

  const weekAgo = dayMs(last.date) - 7 * 86_400_000;
  const inWeek = points.filter((p) => dayMs(p.date) >= weekAgo);
  const change =
    inWeek.length > 1
      ? shown(last.weightKg) - shown(inWeek[0]!.weightKg)
      : null;
  const weight = `${num(shown(last.weightKg))} ${unit}`;
  const heading =
    change != null
      ? t("coach:overview.weightChange", {
          weight,
          change: signed(Math.round(change * 10) / 10),
        })
      : t("coach:overview.weightNow", { weight });
  if (points.length < 2) return { heading, spark: null };

  const t0 = dayMs(points[0]!.date);
  const span = dayMs(last.date) - t0 || 1;
  const values = points.map((p) => p.weightKg);
  if (targetKg != null) values.push(targetKg);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = hi - lo || 1;
  // Plot between y 11 (top, under the target label) and y 60; the day
  // labels sit at the bottom.
  const y = (kg: number) => 60 - ((kg - lo) / range) * 49;
  const x = (date: string) =>
    4 + ((dayMs(date) - t0) / span) * (SPARK.width - 8);
  const xy = points.map((p) => ({ x: x(p.date), y: y(p.weightKg) }));
  const first = points[0]!;
  const line = {
    from: `${num(shown(first.weightKg))} ${unit}`,
    fromDay: dayMonth(first.date),
    to: `${num(shown(last.weightKg))} ${unit}`,
    toDay: dayMonth(last.date),
  };
  return {
    heading,
    spark: {
      path: xy
        .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(" "),
      last: xy[xy.length - 1]!,
      targetY: targetKg != null ? y(targetKg) : null,
      targetLabel:
        targetKg != null
          ? t("coach:body.target", { weight: num(shown(targetKg)) })
          : null,
      from: dayMonth(first.date),
      to: dayMonth(last.date),
      label:
        targetKg != null
          ? t("coach:body.lineTarget", {
              ...line,
              target: `${num(shown(targetKg))} ${unit}`,
            })
          : t("coach:body.line", line),
    },
  };
}

// ── First week (C10n) ───────────────────────────────────────────────────────

export type SoFarItem = {
  key: string;
  kind: "form" | "workout";
  title: string;
  /** "Done Tue · Energy 4/5" or "Tue · 48 min". */
  sub: string;
  /** For ordering, oldest first. */
  at: string;
};

/**
 * C10n "So far": the forms the client has sent and the workouts they've
 * done this week, oldest first. `formDay` words a submitted time ("Tue").
 */
export function soFarItems(
  responses: readonly Pick<FormResponse, "id" | "title" | "submittedAt">[],
  week: Pick<CoachClientTrainingWeek, "sessions"> | null,
  formDay: (iso: string) => string,
  formSummary: (id: string) => string = () => "",
): SoFarItem[] {
  const forms: SoFarItem[] = responses.map((r) => {
    const summary = formSummary(r.id);
    return {
      key: `form-${r.id}`,
      kind: "form",
      title: r.title,
      sub: [
        t("coach:overview.doneDay", { day: formDay(r.submittedAt) }),
        summary,
      ]
        .filter(Boolean)
        .join(" · "),
      at: r.submittedAt,
    };
  });
  const workouts: SoFarItem[] = (week?.sessions ?? []).map((s) => ({
    key: `workout-${s.id}`,
    kind: "workout",
    title: s.name,
    sub: `${weekdayOf(s.date)} · ${minutesText(s.durationSeconds)}`,
    at: s.startedAt,
  }));
  return [...forms, ...workouts].sort((a, b) => a.at.localeCompare(b.at));
}

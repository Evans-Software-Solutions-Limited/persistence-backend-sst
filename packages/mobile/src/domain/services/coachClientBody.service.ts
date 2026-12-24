import { t } from "@persistence/i18n";
import type { ApiMeasurement } from "@/domain/ports/api.port";
import type { BodyTrendPoint } from "@/domain/models/progress";
import { dayMonth } from "@/domain/services/coachClientSections.service";
import { signed } from "@/domain/services/coachClientOverview.service";
import { kgToLb, type WeightUnit } from "@/shared/utils/units";
import { displayLocale } from "@/shared/utils/locale";

/**
 * PER-213: the coach's iPhone client Body tab (C3.5b). The hero weight with
 * its week change and pace, the weight line to the goal's dashed target,
 * and the measurements table (Now, Week, Start). Pure. The maths follows
 * the coach web's Body tab (PER-218) and K2a Body section (PER-203), so the
 * two show the same numbers. Weights are stored in kg and shown in the
 * coach's unit; centimetres and body fat are shown as stored.
 */

const DAY_MS = 86_400_000;

/** A `YYYY-MM-DD` day (or the day of an ISO time) as UTC ms. */
function dayMs(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Up to one decimal, no trailing ".0". */
export function num(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString(displayLocale("en-GB"), {
    maximumFractionDigits: 1,
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// ── Hero and line (C3.5b) ───────────────────────────────────────────────────

export type Pace = "on" | "behind";

/**
 * At this week's rate, does the client reach the goal weight by its date?
 * The rate is the week's change over the real days between its two
 * weigh-ins, carried from the latest weigh-in to the target date. On pace
 * when that reaches the target, or the client is already within 0.5 kg of
 * it; behind when it falls short or moves the wrong way. Null without a
 * target and date, a target date after the last weigh-in, or a change over
 * two different days. Same rule as the web's `paceOf` (PER-203).
 */
export function paceOf(p: {
  weightKg: number;
  weekChangeKg: number | null;
  weekChangeFrom: string | null;
  lastWeighIn: string;
  targetKg: number | null;
  targetDate: string | null;
}): Pace | null {
  if (
    p.weekChangeKg == null ||
    !p.weekChangeFrom ||
    p.targetKg == null ||
    !p.targetDate
  )
    return null;
  const toGo = p.targetKg - p.weightKg;
  if (Math.abs(toGo) <= 0.5) return "on";
  const span = (dayMs(p.lastWeighIn) - dayMs(p.weekChangeFrom)) / DAY_MS;
  const days = (dayMs(p.targetDate) - dayMs(p.lastWeighIn)) / DAY_MS;
  if (span <= 0 || days <= 0) return null;
  const gained = (p.weekChangeKg / span) * days;
  return Math.sign(gained) === Math.sign(toGo) &&
    Math.abs(gained) >= Math.abs(toGo)
    ? "on"
    : "behind";
}

/** The Body line's box (the canvas' 362 × 96 viewBox). */
export const BODY_CHART = { width: 362, height: 96 } as const;

export type BodyHeroView = {
  /** "82.4", in the coach's unit. */
  weight: string;
  unit: WeightUnit;
  /** "+0.4 · on pace", "−0.3 · behind pace", "+0.4"; null with no change. */
  pill: { text: string; tone: "ok" | "warn" } | null;
  /** The line, or null with fewer than two weigh-ins. */
  chart: {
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
 * The hero (C3.5b): the latest weigh-in in the coach's unit, its change
 * since the earliest weigh-in in the week before it, the pace against the
 * goal, and the line with the goal's dashed target. Null with no weigh-in.
 */
export function bodyHero(
  trend: readonly BodyTrendPoint[],
  goal: { targetKg: number | null; targetDate: string | null },
  unit: WeightUnit,
): BodyHeroView | null {
  const shown = (kg: number) => (unit === "lb" ? kgToLb(kg) : kg);
  const points = trend
    .filter(
      (p): p is BodyTrendPoint & { weightKg: number } =>
        p.weightKg != null && p.date.length >= 10,
    )
    .slice()
    .sort((a, b) => dayMs(a.date) - dayMs(b.date));
  const last = points[points.length - 1];
  if (!last) return null;

  const weekAgo = dayMs(last.date) - 7 * DAY_MS;
  const from = points.find((p) => dayMs(p.date) >= weekAgo && p !== last);
  const changeKg = from ? last.weightKg - from.weightKg : null;
  const pace = paceOf({
    weightKg: last.weightKg,
    weekChangeKg: changeKg,
    weekChangeFrom: from?.date ?? null,
    lastWeighIn: last.date,
    targetKg: goal.targetKg,
    targetDate: goal.targetDate,
  });
  const change =
    from != null ? round1(shown(last.weightKg) - shown(from.weightKg)) : null;
  const pill =
    change == null
      ? null
      : {
          text:
            pace === "on"
              ? t("coach:body.onPace", { change: signed(change) })
              : pace === "behind"
                ? t("coach:body.behindPace", { change: signed(change) })
                : signed(change),
          tone: pace === "behind" ? ("warn" as const) : ("ok" as const),
        };

  const base = { weight: num(shown(last.weightKg)), unit, pill };
  if (points.length < 2) return { ...base, chart: null };

  const targetKg = goal.targetKg;
  const t0 = dayMs(points[0]!.date);
  const span = dayMs(last.date) - t0 || 1;
  const values = points.map((p) => p.weightKg);
  if (targetKg != null) values.push(targetKg);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = hi - lo || 1;
  // Plot between y 12 (top, under the target label) and y 76; the day
  // labels sit at the bottom.
  const y = (kg: number) => 76 - ((kg - lo) / range) * 64;
  const x = (date: string) =>
    4 + ((dayMs(date) - t0) / span) * (BODY_CHART.width - 8);
  const xy = points.map((p) => ({ x: x(p.date), y: y(p.weightKg) }));
  const first = points[0]!;
  const line = {
    from: `${num(shown(first.weightKg))} ${unit}`,
    fromDay: dayMonth(first.date),
    to: `${num(shown(last.weightKg))} ${unit}`,
    toDay: dayMonth(last.date),
  };
  return {
    ...base,
    chart: {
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

// ── Measurements table (C3.5b) ──────────────────────────────────────────────

/** A stored number (Postgres numeric arrives as a string), or null. */
export function toNum(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** The mean of the sides that were measured (left and right arm). */
function meanOf(...vs: (string | null)[]): number | null {
  const ns = vs.map(toNum).filter((n): n is number => n != null);
  if (ns.length === 0) return null;
  return round1(ns.reduce((a, b) => a + b, 0) / ns.length);
}

type Measure = {
  key: string;
  label: string;
  unit: "weight" | "%" | "cm";
  read: (m: ApiMeasurement) => number | null;
};

/** The canvas table's rows, in its order. */
export const MEASURES: readonly Measure[] = [
  {
    key: "weight",
    get label() {
      return t("coach:body.weight");
    },
    unit: "weight",
    read: (m) => toNum(m.weightKg),
  },
  {
    key: "bodyFat",
    get label() {
      return t("coach:body.bodyFat");
    },
    unit: "%",
    read: (m) => toNum(m.bodyFatPercentage),
  },
  {
    key: "waist",
    get label() {
      return t("coach:body.waist");
    },
    unit: "cm",
    read: (m) => toNum(m.waistCm),
  },
  {
    key: "chest",
    get label() {
      return t("coach:body.chest");
    },
    unit: "cm",
    read: (m) => toNum(m.chestCm),
  },
  {
    key: "arm",
    get label() {
      return t("coach:body.arm");
    },
    unit: "cm",
    read: (m) => meanOf(m.leftArmCm, m.rightArmCm),
  },
  {
    key: "thigh",
    get label() {
      return t("coach:body.thigh");
    },
    unit: "cm",
    read: (m) => meanOf(m.leftThighCm, m.rightThighCm),
  },
];

export type MeasureRowView = {
  key: string;
  label: string;
  /** "82.4 kg", "14.5 %", "82 cm". */
  now: string;
  /** "+0.4", "−0.1", "0", or "—" with no earlier reading that week. */
  week: string;
  /** Green when it went up, as the canvas draws it; muted otherwise. */
  weekTone: "up" | "muted";
  /** The oldest reading read: "80.2". */
  start: string;
};

const timeOf = (m: ApiMeasurement) =>
  m.measuredAt ? Date.parse(m.measuredAt) : Number.NaN;

/**
 * The table: each measure the client has, with Now (the latest reading),
 * Week (its change from the earliest reading in the 7 days before it) and
 * Start (the oldest reading read). A measure never taken is left out.
 * Weight is shown in the coach's unit.
 */
export function measureRows(
  rows: readonly ApiMeasurement[],
  unit: WeightUnit,
): MeasureRowView[] {
  const dated = rows.filter((m) => Number.isFinite(timeOf(m)));
  const out: MeasureRowView[] = [];
  for (const measure of MEASURES) {
    const toShown = (v: number) =>
      measure.unit === "weight" && unit === "lb" ? kgToLb(v) : v;
    const readings = dated
      .map((m) => ({ t: timeOf(m), v: measure.read(m) }))
      .filter((r): r is { t: number; v: number } => r.v != null)
      .map((r) => ({ t: r.t, v: toShown(r.v) }))
      .sort((a, b) => b.t - a.t);
    const latest = readings[0];
    if (!latest) continue;
    const inWeek = readings.filter(
      (r) => r !== latest && r.t >= latest.t - 7 * DAY_MS,
    );
    const from = inWeek[inWeek.length - 1];
    const week = from ? round1(latest.v - from.v) : null;
    const unitText = measure.unit === "weight" ? unit : measure.unit;
    out.push({
      key: measure.key,
      label: measure.label,
      now: `${num(latest.v)} ${unitText}`,
      week: week == null ? "—" : signed(week),
      weekTone: week != null && week > 0 ? "up" : "muted",
      start: num(readings[readings.length - 1]!.v),
    });
  }
  return out;
}

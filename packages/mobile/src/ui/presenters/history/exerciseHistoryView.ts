import { t } from "@persistence/i18n";
import type {
  ExerciseHistoryOverview,
  ExerciseHistoryPoint,
  ExerciseHistorySet,
  ExerciseHistoryWorkout,
} from "@/domain/models/exerciseHistory";
import {
  bodyRangeSummary,
  dayNoon,
  fmtNumber,
  fullDate,
  HISTORY_RANGE_LAST,
  niceDomain,
  rangeWindow,
  withUnit,
  xTicks,
  type HistoryRange,
  type TimedValue,
} from "@/domain/services/historyChart";
import { sessionDisplayName } from "@/domain/services/sessionService";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import {
  activityDistanceFromMeters,
  activityDistanceUnit,
  jumpDistanceFromMeters,
  jumpDistanceUnit,
} from "@/shared/utils/activityUnits";
import { clock } from "../recordDisplay";
import type { HistoryScreenView } from "./historyViews";

/** View models for one exercise's history page. Pure; `now` is passed in. */

export type ExerciseMetric =
  | "weight"
  | "reps"
  | "estimate"
  | "volume"
  | "distance"
  | "time"
  /** A jump: the best one in cm or inches, never a sum in km. */
  | "jump";

export function metricLabel(metric: ExerciseMetric): string {
  return t(
    `train:exercise.history.metric.${metric === "jump" ? "distance" : metric}`,
  );
}

/**
 * What to show, from what was logged; the category only settles how. Cardio
 * was once logged as reps and weight, so its category alone can't decide.
 */
export function exerciseMetrics(
  category: string | null,
  points: readonly ExerciseHistoryPoint[],
  sets: readonly ExerciseHistorySet[],
): ExerciseMetric[] {
  const logged = (of: "reps" | "weightKg" | "distanceMeters") =>
    points.some((p) => p[of]) || sets.some((s) => s[of]);
  const reps = logged("reps");
  const distance = logged("distanceMeters");
  const time =
    points.some((p) => p.durationSeconds) ||
    sets.some((s) => s.durationSeconds);
  const weight: ExerciseMetric[] = logged("weightKg") ? ["weight"] : [];
  if (category === "plyometric" && distance) return ["reps", "jump", ...weight];
  if (
    category === "cardio"
      ? distance || time || !reps
      : !reps && (distance || time)
  )
    return [
      "distance",
      "time",
      ...(reps ? (["reps"] as const) : []),
      ...weight,
    ];
  return ["weight", "reps", "estimate", "volume"];
}

const valueOf: Record<
  ExerciseMetric,
  (p: ExerciseHistoryPoint) => number | null
> = {
  weight: (p) => p.weightKg,
  reps: (p) => p.reps,
  estimate: (p) => p.estimatedOneRepMaxKg,
  volume: (p) => p.volumeKg,
  distance: (p) => p.distanceMeters,
  time: (p) => p.durationSeconds,
  jump: (p) => p.bestDistanceMeters,
};

/** The first of `metrics` with anything on the chart. */
export function firstMetric(
  metrics: readonly ExerciseMetric[],
  points: readonly ExerciseHistoryPoint[],
): ExerciseMetric {
  return (
    metrics.find((m) => points.some((p) => valueOf[m](p) != null)) ??
    metrics[0]!
  );
}

/** As many decimals as the value needs, up to `most`: 61.25, 62.5, 100. */
function decimals(value: number, most: number): number {
  const full = Number(value.toFixed(most));
  let digits = 0;
  while (digits < most && Number(value.toFixed(digits)) !== full) digits++;
  return digits;
}

type Scale = {
  unit: string;
  digits: number;
  /** Decimals for one exact value (a 61.25 kg set), where `digits` rounds. */
  exact: number;
  convert: (stored: number) => number;
  /** Keeps a flat history from looking like a cliff. */
  minSpan: number;
};

const units = (weightUnit: WeightUnit) =>
  weightUnit === "lb" ? ("imperial" as const) : ("metric" as const);

function scaleOf(metric: ExerciseMetric, weightUnit: WeightUnit): Scale {
  const weight = (v: number) => weightInUnit(v, weightUnit);
  switch (metric) {
    case "weight":
    case "estimate":
      return {
        unit: weightUnit,
        digits: 1,
        exact: metric === "weight" ? 2 : 1,
        convert: weight,
        minSpan: weightUnit === "lb" ? 10 : 5,
      };
    case "volume":
      return {
        unit: weightUnit,
        digits: 0,
        exact: 0,
        convert: weight,
        minSpan: 100,
      };
    case "reps":
      return {
        unit: t("train:records.reps"),
        digits: 0,
        exact: 0,
        convert: (v) => v,
        minSpan: 4,
      };
    case "distance":
      return {
        unit: activityDistanceUnit(units(weightUnit)),
        digits: 2,
        exact: 2,
        convert: (v) => activityDistanceFromMeters(v, units(weightUnit)),
        minSpan: 1,
      };
    case "jump":
      return {
        unit: jumpDistanceUnit(units(weightUnit)),
        digits: 0,
        exact: 1,
        convert: (v) => jumpDistanceFromMeters(v, units(weightUnit)),
        minSpan: 20,
      };
    case "time":
      return {
        unit: t("train:exercise.history.minutes"),
        digits: 1,
        exact: 1,
        convert: (v) => v / 60,
        minSpan: 4,
      };
  }
}

/** Totals add up over a day with two workouts; the others keep the best. */
const ADDS_UP: ReadonlySet<ExerciseMetric> = new Set([
  "volume",
  "distance",
  "time",
]);

function series(
  points: readonly ExerciseHistoryPoint[],
  metric: ExerciseMetric,
  scale: Scale,
): TimedValue[] {
  const byDay = new Map<string, number>();
  for (const p of points) {
    const value = valueOf[metric](p);
    if (value == null) continue;
    const before = byDay.get(p.day);
    byDay.set(
      p.day,
      before == null
        ? value
        : ADDS_UP.has(metric)
          ? before + value
          : Math.max(before, value),
    );
  }
  return [...byDay]
    .map(([day, value]) => ({ t: dayNoon(day), value: scale.convert(value) }))
    .sort((a, b) => a.t - b.t);
}

/** The headline and chart for one metric over the selected range. */
export function exerciseHistoryView(
  points: readonly ExerciseHistoryPoint[],
  p: {
    metric: ExerciseMetric;
    weightUnit: WeightUnit;
    range: HistoryRange;
    now: Date;
  },
): Pick<HistoryScreenView, "summary" | "chart"> & { digits: number } {
  const scale = scaleOf(p.metric, p.weightUnit);
  const { unit, digits } = scale;
  const values = series(points, p.metric, scale);
  const summary = bodyRangeSummary(values, p.range, p.now, {
    unit,
    digits,
    // Less than last time is not bad news: it can be a planned easy week.
    lowerIsBetter: null,
  });
  // One y axis for all 12 months, so changing the range never rescales it.
  const domain = niceDomain(
    values.map((v) => v.value),
    { minSpan: scale.minSpan },
  );
  return {
    digits,
    summary: {
      eyebrow: t("train:history.eyebrowLatest"),
      value:
        summary.latest == null
          ? null
          : fmtNumber(summary.latest, decimals(summary.latest, scale.exact)),
      unit,
      change: summary.change,
      facts: [],
    },
    chart: domain && {
      points: values,
      window: rangeWindow(p.range, p.now),
      domain:
        p.metric === "reps"
          ? { ...domain, ticks: domain.ticks.filter(Number.isInteger) }
          : domain,
      ticks: xTicks(p.range, p.now),
      showDots: p.range === "1m" || values.length < 12,
      goal: null,
      emptyInRange: summary.count === 0,
      accessibilityLabel: [
        t("train:exercise.history.chartLabel", {
          name: metricLabel(p.metric),
          span: HISTORY_RANGE_LAST[p.range],
        }),
        summary.change?.text,
        summary.latest == null
          ? t("train:history.nothingLogged")
          : t("train:history.latest", {
              value: withUnit(summary.latest, unit, digits),
            }),
      ]
        .filter(Boolean)
        .join(", "),
    },
  };
}

const shownJump = (meters: number, unit: WeightUnit) => {
  const { convert, unit: name, exact } = scaleOf("jump", unit);
  return withUnit(convert(meters), name, decimals(convert(meters), exact));
};

type FactKey = "weight" | "estimate" | "set" | "distance" | "time";
export type ExerciseFact = { key: string; label: string; value: string };

const shownWeight = (kg: number, unit: WeightUnit) => {
  const shown = weightInUnit(kg, unit);
  return withUnit(shown, unit, decimals(shown, 2));
};
const shownDistance = (meters: number, unit: WeightUnit) =>
  withUnit(
    activityDistanceFromMeters(meters, units(unit)),
    activityDistanceUnit(units(unit)),
    2,
  );

/** All-time bests, only the ones there are, and the number of workouts. */
export function exerciseFacts(
  o: ExerciseHistoryOverview,
  metrics: readonly ExerciseMetric[],
  weightUnit: WeightUnit,
): ExerciseFact[] {
  const best = o.performance;
  const lifts = metrics.includes("weight") ? best : null;
  const far = o.longestDistanceMeters;
  const facts: [FactKey, string | null | undefined][] = [
    ["weight", lifts && shownWeight(lifts.heaviestSet.weightKg, weightUnit)],
    [
      "estimate",
      lifts?.estimatedOneRepMax &&
        withUnit(
          weightInUnit(lifts.estimatedOneRepMax.estimateKg, weightUnit),
          weightUnit,
          1,
        ),
    ],
    [
      "set",
      lifts &&
        `${shownWeight(lifts.bestSetVolume.source.weightKg, weightUnit)} × ${lifts.bestSetVolume.source.reps}`,
    ],
    [
      "distance",
      far == null
        ? null
        : metrics.includes("jump")
          ? shownJump(far, weightUnit)
          : metrics.includes("distance")
            ? shownDistance(far, weightUnit)
            : null,
    ],
    [
      "time",
      metrics.includes("time") && o.longestDurationSeconds != null
        ? clock(o.longestDurationSeconds)
        : null,
    ],
  ];
  return [
    ...facts.flatMap(([key, value]) =>
      value
        ? [{ key, label: t(`train:exercise.history.fact.${key}`), value }]
        : [],
    ),
    {
      key: "workouts",
      label: t("train:exercise.history.fact.workouts"),
      value: fmtNumber(o.workouts),
    },
  ];
}

export type ExerciseSetCell = {
  metric: ExerciseMetric;
  /** The number alone, for the table: "102.5"; "–" when there is none. */
  short: string;
  /** On its own: "Weight 102.5 kg", "12 reps"; null when there is none. */
  full: string | null;
};
export type ExerciseSetRow = {
  id: string;
  number: number;
  cells: ExerciseSetCell[];
  accessibilityLabel: string;
};
export type ExerciseWorkoutView = {
  id: string;
  name: string;
  date: string;
  rows: ExerciseSetRow[];
};

function cell(
  set: ExerciseHistorySet,
  metric: ExerciseMetric,
  unit: WeightUnit,
): ExerciseSetCell {
  const stored: Record<ExerciseMetric, number | null> = {
    weight: set.weightKg,
    reps: set.reps,
    estimate: set.estimatedOneRepMaxKg,
    volume: set.volumeKg,
    distance: set.distanceMeters,
    time: set.durationSeconds,
    jump: set.distanceMeters,
  };
  const value = stored[metric];
  if (value == null) return { metric, short: "–", full: null };
  const name = metricLabel(metric);
  if (metric === "time")
    return { metric, short: clock(value), full: `${name} ${clock(value)}` };
  const scale = scaleOf(metric, unit);
  const shown = scale.convert(value);
  const digits = decimals(shown, scale.exact);
  return {
    metric,
    short: fmtNumber(shown, digits),
    // "12 reps" already says what it is.
    full:
      metric === "reps"
        ? withUnit(shown, scale.unit, digits)
        : `${name} ${withUnit(shown, scale.unit, digits)}`,
  };
}

/** The unit under a column's name; none for reps and time. */
export function columnUnit(
  metric: ExerciseMetric,
  weightUnit: WeightUnit,
): string | null {
  return metric === "reps" || metric === "time"
    ? null
    : scaleOf(metric, weightUnit).unit;
}

/** A past workout as its rows of sets. */
export function exerciseWorkoutView(
  w: ExerciseHistoryWorkout,
  metrics: readonly ExerciseMetric[],
  weightUnit: WeightUnit,
): ExerciseWorkoutView {
  return {
    id: w.id,
    name: sessionDisplayName(w.name ?? t("train:history.workoutHeading")),
    date: fullDate(dayNoon(w.day)),
    rows: w.sets.map((set, i) => {
      const cells = metrics.map((m) => cell(set, m, weightUnit));
      return {
        id: set.id,
        number: i + 1,
        cells,
        accessibilityLabel: [
          t("train:exercise.history.setNumber", { number: i + 1 }),
          ...cells.flatMap((c) => c.full ?? []),
        ].join(", "),
      };
    }),
  };
}

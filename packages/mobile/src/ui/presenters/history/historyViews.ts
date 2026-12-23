import type { BodyTrendPoint } from "@/domain/models/progress";
import {
  bodyRangeSummary,
  DAY_MS,
  dayNoon,
  dayStart,
  directionOf,
  fmtNumber,
  groupByMonth,
  HISTORY_RANGE_DAYS,
  HISTORY_RANGE_LAST,
  niceDomain,
  rangeWindow,
  rowDate,
  shortDate,
  signedValue,
  stepsRangeSummary,
  toneOf,
  weeklyBuckets,
  withUnit,
  xTicks,
  type ChangeView,
  type HistoryRange,
  type TimedValue,
  type XTick,
  type YDomain,
} from "@/domain/services/historyChart";
import type { StepsDay } from "@/domain/services/stepsHistory";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import type { HistoryBar } from "./HistoryChart";
import type { HistoryFact } from "./HistorySummary";
import type { HistorySectionView } from "./HistoryList";
import { t } from "@persistence/i18n";

/**
 * View models for the Weight / Body fat and Steps history screens: what the
 * shared chart, summary and list draw for the selected range. Pure; `now` is
 * passed in.
 */

export type BodyHistoryMetric = "weight" | "bodyFat";

export type HistoryChartView = {
  points?: TimedValue[];
  bars?: HistoryBar[];
  window: { start: number; end: number };
  domain: YDomain;
  ticks: XTick[];
  showDots: boolean;
  goal: number | null;
  accessibilityLabel: string;
  /** Nothing to draw in this range (the axis still shows). */
  emptyInRange: boolean;
};

export type HistoryScreenView = {
  summary: {
    eyebrow: string;
    value: string | null;
    unit: string;
    change: ChangeView | null;
    facts: HistoryFact[];
  };
  chart: HistoryChartView | null;
  sections: HistorySectionView[];
};

/** A line breaks across a gap of more than 45 days. */
export const BODY_MAX_GAP_MS = 45 * DAY_MS;

function metricValue(
  point: BodyTrendPoint,
  metric: BodyHistoryMetric,
): number | null {
  return metric === "weight" ? point.weightKg : point.bodyFat;
}

function pointTime(point: BodyTrendPoint): number {
  return point.measuredAt
    ? new Date(point.measuredAt).getTime()
    : dayNoon(point.date);
}

/** Full rows sorted by timestamp plus latest-per-calendar-day chart points. */
export function prepareMetricHistory(
  points: readonly BodyTrendPoint[],
  metric: BodyHistoryMetric,
): { entries: BodyTrendPoint[]; graphPoints: BodyTrendPoint[] } {
  const entries = points
    .filter((point) => metricValue(point, metric) != null)
    .sort((a, b) => pointTime(a) - pointTime(b));
  const latestByDay = new Map<string, BodyTrendPoint>();
  for (const point of entries) latestByDay.set(point.date, point);
  return { entries, graphPoints: [...latestByDay.values()] };
}

/** Weight / Body fat history for the selected range. */
export function bodyHistoryView(
  points: readonly BodyTrendPoint[],
  p: {
    metric: BodyHistoryMetric;
    weightUnit: WeightUnit;
    range: HistoryRange;
    now: Date;
  },
): HistoryScreenView {
  const isWeight = p.metric === "weight";
  const unit = isWeight ? p.weightUnit : "%";
  const title = isWeight
    ? t("train:history.weight")
    : t("train:history.bodyFat");
  const lowerIsBetter = isWeight ? null : true;
  const convert = (v: number) => (isWeight ? weightInUnit(v, p.weightUnit) : v);
  const { entries, graphPoints } = prepareMetricHistory(points, p.metric);
  const series: TimedValue[] = graphPoints.map((point) => ({
    t: dayNoon(point.date),
    value: convert(metricValue(point, p.metric)!),
  }));
  const window = rangeWindow(p.range, p.now);
  const yearStart = rangeWindow("12m", p.now).start;

  const summary = bodyRangeSummary(series, p.range, p.now, {
    unit,
    lowerIsBetter,
  });
  const fixed = (v: number | null) => (v == null ? null : fmtNumber(v, 1));

  // The y axis comes from the whole 12 months so switching ranges never
  // rescales it: a longer range only adds history to the left.
  const yearValues = series.filter((s) => s.t >= yearStart).map((s) => s.value);
  const domain = niceDomain(
    yearValues.length ? yearValues : series.map((s) => s.value),
    {
      minSpan: isWeight ? (p.weightUnit === "lb" ? 4 : 2) : 2,
    },
  );

  const span = HISTORY_RANGE_LAST[p.range];
  const latestText =
    summary.latest != null
      ? t("train:history.latest", {
          value: withUnit(summary.latest, unit, 1),
        })
      : t("train:history.nothingLogged");
  const chart: HistoryChartView | null = domain
    ? {
        points: series,
        window,
        domain,
        ticks: xTicks(p.range, p.now),
        showDots: p.range === "1m",
        goal: null,
        emptyInRange: summary.count === 0,
        accessibilityLabel: [
          t("train:history.chartLabel", { title, span }),
          summary.change?.text,
          latestText,
        ]
          .filter(Boolean)
          .join(", "),
      }
    : null;

  const inRange = entries.filter((e) => {
    const t = dayNoon(e.date);
    return t >= window.start && t < window.end;
  });
  const rows = inRange.map((point, i) => {
    const value = convert(metricValue(point, p.metric)!);
    const prev = i > 0 ? inRange[i - 1] : entries[entries.indexOf(point) - 1];
    let change: ChangeView | null = null;
    if (prev) {
      const delta = value - convert(metricValue(prev, p.metric)!);
      const direction = directionOf(delta);
      change = {
        text: signedValue(delta, unit),
        direction,
        tone: toneOf(direction, lowerIsBetter),
      };
    }
    return {
      t: dayNoon(point.date),
      key: point.id ?? point.measuredAt ?? `${point.date}-${value}-${i}`,
      date: rowDate(dayNoon(point.date), p.now),
      sub: point.source ?? null,
      value: withUnit(value, unit, 1),
      change,
    };
  });
  const sections = groupByMonth([...rows].reverse(), p.range !== "1m").map(
    (g) => ({ key: g.key, title: g.title, rows: g.items }),
  );

  return {
    summary: {
      eyebrow: t("train:history.eyebrowLatest"),
      value: fixed(summary.latest),
      unit,
      change: summary.change,
      facts:
        summary.low != null && summary.high != null && summary.count > 1
          ? [
              {
                label: t("train:history.fact.low"),
                value: withUnit(summary.low, unit, 1),
              },
              {
                label: t("train:history.fact.high"),
                value: withUnit(summary.high, unit, 1),
              },
            ]
          : [],
    },
    chart,
    sections,
  };
}

/** Steps history for the selected range; `all` is the 12-month read. */
export function stepsHistoryView(
  all: readonly StepsDay[],
  p: { range: HistoryRange; goal: number | null; now: Date },
): HistoryScreenView {
  const days = HISTORY_RANGE_DAYS[p.range];
  const current = all.slice(-days);
  const summary = stepsRangeSummary(all, p.range);
  const today = all.at(-1)?.steps ?? null;
  const window = rangeWindow(p.range, p.now);

  // Same y axis on every range: the tallest day in the year (or the goal).
  const domain = niceDomain([...all.map((d) => d.steps ?? 0), p.goal ?? 0], {
    minSpan: 2000,
    includeZero: true,
  })!;
  const bars: HistoryBar[] =
    p.range === "1m"
      ? current.map((d, i) => ({
          from: dayStart(d.day),
          to: dayStart(d.day) + DAY_MS,
          value: d.steps,
          highlight: i === current.length - 1,
        }))
      : weeklyBuckets(current).map((b, i, list) => ({
          from: dayStart(b.from),
          to: dayStart(b.to) + DAY_MS,
          value: b.average,
          highlight: i === list.length - 1,
        }));
  const span = HISTORY_RANGE_LAST[p.range];
  const avgText =
    summary.average != null
      ? t("train:history.average", { number: fmtNumber(summary.average) })
      : t("train:history.noSteps");
  const chart: HistoryChartView = {
    bars,
    window,
    domain,
    ticks: xTicks(p.range, p.now),
    showDots: false,
    goal: p.goal,
    emptyInRange: summary.average == null,
    accessibilityLabel: [
      p.range === "1m"
        ? t("train:history.stepsLabel.daily", { span })
        : t("train:history.stepsLabel.weekly", { span }),
      avgText,
      summary.comparison?.text,
      today != null
        ? t("train:history.todaySteps", { number: fmtNumber(today) })
        : null,
      p.goal != null
        ? t("train:history.goalSteps", { number: fmtNumber(p.goal) })
        : null,
    ]
      .filter(Boolean)
      .join(", "),
  };

  const rows = current
    .filter((d) => d.steps != null && d.steps > 0)
    .map((d) => ({
      t: dayNoon(d.day),
      key: d.day,
      date: rowDate(dayNoon(d.day), p.now),
      value: withUnit(d.steps!, "steps"),
    }))
    .reverse();
  const sections = groupByMonth(rows, p.range !== "1m").map((g) => ({
    key: g.key,
    title: g.title,
    rows: g.items,
  }));

  const facts = [
    {
      label: t("train:history.fact.today"),
      value: today != null && today > 0 ? fmtNumber(today) : "—",
    },
    ...(summary.best
      ? [
          {
            label: t("train:history.fact.best"),
            value: `${fmtNumber(summary.best.steps)} · ${shortDate(dayNoon(summary.best.day))}`,
          },
        ]
      : []),
    ...(p.goal != null
      ? [{ label: t("train:history.fact.goal"), value: fmtNumber(p.goal) }]
      : []),
  ];

  return {
    summary: {
      eyebrow: t("train:history.eyebrowAverage", {
        range: p.range.toUpperCase(),
      }),
      value: summary.average != null ? fmtNumber(summary.average) : null,
      unit: t("train:history.stepsUnit"),
      change: summary.comparison,
      facts,
    },
    chart,
    sections,
  };
}

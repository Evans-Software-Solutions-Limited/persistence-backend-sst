/**
 * History charts (Weight, Body fat and Steps history, and the You tiles):
 * pure helpers for the ranges, the y axis, the date axis, the chart
 * geometry and the summary wording.
 *
 * Brad, 15 Dec: the charts must show something. The y axis carries units at
 * round steps and stays the same across 1M / 3M / 12M (worked out once from
 * the full 12 months), points sit at their real date across the selected
 * window, and the summary says what changed.
 */

import { currentLanguage, t as translate } from "@persistence/i18n";
import { displayLocale, plainNumber } from "@/shared/utils";

export type HistoryRange = "1m" | "3m" | "12m";

/** Days in each range: 1M = 30, 3M = 90, 12M = 365. */
export const HISTORY_RANGE_DAYS: Record<HistoryRange, number> = {
  "1m": 30,
  "3m": 90,
  "12m": 365,
};

export const HISTORY_RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  {
    value: "1m",
    get label() {
      return translate("train:history.range.1m");
    },
  },
  {
    value: "3m",
    get label() {
      return translate("train:history.range.3m");
    },
  },
  {
    value: "12m",
    get label() {
      return translate("train:history.range.12m");
    },
  },
];

/** "3 months", for "−2.4 kg in 3 months". */
export const HISTORY_RANGE_SPAN: Record<HistoryRange, string> = {
  get "1m"() {
    return translate("train:history.span.1m");
  },
  get "3m"() {
    return translate("train:history.span.3m");
  },
  get "12m"() {
    return translate("train:history.span.12m");
  },
};

/** "month", "3 months": for "the last month", "the last 3 months". */
export const HISTORY_RANGE_LAST: Record<HistoryRange, string> = {
  get "1m"() {
    return translate("train:history.last.1m");
  },
  get "3m"() {
    return translate("train:history.last.3m");
  },
  get "12m"() {
    return translate("train:history.last.12m");
  },
};

export const DAY_MS = 86_400_000;

/** A reading at an instant (ms since epoch). */
export type TimedValue = { t: number; value: number };

export type Tone = "good" | "bad" | "neutral";

/** A change worded for the screen, with whether it reads as good news. */
export type ChangeView = {
  text: string;
  direction: "up" | "down" | "flat";
  tone: Tone;
};

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

/** en-GB with fixed decimals: 8,240 / 78.4. */
export function fmtNumber(n: number, digits = 0): string {
  return n.toLocaleString(displayLocale("en-GB"), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** A unit after a value: "78.4 kg", "18.2 %", "8,240 steps". */
export function withUnit(n: number, unit: string, digits = 0): string {
  const number = fmtNumber(n, digits);
  // "steps" is also the chart's code for the unit, so it arrives in English.
  return unit === "steps"
    ? translate("train:history.stepsValue", {
        count: Number(n.toFixed(digits)),
        number,
      })
    : `${number} ${unit}`;
}

function tidy(n: number): number {
  return Number(n.toFixed(6));
}

// ---------------------------------------------------------------------------
// Windows and dates
// ---------------------------------------------------------------------------

/** Local midnight at the start of `d`'s day. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * The range's window: from local midnight `days − 1` days ago to the end of
 * today, so 1M is the 30 calendar days ending today.
 */
export function rangeWindow(
  range: HistoryRange,
  now: Date,
): { start: number; end: number } {
  const days = HISTORY_RANGE_DAYS[range];
  const today = startOfDay(now);
  const start = new Date(today);
  start.setDate(start.getDate() - (days - 1));
  const end = new Date(today);
  end.setDate(end.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

/** Local noon of a "YYYY-MM-DD" day, so a day's point sits mid-day. */
export function dayNoon(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12).getTime();
}

/** Local midnight of a "YYYY-MM-DD" day. */
export function dayStart(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).getTime();
}

/** "Sep", never en-GB's "Sept". */
function monthShort(d: Date): string {
  return d.toLocaleDateString(displayLocale("en-US"), { month: "short" });
}

/** "12 Oct". */
export function shortDate(t: number): string {
  const d = new Date(t);
  return currentLanguage() === "en"
    ? `${d.getDate()} ${monthShort(d)}`
    : d.toLocaleDateString(displayLocale(), {
        day: "numeric",
        month: "short",
      });
}

/** "October 2026", for a list section. */
export function monthTitle(t: number): string {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString(
    displayLocale("en-GB"),
    { month: "long", year: "numeric" },
  );
}

export type XTick = { t: number; label: string };

/**
 * Date ticks for the range: weekly for 1M ("8 Dec"), month starts for 3M
 * ("Oct"), every third month start for 12M ("Apr '26").
 */
export function xTicks(range: HistoryRange, now: Date): XTick[] {
  const { start, end } = rangeWindow(range, now);
  if (range === "1m") {
    const ticks: XTick[] = [];
    const today = startOfDay(now);
    for (let k = 4; k >= 0; k--) {
      const d = new Date(today);
      d.setDate(d.getDate() - 7 * k);
      const t = d.getTime() + DAY_MS / 2;
      if (t >= start) ticks.push({ t, label: shortDate(t) });
    }
    return ticks;
  }
  const ticks: XTick[] = [];
  const first = new Date(start);
  const cursor = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  while (cursor.getTime() < end) {
    const m = cursor.getMonth();
    if (range === "3m") {
      ticks.push({ t: cursor.getTime(), label: monthShort(cursor) });
    } else if (m % 3 === 0) {
      const yy = String(cursor.getFullYear() % 100).padStart(2, "0");
      ticks.push({
        t: cursor.getTime(),
        label: `${monthShort(cursor)} '${yy}`,
      });
    }
    cursor.setMonth(m + 1);
  }
  return ticks;
}

// ---------------------------------------------------------------------------
// Y axis
// ---------------------------------------------------------------------------

/** 1, 2, 2.5 or 5 × a power of ten, at or above `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const nice =
    norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return tidy(nice * mag);
}

export type YDomain = { min: number; max: number; ticks: number[] };

/**
 * A y axis over `values`, padded and rounded out to round steps, with about
 * `targetTicks` intervals. `minSpan` keeps a flat history from turning a
 * 0.1 kg wobble into a cliff; `includeZero` starts the axis at zero (bars).
 * Null with no values.
 */
export function niceDomain(
  values: readonly number[],
  opts: { minSpan: number; includeZero?: boolean; targetTicks?: number },
): YDomain | null {
  const finite = values.filter((v) => Number.isFinite(v));
  if (!finite.length) return null;
  const targetTicks = opts.targetTicks ?? 4;
  let lo = opts.includeZero ? 0 : Math.min(...finite);
  let hi = Math.max(...finite);
  const span = hi - lo;
  if (span < opts.minSpan) {
    const grow = opts.minSpan - span;
    if (opts.includeZero) hi += grow;
    else {
      lo -= grow / 2;
      hi += grow / 2;
    }
  } else {
    const pad = span * 0.08;
    hi += pad;
    if (!opts.includeZero) lo -= pad;
  }
  if (lo < 0 && Math.min(...finite) >= 0) lo = 0;
  const step = niceStep((hi - lo) / targetTicks);
  const min = tidy(Math.floor(lo / step) * step);
  let max = tidy(Math.ceil(hi / step) * step);
  if (max <= min) max = tidy(min + step);
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 1000; v = tidy(v + step)) ticks.push(v);
  return { min, max, ticks };
}

/** Axis label: "76 kg", "18.5 %", steps as "0", "5k", "12.5k". */
export function axisLabel(value: number, unit: string): string {
  if (unit === "steps") {
    if (value === 0) return "0";
    return value >= 1000
      ? `${plainNumber(Number((value / 1000).toFixed(1)))}k`
      : String(Math.round(value));
  }
  return `${plainNumber(Number(value.toFixed(1)))} ${unit}`;
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

export type Plot = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** An instant's x across the window. */
export function scaleX(t: number, x0: number, x1: number, plot: Plot): number {
  const span = x1 - x0 || 1;
  return plot.left + ((t - x0) / span) * plot.width;
}

/** A value's y on the domain (SVG y grows downwards). */
export function scaleY(value: number, domain: YDomain, plot: Plot): number {
  const span = domain.max - domain.min || 1;
  return plot.top + ((domain.max - value) / span) * plot.height;
}

/**
 * Split readings where the gap between two is longer than `maxGapMs`, so a
 * months-long break draws as a break rather than a long straight line.
 */
export function splitAtGaps(
  points: readonly TimedValue[],
  maxGapMs: number,
): TimedValue[][] {
  const runs: TimedValue[][] = [];
  for (const p of points) {
    const run = runs.at(-1);
    const prev = run?.at(-1);
    if (run && prev && p.t - prev.t <= maxGapMs) run.push(p);
    else runs.push([p]);
  }
  return runs;
}

function sign(n: number): number {
  return n < 0 ? -1 : n > 0 ? 1 : 0;
}

/**
 * A smooth path through screen points that never overshoots a reading
 * (monotone cubic, as d3's curveMonotoneX), so a dip on the chart is a dip
 * in the data.
 */
export function smoothPath(pts: readonly [number, number][]): string {
  if (!pts.length) return "";
  const [fx, fy] = pts[0]!;
  if (pts.length === 1) return `M ${fx} ${fy}`;
  const n = pts.length;
  const slope = (i: number) => {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    return x1 === x0 ? 0 : (y1 - y0) / (x1 - x0);
  };
  const tangents = pts.map((_, i) => {
    if (i === 0) return slope(0);
    if (i === n - 1) return slope(n - 2);
    const s0 = slope(i - 1);
    const s1 = slope(i);
    const h0 = pts[i]![0] - pts[i - 1]![0];
    const h1 = pts[i + 1]![0] - pts[i]![0];
    const p = h0 + h1 ? (s0 * h1 + s1 * h0) / (h0 + h1) : 0;
    return (
      (sign(s0) + sign(s1)) *
      Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p))
    );
  });
  const r = (v: number) => Math.round(v * 10) / 10;
  let d = `M ${r(fx)} ${r(fy)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    const dx = (x1 - x0) / 3;
    d += ` C ${r(x0 + dx)} ${r(y0 + dx * tangents[i]!)} ${r(x1 - dx)} ${r(y1 - dx * tangents[i + 1]!)} ${r(x1)} ${r(y1)}`;
  }
  return d;
}

/** The area under a smooth line, closed down to `baseY`. */
export function areaPath(
  pts: readonly [number, number][],
  baseY: number,
): string {
  if (pts.length < 2) return "";
  const r = (v: number) => Math.round(v * 10) / 10;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  return `${smoothPath(pts)} L ${r(last[0])} ${r(baseY)} L ${r(first[0])} ${r(baseY)} Z`;
}

// ---------------------------------------------------------------------------
// Scrubbing (press and hold on the chart)
// ---------------------------------------------------------------------------

/**
 * Something the finger can select: a reading (`t` is its instant) or a bar
 * (`t` is its middle, `from` / `to` its edges).
 */
export type ChartTarget = {
  t: number;
  value: number;
  from?: number;
  to?: number;
};

/**
 * What the finger can select, oldest first: the readings inside the window,
 * or the bars that have a value (an empty day has nothing to read out).
 */
export function chartTargets(
  points: readonly TimedValue[] | undefined,
  bars:
    | readonly { from: number; to: number; value: number | null }[]
    | undefined,
  window: { start: number; end: number },
): ChartTarget[] {
  if (bars?.length)
    return bars.flatMap((b) =>
      b.value != null && b.value > 0
        ? [{ t: (b.from + b.to) / 2, value: b.value, from: b.from, to: b.to }]
        : [],
    );
  return (points ?? [])
    .filter((p) => p.t >= window.start && p.t <= window.end)
    .map((p) => ({ t: p.t, value: p.value }));
}

/**
 * The index of the screen x nearest to the finger's `x` (the earlier one on
 * a tie); null with nothing to pick.
 */
export function nearestIndex(xs: readonly number[], x: number): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const dist = Math.abs(xs[i]! - x);
    if (dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * The next (`delta` 1) or previous (−1) selection, for the accessibility
 * actions: from nothing selected, "next" starts at the oldest and
 * "previous" at the latest; it stops at either end. Null with no targets.
 */
export function stepIndex(
  current: number | null,
  delta: 1 | -1,
  count: number,
): number | null {
  if (count <= 0) return null;
  if (current == null) return delta > 0 ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, current + delta));
}

/** "25 Oct 2026". */
export function fullDate(t: number): string {
  const d = new Date(t);
  return currentLanguage() === "en"
    ? `${shortDate(t)} ${d.getFullYear()}`
    : d.toLocaleDateString(displayLocale(), {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

export type ChartTooltip = {
  /** "82.4 kg", "18.2 %", "8,412 steps". */
  value: string;
  /** "25 Oct 2026", or "w/c 20 Oct" for a weekly bar. */
  date: string;
  /** "Daily avg" on a weekly bar (its value is the week's daily average). */
  note: string | null;
};

/**
 * The tooltip for a selected target: the value with its unit (steps whole,
 * weight and body fat to one decimal, as in the list) and its date.
 */
export function chartTooltip(
  target: ChartTarget,
  unit: string,
  digits = 1,
): ChartTooltip {
  const value =
    unit === "steps"
      ? withUnit(Math.round(target.value), unit)
      : withUnit(target.value, unit, digits);
  const weekly =
    target.from != null &&
    target.to != null &&
    target.to - target.from > DAY_MS * 1.5;
  if (weekly)
    return {
      value,
      date: translate("train:history.weekOf", {
        date: shortDate(target.from!),
      }),
      note: translate("train:history.dailyAvg"),
    };
  return { value, date: fullDate(target.from ?? target.t), note: null };
}

/**
 * The tooltip card's left edge: beside the guide line at `anchor`, on the
 * right unless that would run past `max`, then on the left, and never
 * outside `min`..`max`.
 */
export function tooltipLeft(
  anchor: number,
  cardWidth: number,
  bounds: { min: number; max: number; gap?: number },
): number {
  const gap = bounds.gap ?? 8;
  const right = anchor + gap;
  const left =
    right + cardWidth <= bounds.max ? right : anchor - gap - cardWidth;
  return Math.max(bounds.min, Math.min(left, bounds.max - cardWidth));
}

// ---------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------

/** "−2.4 kg", "+1.1 %": a true minus sign. */
export function signedValue(delta: number, unit: string, digits = 1): string {
  const r = Number(delta.toFixed(digits));
  const s = r > 0 ? "+" : r < 0 ? "−" : "±";
  return `${s}${fmtNumber(Math.abs(r), digits)} ${unit}`;
}

/** Up, down or flat, after rounding to what the screen shows. */
export function directionOf(
  delta: number,
  digits = 1,
): ChangeView["direction"] {
  const r = Number(delta.toFixed(digits));
  return r > 0 ? "up" : r < 0 ? "down" : "flat";
}

/**
 * Whether a move reads as good news. Null `lowerIsBetter` (weight, with no
 * weight goal in the app) keeps every move neutral.
 */
export function toneOf(
  direction: ChangeView["direction"],
  lowerIsBetter: boolean | null,
): Tone {
  if (direction === "flat" || lowerIsBetter == null) return "neutral";
  return (direction === "down") === lowerIsBetter ? "good" : "bad";
}

export type BodySummary = {
  latest: number | null;
  /** "−2.4 kg in 3 months" / "+0.6 kg since 12 Oct"; null without a baseline. */
  change: ChangeView | null;
  low: number | null;
  high: number | null;
  /** Readings inside the window. */
  count: number;
};

/**
 * Weight / body fat over the selected range: the latest reading, the change
 * from the start of the range (the last reading before it, else the first
 * inside it), and the range's low and high. `points` oldest first.
 */
export function bodyRangeSummary(
  points: readonly TimedValue[],
  range: HistoryRange,
  now: Date,
  opts: { unit: string; digits?: number; lowerIsBetter: boolean | null },
): BodySummary {
  const digits = opts.digits ?? 1;
  const { start, end } = rangeWindow(range, now);
  const inside = points.filter((p) => p.t >= start && p.t < end);
  const before = points.filter((p) => p.t < start).at(-1);
  const latest = inside.at(-1) ?? null;
  const values = inside.map((p) => p.value);
  const empty: BodySummary = {
    latest: latest?.value ?? null,
    change: null,
    low: values.length ? Math.min(...values) : null,
    high: values.length ? Math.max(...values) : null,
    count: inside.length,
  };
  if (!latest) return empty;
  const baseline = before ?? (inside.length > 1 ? inside[0]! : null);
  if (!baseline) return empty;
  const delta = latest.value - baseline.value;
  const direction = directionOf(delta, digits);
  const when = before
    ? translate("train:history.change.in", { span: HISTORY_RANGE_SPAN[range] })
    : translate("train:history.change.since", {
        date: shortDate(baseline.t),
      });
  return {
    ...empty,
    change: {
      text:
        direction === "flat"
          ? translate("train:history.change.none", { when })
          : translate("train:history.change.value", {
              change: signedValue(delta, opts.unit, digits),
              when,
            }),
      direction,
      tone: toneOf(direction, opts.lowerIsBetter),
    },
  };
}

/**
 * The You tile line: "▼ 1.2 kg · 30 days" against the reading from
 * `windowDays` ago (the last one before, else the first inside). Null when
 * there is nothing to compare.
 */
export function tileChange(
  points: readonly TimedValue[],
  now: Date,
  opts: {
    unit: string;
    windowDays?: number;
    digits?: number;
    lowerIsBetter: boolean | null;
  },
): ChangeView | null {
  const days = opts.windowDays ?? 30;
  const digits = opts.digits ?? 1;
  const since = now.getTime() - days * DAY_MS;
  const latest = points.at(-1);
  if (!latest || latest.t < since) return null;
  const baseline =
    points.filter((p) => p.t < since).at(-1) ??
    points.find((p) => p.t >= since && p !== latest);
  if (!baseline) return null;
  const delta = latest.value - baseline.value;
  const direction = directionOf(delta, digits);
  const arrow = direction === "up" ? "▲" : direction === "down" ? "▼" : "";
  return {
    text:
      direction === "flat"
        ? translate("train:history.tile.none", { days })
        : translate("train:history.tile.value", {
            arrow,
            value: fmtNumber(Math.abs(Number(delta.toFixed(digits))), digits),
            unit: opts.unit,
            days,
          }),
    direction,
    tone: toneOf(direction, opts.lowerIsBetter),
  };
}

/** A mini chart's points scaled to their own min–max, x by time. */
export function miniChart(
  points: readonly TimedValue[],
  dims: { w: number; h: number; pad?: number },
): { line: string; area: string; last: [number, number] } | null {
  if (points.length < 2) return null;
  const pad = dims.pad ?? 4;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const t0 = points[0]!.t;
  const t1 = points[points.length - 1]!.t;
  const plot: Plot = {
    left: pad,
    top: pad,
    width: dims.w - pad * 2,
    height: dims.h - pad * 2,
  };
  const domain: YDomain = { min: lo, max: hi, ticks: [] };
  const pts = points.map<[number, number]>((p) => [
    scaleX(p.t, t0, t1, plot),
    hi === lo ? dims.h / 2 : scaleY(p.value, domain, plot),
  ]);
  return {
    line: smoothPath(pts),
    area: areaPath(pts, dims.h),
    last: pts[pts.length - 1]!,
  };
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

/** One calendar day; `steps` is null when Health has no reading for it. */
export type StepsDay = { day: string; steps: number | null };
type Day = StepsDay;

/**
 * The daily average over days with steps, rounded; null with none. Days
 * with no reading (or zero) are left out, as on the You tile, so a phone
 * left in a drawer doesn't drag the average down.
 */
export function averageSteps(days: readonly Day[]): number | null {
  const known = days.flatMap((d) =>
    d.steps != null && d.steps > 0 ? [d.steps] : [],
  );
  if (!known.length) return null;
  return Math.round(known.reduce((a, b) => a + b, 0) / known.length);
}

export type StepsBucket = {
  /** First and last calendar day in the bucket. */
  from: string;
  to: string;
  /** Daily average over days with steps; null with none. */
  average: number | null;
};

/**
 * Seven-day buckets ending today, oldest first, each the average of its
 * days with steps. The first bucket may be short.
 */
export function weeklyBuckets(days: readonly Day[]): StepsBucket[] {
  const buckets: StepsBucket[] = [];
  for (let end = days.length; end > 0; end -= 7) {
    const chunk = days.slice(Math.max(0, end - 7), end);
    buckets.unshift({
      from: chunk[0]!.day,
      to: chunk[chunk.length - 1]!.day,
      average: averageSteps(chunk),
    });
  }
  return buckets;
}

export type StepsSummary = {
  average: number | null;
  /** "up 12 % on the previous 3 months"; null without a full previous period. */
  comparison: ChangeView | null;
  best: { day: string; steps: number } | null;
  low: { day: string; steps: number } | null;
};

/**
 * Steps over the selected range from `all` (oldest first, ending today):
 * the daily average, the comparison with the same length of time before it
 * (when `all` covers it), and the best and lowest days.
 */
export function stepsRangeSummary(
  all: readonly Day[],
  range: HistoryRange,
): StepsSummary {
  const days = HISTORY_RANGE_DAYS[range];
  const current = all.slice(-days);
  const average = averageSteps(current);
  const previous = all.length >= days * 2 ? all.slice(-days * 2, -days) : [];
  const prevAverage = averageSteps(previous);
  let comparison: ChangeView | null = null;
  if (average != null && prevAverage != null) {
    const pct = Math.round(((average - prevAverage) / prevAverage) * 100);
    const direction = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
    const previousSpan = translate(`train:history.previous.${range}`);
    comparison = {
      text:
        direction === "flat"
          ? translate("train:history.steps.level", { previous: previousSpan })
          : translate(`train:history.steps.${direction}`, {
              percent: Math.abs(pct),
              previous: previousSpan,
            }),
      direction,
      tone: toneOf(direction, false),
    };
  }
  const known = current.flatMap((d) =>
    d.steps != null && d.steps > 0 ? [{ day: d.day, steps: d.steps }] : [],
  );
  const best = known.reduce<StepsSummary["best"]>(
    (a, d) => (a == null || d.steps > a.steps ? d : a),
    null,
  );
  const low = known.reduce<StepsSummary["low"]>(
    (a, d) => (a == null || d.steps < a.steps ? d : a),
    null,
  );
  return { average, comparison, best, low };
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/** "Mon 14 Dec", or "Today". */
export function rowDate(t: number, now: Date): string {
  const d = new Date(t);
  if (startOfDay(d).getTime() === startOfDay(now).getTime())
    return translate("train:history.today");
  if (currentLanguage() !== "en")
    return d.toLocaleDateString(displayLocale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
  return `${weekday} ${d.getDate()} ${monthShort(d)}`;
}

export type MonthGroup<T> = { key: string; title: string | null; items: T[] };

/**
 * Rows (newest first) in one untitled group, or one group per calendar
 * month ("December 2026") when `byMonth`.
 */
export function groupByMonth<T extends { t: number }>(
  items: readonly T[],
  byMonth: boolean,
): MonthGroup<T>[] {
  if (!byMonth)
    return items.length ? [{ key: "all", title: null, items: [...items] }] : [];
  const groups: MonthGroup<T>[] = [];
  for (const item of items) {
    const d = new Date(item.t);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const group = groups.at(-1);
    if (group?.key === key) group.items.push(item);
    else groups.push({ key, title: monthTitle(item.t), items: [item] });
  }
  return groups;
}

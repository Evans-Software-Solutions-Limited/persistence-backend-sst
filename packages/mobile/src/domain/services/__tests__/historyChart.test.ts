import {
  areaPath,
  averageSteps,
  axisLabel,
  bodyRangeSummary,
  chartTargets,
  chartTooltip,
  DAY_MS,
  dayNoon,
  dayStart,
  directionOf,
  fullDate,
  groupByMonth,
  miniChart,
  nearestIndex,
  monthTitle,
  niceDomain,
  niceStep,
  rangeWindow,
  rowDate,
  scaleX,
  scaleY,
  shortDate,
  signedValue,
  smoothPath,
  splitAtGaps,
  stepIndex,
  stepsRangeSummary,
  tileChange,
  toneOf,
  tooltipLeft,
  weeklyBuckets,
  withUnit,
  xTicks,
  type StepsDay,
  type TimedValue,
} from "../historyChart";

const NOW = new Date(2026, 11, 15, 10, 0); // Tue 15 Dec 2026, local
const at = (y: number, m: number, d: number) =>
  new Date(y, m - 1, d, 12).getTime();
const tv = (y: number, m: number, d: number, value: number): TimedValue => ({
  t: at(y, m, d),
  value,
});

/** `n` days ending today, oldest first, with `steps(i)` (i = 0 oldest). */
function stepDays(n: number, steps: (i: number) => number | null): StepsDay[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(2026, 11, 15 - (n - 1 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { day: key, steps: steps(i) };
  });
}

describe("rangeWindow", () => {
  it("covers the range's calendar days ending at the end of today", () => {
    const w = rangeWindow("1m", NOW);
    expect(w.start).toBe(new Date(2026, 10, 16).getTime());
    expect(w.end).toBe(new Date(2026, 11, 16).getTime());
    expect(Math.round((w.end - w.start) / DAY_MS)).toBe(30);
    expect(
      Math.round(
        (rangeWindow("12m", NOW).end - rangeWindow("12m", NOW).start) / DAY_MS,
      ),
    ).toBe(365);
  });
});

describe("dates", () => {
  it("reads days as local noon and midnight", () => {
    expect(dayNoon("2026-12-15")).toBe(new Date(2026, 11, 15, 12).getTime());
    expect(dayStart("2026-12-15")).toBe(new Date(2026, 11, 15).getTime());
  });

  it("words dates for rows, ticks and sections", () => {
    expect(shortDate(at(2026, 10, 12))).toBe("12 Oct");
    expect(rowDate(at(2026, 12, 15), NOW)).toBe("Today");
    expect(rowDate(at(2026, 12, 14), NOW)).toBe("Mon 14 Dec");
    expect(monthTitle(at(2026, 12, 3))).toBe("December 2026");
  });
});

describe("xTicks", () => {
  it("ticks weekly back from today on 1M", () => {
    expect(xTicks("1m", NOW).map((t) => t.label)).toEqual([
      "17 Nov",
      "24 Nov",
      "1 Dec",
      "8 Dec",
      "15 Dec",
    ]);
  });

  it("ticks each month start on 3M", () => {
    expect(xTicks("3m", NOW).map((t) => t.label)).toEqual([
      "Oct",
      "Nov",
      "Dec",
    ]);
    expect(xTicks("3m", NOW)[0]!.t).toBe(new Date(2026, 9, 1).getTime());
  });

  it("ticks every third month start on 12M, with the year", () => {
    expect(xTicks("12m", NOW).map((t) => t.label)).toEqual([
      "Jan '26",
      "Apr '26",
      "Jul '26",
      "Oct '26",
    ]);
  });
});

describe("niceStep / niceDomain", () => {
  it("rounds steps to 1, 2, 2.5 or 5 × a power of ten", () => {
    expect(niceStep(0.7)).toBe(1);
    expect(niceStep(1.6)).toBe(2);
    expect(niceStep(2.2)).toBe(2.5);
    expect(niceStep(3.1)).toBe(5);
    expect(niceStep(7)).toBe(10);
    expect(niceStep(2600)).toBe(5000);
    expect(niceStep(0)).toBe(1);
  });

  it("pads a weight history out to round ticks", () => {
    const d = niceDomain([76.2, 79.8, 78.1], { minSpan: 2 })!;
    expect(d).toEqual({ min: 74, max: 82, ticks: [74, 76, 78, 80, 82] });
    expect(d.min).toBeLessThan(76.2);
    expect(d.max).toBeGreaterThan(79.8);
  });

  it("keeps a flat history to a minimum span rather than a cliff", () => {
    const d = niceDomain([80, 80.1], { minSpan: 2 })!;
    expect(d.max - d.min).toBeGreaterThanOrEqual(2);
    expect(d.min).toBeLessThanOrEqual(80);
    expect(d.max).toBeGreaterThanOrEqual(80.1);
  });

  it("starts bars at zero and covers the goal", () => {
    expect(
      niceDomain([4000, 9000, 10000], { minSpan: 2000, includeZero: true }),
    ).toEqual({ min: 0, max: 15000, ticks: [0, 5000, 10000, 15000] });
    expect(niceDomain([0, 0], { minSpan: 2000, includeZero: true })!.max).toBe(
      2000,
    );
  });

  it("never goes below zero for readings that can't", () => {
    expect(niceDomain([0.5, 1], { minSpan: 2 })!.min).toBe(0);
  });

  it("is null with no values", () => {
    expect(niceDomain([], { minSpan: 2 })).toBeNull();
    expect(niceDomain([Number.NaN], { minSpan: 2 })).toBeNull();
  });
});

describe("axisLabel", () => {
  it("labels values with their unit", () => {
    expect(axisLabel(76, "kg")).toBe("76 kg");
    expect(axisLabel(18.5, "%")).toBe("18.5 %");
    expect(axisLabel(170, "lb")).toBe("170 lb");
    expect(axisLabel(0, "steps")).toBe("0");
    expect(axisLabel(5000, "steps")).toBe("5k");
    expect(axisLabel(12500, "steps")).toBe("12.5k");
    expect(axisLabel(500, "steps")).toBe("500");
  });
});

describe("geometry", () => {
  const plot = { left: 40, top: 10, width: 200, height: 100 };
  it("places x by date and y by value", () => {
    expect(scaleX(5, 0, 10, plot)).toBe(140);
    expect(scaleX(5, 5, 5, plot)).toBe(40);
    expect(scaleY(80, { min: 70, max: 90, ticks: [] }, plot)).toBe(60);
    expect(scaleY(1, { min: 1, max: 1, ticks: [] }, plot)).toBe(10);
  });

  it("splits a line at long gaps", () => {
    const runs = splitAtGaps(
      [tv(2026, 1, 1, 1), tv(2026, 1, 8, 2), tv(2026, 6, 1, 3)],
      45 * DAY_MS,
    );
    expect(runs.map((r) => r.length)).toEqual([2, 1]);
    expect(splitAtGaps([], DAY_MS)).toEqual([]);
  });

  it("draws a smooth path that doesn't overshoot", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([[1, 2]])).toBe("M 1 2");
    const d = smoothPath([
      [0, 10],
      [30, 0],
      [60, 10],
    ]);
    expect(d.startsWith("M 0 10 C")).toBe(true);
    // The peak's tangent is flat: no control point rises above y = 0.
    const ys = d
      .replace(/[MC]/g, "")
      .trim()
      .split(/\s+/)
      .map(Number)
      .filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBe(0);
    expect(
      smoothPath([
        [0, 0],
        [0, 5],
      ]),
    ).toContain("C");
  });

  it("closes the area down to the baseline", () => {
    expect(areaPath([[0, 1]], 50)).toBe("");
    expect(
      areaPath(
        [
          [0, 10],
          [20, 0],
        ],
        50,
      ),
    ).toMatch(/L 20 50 L 0 50 Z$/);
  });

  it("scales a mini chart to its own low–high and marks the latest", () => {
    expect(miniChart([tv(2026, 12, 1, 80)], { w: 150, h: 34 })).toBeNull();
    const c = miniChart([tv(2026, 12, 1, 80), tv(2026, 12, 10, 79)], {
      w: 150,
      h: 34,
    })!;
    // 80 at the top, 79 at the bottom: a kilo fills the tile.
    expect(c.line).toBe("M 4 4 C 51.3 12.7 98.7 21.3 146 30");
    expect(c.last).toEqual([146, 30]);
    const flat = miniChart([tv(2026, 12, 1, 80), tv(2026, 12, 2, 80)], {
      w: 150,
      h: 34,
    })!;
    expect(flat.last[1]).toBe(17);
  });
});

describe("change wording", () => {
  it("signs values with a true minus", () => {
    expect(signedValue(-2.44, "kg")).toBe("−2.4 kg");
    expect(signedValue(1.1, "%")).toBe("+1.1 %");
    expect(signedValue(0.01, "kg")).toBe("±0.0 kg");
    expect(withUnit(8240, "steps")).toBe("8,240 steps");
  });

  it("reads direction after rounding, and tone by what's better", () => {
    expect(directionOf(0.04)).toBe("flat");
    expect(directionOf(-0.2)).toBe("down");
    expect(toneOf("down", true)).toBe("good");
    expect(toneOf("up", true)).toBe("bad");
    expect(toneOf("up", false)).toBe("good");
    expect(toneOf("down", null)).toBe("neutral");
    expect(toneOf("flat", true)).toBe("neutral");
  });
});

describe("bodyRangeSummary", () => {
  const series = [
    tv(2026, 8, 1, 82),
    tv(2026, 9, 10, 81.2),
    tv(2026, 10, 30, 80),
    tv(2026, 12, 14, 78.8),
  ];

  it("measures the range from the last reading before it", () => {
    const s = bodyRangeSummary(series, "3m", NOW, {
      unit: "kg",
      lowerIsBetter: null,
    });
    expect(s.latest).toBe(78.8);
    expect(s.change).toEqual({
      text: "−2.4 kg in 3 months",
      direction: "down",
      tone: "neutral",
    });
    expect(s.low).toBe(78.8);
    expect(s.high).toBe(80);
    expect(s.count).toBe(2);
  });

  it("says since when when nothing comes before the range", () => {
    const s = bodyRangeSummary(series.slice(1), "12m", NOW, {
      unit: "%",
      lowerIsBetter: true,
    });
    expect(s.change).toEqual({
      text: "−2.4 % since 10 Sep",
      direction: "down",
      tone: "good",
    });
  });

  it("says no change, and nothing without a baseline", () => {
    expect(
      bodyRangeSummary([tv(2026, 12, 1, 80), tv(2026, 12, 10, 80)], "1m", NOW, {
        unit: "kg",
        lowerIsBetter: null,
      }).change?.text,
    ).toBe("No change since 1 Dec");
    const one = bodyRangeSummary([tv(2026, 12, 10, 80)], "1m", NOW, {
      unit: "kg",
      lowerIsBetter: null,
    });
    expect(one.change).toBeNull();
    expect(one.latest).toBe(80);
    const none = bodyRangeSummary([tv(2026, 1, 10, 80)], "1m", NOW, {
      unit: "kg",
      lowerIsBetter: null,
    });
    expect(none).toEqual({
      latest: null,
      change: null,
      low: null,
      high: null,
      count: 0,
    });
  });
});

describe("tileChange", () => {
  it("words the 30-day change with an arrow", () => {
    expect(
      tileChange([tv(2026, 11, 1, 80), tv(2026, 12, 14, 78.8)], NOW, {
        unit: "kg",
        lowerIsBetter: null,
      }),
    ).toEqual({
      text: "▼ 1.2 kg · 30 days",
      direction: "down",
      tone: "neutral",
    });
    expect(
      tileChange([tv(2026, 12, 1, 15), tv(2026, 12, 14, 15.6)], NOW, {
        unit: "%",
        lowerIsBetter: true,
      }),
    ).toEqual({ text: "▲ 0.6 % · 30 days", direction: "up", tone: "bad" });
    expect(
      tileChange([tv(2026, 12, 1, 15), tv(2026, 12, 14, 15)], NOW, {
        unit: "%",
        lowerIsBetter: true,
      })?.text,
    ).toBe("No change · 30 days");
  });

  it("is null without a recent reading or anything to compare", () => {
    const opts = { unit: "kg", lowerIsBetter: null };
    expect(tileChange([], NOW, opts)).toBeNull();
    expect(tileChange([tv(2026, 12, 14, 80)], NOW, opts)).toBeNull();
    expect(
      tileChange([tv(2026, 6, 1, 80), tv(2026, 7, 1, 79)], NOW, opts),
    ).toBeNull();
  });
});

describe("steps", () => {
  it("averages days with steps only", () => {
    expect(
      averageSteps([
        { day: "a", steps: 1000 },
        { day: "b", steps: 0 },
        { day: "c", steps: null },
        { day: "d", steps: 2001 },
      ]),
    ).toBe(1501);
    expect(averageSteps([])).toBeNull();
  });

  it("buckets weeks ending today, the oldest possibly short", () => {
    const b = weeklyBuckets(stepDays(10, (i) => (i < 3 ? 1000 : 2000)));
    expect(b).toEqual([
      { from: "2026-12-06", to: "2026-12-08", average: 1000 },
      { from: "2026-12-09", to: "2026-12-15", average: 2000 },
    ]);
    expect(weeklyBuckets(stepDays(7, () => null))[0]!.average).toBeNull();
  });

  it("summarises a range against the one before it", () => {
    const all = stepDays(365, (i) => (i < 275 ? 8000 : 9000));
    const s = stepsRangeSummary(all, "3m");
    expect(s.average).toBe(9000);
    expect(s.comparison).toEqual({
      text: "up 13 % on the previous 3 months",
      direction: "up",
      tone: "good",
    });
    expect(
      stepsRangeSummary(
        stepDays(60, (i) => (i < 30 ? 10000 : 9000)),
        "1m",
      ).comparison,
    ).toEqual({
      text: "down 10 % on the previous month",
      direction: "down",
      tone: "bad",
    });
    expect(
      stepsRangeSummary(
        stepDays(60, () => 5000),
        "1m",
      ).comparison?.text,
    ).toBe("level with the previous month");
  });

  it("has no comparison without the previous period, and finds best and low", () => {
    const all = stepDays(365, (i) =>
      i === 364 ? 15000 : i === 363 ? 100 : 6000,
    );
    const s = stepsRangeSummary(all, "12m");
    expect(s.comparison).toBeNull();
    expect(s.best).toEqual({ day: "2026-12-15", steps: 15000 });
    expect(s.low).toEqual({ day: "2026-12-14", steps: 100 });
    expect(
      stepsRangeSummary(
        stepDays(30, () => null),
        "1m",
      ),
    ).toEqual({
      average: null,
      comparison: null,
      best: null,
      low: null,
    });
  });
});

describe("groupByMonth", () => {
  const rows = [
    { t: at(2026, 12, 3) },
    { t: at(2026, 12, 1) },
    { t: at(2026, 11, 20) },
  ];
  it("groups newest-first rows by month", () => {
    expect(
      groupByMonth(rows, true).map((g) => [g.title, g.items.length]),
    ).toEqual([
      ["December 2026", 2],
      ["November 2026", 1],
    ]);
  });
  it("keeps one untitled group otherwise, and none when empty", () => {
    expect(groupByMonth(rows, false)).toEqual([
      { key: "all", title: null, items: rows },
    ]);
    expect(groupByMonth([], false)).toEqual([]);
  });
});

describe("chart scrubbing", () => {
  const window = { start: 0, end: 30 * DAY_MS };

  describe("chartTargets", () => {
    it("selects the readings inside the window, oldest first", () => {
      const points = [
        { t: -DAY_MS, value: 81 },
        { t: 2 * DAY_MS, value: 80 },
        { t: 20 * DAY_MS, value: 78 },
        { t: 31 * DAY_MS, value: 77 },
      ];
      expect(chartTargets(points, undefined, window)).toEqual([
        { t: 2 * DAY_MS, value: 80 },
        { t: 20 * DAY_MS, value: 78 },
      ]);
    });

    it("selects bars with steps at their middle and skips empty days", () => {
      const bars = [
        { from: 0, to: DAY_MS, value: 8000 },
        { from: DAY_MS, to: 2 * DAY_MS, value: null },
        { from: 2 * DAY_MS, to: 3 * DAY_MS, value: 0 },
        { from: 3 * DAY_MS, to: 4 * DAY_MS, value: 5000 },
      ];
      expect(chartTargets(undefined, bars, window)).toEqual([
        { t: DAY_MS / 2, value: 8000, from: 0, to: DAY_MS },
        {
          t: 3.5 * DAY_MS,
          value: 5000,
          from: 3 * DAY_MS,
          to: 4 * DAY_MS,
        },
      ]);
    });

    it("is empty with nothing to draw", () => {
      expect(chartTargets(undefined, undefined, window)).toEqual([]);
      expect(chartTargets([], [], window)).toEqual([]);
    });
  });

  describe("nearestIndex", () => {
    const xs = [40, 100, 220];

    it("picks the point nearest the finger", () => {
      expect(nearestIndex(xs, 95)).toBe(1);
      expect(nearestIndex(xs, 170)).toBe(2);
      expect(nearestIndex(xs, 69)).toBe(0);
    });

    it("clamps to the first and last point past the edges", () => {
      expect(nearestIndex(xs, -50)).toBe(0);
      expect(nearestIndex(xs, 999)).toBe(2);
    });

    it("keeps the earlier point on a tie", () => {
      expect(nearestIndex(xs, 70)).toBe(0);
    });

    it("is null with no points", () => {
      expect(nearestIndex([], 50)).toBeNull();
    });
  });

  describe("stepIndex", () => {
    it("starts at the oldest going forward and the latest going back", () => {
      expect(stepIndex(null, 1, 3)).toBe(0);
      expect(stepIndex(null, -1, 3)).toBe(2);
    });

    it("moves one point and stops at either end", () => {
      expect(stepIndex(1, 1, 3)).toBe(2);
      expect(stepIndex(2, 1, 3)).toBe(2);
      expect(stepIndex(0, -1, 3)).toBe(0);
    });

    it("is null with nothing to select", () => {
      expect(stepIndex(null, 1, 0)).toBeNull();
    });
  });

  describe("chartTooltip", () => {
    it("words a weight with its unit and full date", () => {
      const t = new Date(2026, 9, 25, 12).getTime();
      expect(chartTooltip({ t, value: 82.44 }, "kg")).toEqual({
        value: "82.4 kg",
        date: "25 Oct 2026",
        note: null,
      });
      expect(chartTooltip({ t, value: 18.2 }, "%").value).toBe("18.2 %");
    });

    it("words a daily steps bar with whole steps and its day", () => {
      const from = new Date(2026, 11, 14).getTime();
      expect(
        chartTooltip(
          { t: from + DAY_MS / 2, value: 8412, from, to: from + DAY_MS },
          "steps",
        ),
      ).toEqual({ value: "8,412 steps", date: "14 Dec 2026", note: null });
    });

    it("words a weekly bar as the week's daily average", () => {
      const from = new Date(2026, 9, 20).getTime();
      expect(
        chartTooltip(
          {
            t: from + 3.5 * DAY_MS,
            value: 8411.6,
            from,
            to: from + 7 * DAY_MS,
          },
          "steps",
        ),
      ).toEqual({
        value: "8,412 steps",
        date: "w/c 20 Oct",
        note: "Daily avg",
      });
    });
  });

  describe("tooltipLeft", () => {
    const bounds = { min: 0, max: 320 };

    it("sits to the right of the guide line when it fits", () => {
      expect(tooltipLeft(100, 140, bounds)).toBe(108);
    });

    it("flips to the left near the right edge", () => {
      expect(tooltipLeft(300, 140, bounds)).toBe(152);
    });

    it("stays inside the chart when neither side fits", () => {
      expect(tooltipLeft(60, 140, { min: 0, max: 150 })).toBe(0);
      expect(tooltipLeft(140, 140, { min: 0, max: 200, gap: 4 })).toBe(0);
    });
  });

  it("fullDate adds the year", () => {
    expect(fullDate(new Date(2027, 0, 3, 12).getTime())).toBe("3 Jan 2027");
  });
});

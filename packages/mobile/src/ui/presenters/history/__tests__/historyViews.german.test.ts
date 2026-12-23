import { setCurrentLanguage } from "@persistence/i18n";

import {
  axisLabel,
  chartTooltip,
  DAY_MS,
  fullDate,
  monthTitle,
  rowDate,
  shortDate,
  tileChange,
  xTicks,
} from "@/domain/services/historyChart";
import { bodyHistoryView, stepsHistoryView } from "../historyViews";

const NOW = new Date(2026, 11, 20, 12);
const DEC = new Date(2026, 11, 16, 12).getTime();
const SEP = new Date(2026, 8, 7, 12).getTime();

const points = [
  { date: "2026-11-01", weightKg: 74.8, bodyFat: null },
  { date: "2026-12-16", weightKg: 72.4, bodyFat: null },
];
const bodyView = () =>
  bodyHistoryView(points, {
    metric: "weight",
    weightUnit: "kg",
    range: "3m",
    now: NOW,
  });

afterEach(() => setCurrentLanguage("en"));

describe("history charts in English are as before", () => {
  it("writes dates", () => {
    expect(shortDate(SEP)).toBe("7 Sep");
    expect(fullDate(SEP)).toBe("7 Sep 2026");
    expect(rowDate(DEC, NOW)).toBe("Wed 16 Dec");
    expect(rowDate(NOW.getTime(), NOW)).toBe("Today");
    expect(monthTitle(DEC)).toBe("December 2026");
    expect(xTicks("3m", NOW).map((t) => t.label)).toEqual([
      "Oct",
      "Nov",
      "Dec",
    ]);
    expect(xTicks("12m", NOW).map((t) => t.label)).toContain("Apr '26");
    expect(xTicks("1m", NOW).at(-1)?.label).toBe("20 Dec");
  });

  it("writes numbers, units and summaries", () => {
    expect(axisLabel(18.5, "%")).toBe("18.5 %");
    expect(axisLabel(12500, "steps")).toBe("12.5k");
    const view = bodyView();
    expect(view.summary.value).toBe("72.4");
    expect(view.summary.change?.text).toBe("−2.4 kg since 1 Nov");
    expect(view.chart?.accessibilityLabel).toBe(
      "Weight, last 3 months, −2.4 kg since 1 Nov, latest 72.4 kg",
    );
    expect(
      chartTooltip(
        { t: DEC, value: 8412, from: SEP, to: SEP + 7 * DAY_MS },
        "steps",
      ),
    ).toEqual({
      value: "8,412 steps",
      date: "w/c 7 Sep",
      note: "Daily avg",
    });
  });
});

describe("history charts in German", () => {
  beforeEach(() => setCurrentLanguage("de"));

  it("writes dates the German way", () => {
    expect(shortDate(DEC)).toBe("16. Dez.");
    expect(fullDate(DEC)).toBe("16. Dez. 2026");
    expect(rowDate(DEC, NOW)).toBe("Mi., 16. Dez.");
    expect(rowDate(NOW.getTime(), NOW)).toBe("Heute");
    expect(monthTitle(DEC)).toBe("Dezember 2026");
    expect(xTicks("3m", NOW).map((t) => t.label)).toEqual([
      "Okt",
      "Nov",
      "Dez",
    ]);
  });

  it("uses a decimal comma and German sentences", () => {
    expect(axisLabel(18.5, "%")).toBe("18,5 %");
    expect(axisLabel(12500, "steps")).toBe("12,5k");
    const view = bodyView();
    expect(view.summary.value).toBe("72,4");
    expect(view.summary.change?.text).toBe("−2,4 kg seit 1. Nov.");
    expect(view.chart?.accessibilityLabel).toBe(
      "Gewicht in den letzten 3 Monaten, −2,4 kg seit 1. Nov., zuletzt 72,4 kg",
    );
    expect(
      tileChange(
        [
          { t: DEC - 40 * DAY_MS, value: 73.6 },
          { t: DEC, value: 72.4 },
        ],
        NOW,
        { unit: "kg", lowerIsBetter: null },
      )?.text,
    ).toBe("▼ 1,2 kg · 30 Tage");
  });

  it("counts steps in German, one and many", () => {
    const view = stepsHistoryView(
      [
        { day: "2026-12-18", steps: 1 },
        { day: "2026-12-19", steps: 8240 },
      ],
      { range: "1m", goal: null, now: NOW },
    );
    expect(view.summary.unit).toBe("Schritte");
    expect(view.sections[0]?.rows.map((r) => r.value)).toEqual([
      "8.240 Schritte",
      "1 Schritt",
    ]);
  });
});

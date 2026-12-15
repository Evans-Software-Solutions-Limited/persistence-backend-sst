import { fireEvent, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import type { BodyTrendPoint } from "@/domain/models/progress";
import type { HistoryRange } from "@/domain/services/historyChart";
import type { WeightUnit } from "@/shared/utils";
import { bodyHistoryView } from "../history/historyViews";
import {
  BodyHistoryPresenter,
  prepareMetricHistory,
  type BodyHistoryPresenterProps,
} from "../BodyHistoryPresenter";

const NOW = new Date(2026, 11, 15, 10); // Tue 15 Dec 2026

const POINTS: BodyTrendPoint[] = [
  { id: "m0", date: "2026-03-02", weightKg: 84, bodyFat: 21 },
  { id: "m1", date: "2026-09-01", weightKg: 81.2, bodyFat: 19 },
  { id: "m2", date: "2026-11-20", weightKg: 80, bodyFat: 18 },
  { id: "m3", date: "2026-12-08", weightKg: 79.5, bodyFat: 17.5 },
  { id: "m4", date: "2026-12-14", weightKg: 78.8, bodyFat: 17.8 },
];

type Over = Partial<BodyHistoryPresenterProps> & {
  points?: BodyTrendPoint[];
  weightUnit?: WeightUnit;
};

function render(over: Over = {}) {
  const {
    points = POINTS,
    weightUnit = "kg",
    metric = "weight",
    range = "3m" as HistoryRange,
    ...rest
  } = over;
  const props: BodyHistoryPresenterProps = {
    metric,
    range,
    view: bodyHistoryView(points, { metric, weightUnit, range, now: NOW }),
    hasEntries: points.some((p) =>
      metric === "weight" ? p.weightKg != null : p.bodyFat != null,
    ),
    isLoading: false,
    isRefreshing: false,
    error: null,
    onRangeChange: jest.fn(),
    onBack: jest.fn(),
    onRefresh: jest.fn(),
    ...rest,
  };
  return { ...renderWithTheme(<BodyHistoryPresenter {...props} />), props };
}

const texts = (s: ReturnType<typeof render>, id: string) =>
  s
    .getAllByTestId(id, { includeHiddenElements: true })
    .map((n) => n.props.children);

describe("BodyHistoryPresenter", () => {
  it("summarises the range: latest, change, low and high", () => {
    const s = render();
    const summary = s.getByTestId("body-history-summary");
    expect(within(summary).getByText("78.8")).toBeTruthy();
    expect(within(summary).getByText("kg")).toBeTruthy();
    expect(within(summary).getByText("−2.4 kg in 3 months")).toBeTruthy();
    expect(within(summary).getByText("78.8 kg")).toBeTruthy();
    expect(within(summary).getByText("80.0 kg")).toBeTruthy();
  });

  it("labels the y axis with units and keeps it across ranges", () => {
    const three = render({ range: "3m" });
    const axis = texts(three, "history-chart-y-label");
    expect(axis.every((l: string) => / kg$/.test(l))).toBe(true);
    // Worked out from the whole year (84 kg in March), not just 3M.
    expect(axis[0]).toBe("78 kg");
    expect(axis.at(-1)).toBe("86 kg");
    expect(texts(render({ range: "1m" }), "history-chart-y-label")).toEqual(
      axis,
    );
    expect(texts(render({ range: "12m" }), "history-chart-y-label")).toEqual(
      axis,
    );
  });

  it("ticks dates for the range and dots each reading on 1M", () => {
    const one = render({ range: "1m" });
    expect(texts(one, "history-chart-x-label")).toEqual([
      "17 Nov",
      "24 Nov",
      "1 Dec",
      "8 Dec",
      "15 Dec",
    ]);
    expect(
      one.getAllByTestId("history-chart-dot", { includeHiddenElements: true }),
    ).toHaveLength(3);
    const twelve = render({ range: "12m" });
    expect(texts(twelve, "history-chart-x-label")).toEqual([
      "Jan '26",
      "Apr '26",
      "Jul '26",
      "Oct '26",
    ]);
    expect(
      twelve.queryAllByTestId("history-chart-dot", {
        includeHiddenElements: true,
      }),
    ).toHaveLength(0);
    // Gaps over 45 days (Mar → Sep → Nov) break the line: only the
    // Nov–Dec run draws one.
    expect(
      twelve.getAllByTestId("history-chart-line", {
        includeHiddenElements: true,
      }),
    ).toHaveLength(1);
  });

  it("names the chart for screen readers", () => {
    const s = render();
    expect(
      s.getByLabelText(
        "Weight, last 3 months, −2.4 kg in 3 months, latest 78.8 kg",
      ),
    ).toBeTruthy();
  });

  it("switches range through the control", () => {
    const s = render();
    fireEvent.press(s.getByText("1M"));
    expect(s.props.onRangeChange).toHaveBeenCalledWith("1m");
  });

  it("lists the range's entries as hairline rows grouped by month, newest first", () => {
    const s = render();
    const list = s.getByTestId("body-history-list");
    expect(within(list).getByText("December 2026")).toBeTruthy();
    expect(within(list).getByText("November 2026")).toBeTruthy();
    const rows = within(list).getAllByTestId(/body-history-row-/);
    expect(rows.map((r) => r.props.testID)).toEqual([
      "body-history-row-m4",
      "body-history-row-m3",
      "body-history-row-m2",
    ]);
    expect(within(rows[0]!).getByText("Mon 14 Dec")).toBeTruthy();
    expect(within(rows[0]!).getByText("78.8 kg")).toBeTruthy();
    expect(within(rows[0]!).getByText("−0.7 kg")).toBeTruthy();
    // The oldest row in range compares with the entry before the range.
    expect(within(rows[2]!).getByText("−1.2 kg")).toBeTruthy();
    expect(rows[0]!.props.style).toEqual(
      expect.objectContaining({ borderBottomWidth: 1 }),
    );
    expect(rows[0]!.props.style.borderRadius).toBeUndefined();
  });

  it("keeps 1M as one untitled run", () => {
    const s = render({ range: "1m" });
    expect(s.queryByText("December 2026")).toBeNull();
    expect(
      within(s.getByTestId("body-history-list")).getAllByTestId(
        /body-history-row-/,
      ),
    ).toHaveLength(3);
  });

  it("converts weights into the selected display unit", () => {
    const s = render({ weightUnit: "lb" });
    expect(s.getAllByText("173.7 lb").length).toBeGreaterThan(0);
    expect(texts(s, "history-chart-y-label")[0]).toMatch(/ lb$/);
  });

  it("says when nothing was logged in the range", () => {
    const s = render({
      range: "1m",
      points: [{ id: "old", date: "2026-06-01", weightKg: 80, bodyFat: null }],
    });
    expect(s.getByText("Nothing logged in the last month")).toBeTruthy();
    expect(s.queryByTestId("body-history-list")).toBeNull();
  });

  it("shows an empty state with no measurements", () => {
    const s = render({ points: [] });
    expect(s.getByTestId("body-history-empty")).toBeTruthy();
    expect(s.queryByTestId("body-history-chart")).toBeNull();
  });

  it("shows the branded blocking loader while the first read is pending", () => {
    const { getByTestId } = render({ points: [], isLoading: true });
    expect(getByTestId("body-history-loader")).toBeTruthy();
  });

  it("supports retry and back without hiding an existing history", () => {
    const onBack = jest.fn();
    const onRefresh = jest.fn();
    const failed = render({
      points: [],
      error: { kind: "api", code: "server", message: "boom" },
      onBack,
      onRefresh,
    });
    fireEvent.press(failed.getByText("Retry"));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    fireEvent.press(failed.getByLabelText("Back"));
    expect(onBack).toHaveBeenCalledTimes(1);

    const populated = render({ onBack });
    fireEvent.press(populated.getByLabelText("Back"));
    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it("keeps same-day measurements as distinct rows", () => {
    const { getByTestId } = render({
      points: [
        { id: "morning", date: "2026-12-08", weightKg: 80, bodyFat: 18 },
        { id: "evening", date: "2026-12-08", weightKg: 79.8, bodyFat: 17.8 },
      ],
    });
    expect(getByTestId("body-history-row-morning")).toBeTruthy();
    expect(getByTestId("body-history-row-evening")).toBeTruthy();
  });

  it("sorts entries by measured timestamp and charts only the latest same-day point", () => {
    const { entries, graphPoints } = prepareMetricHistory(
      [
        {
          id: "late",
          measuredAt: "2026-08-08T20:00:00Z",
          date: "2026-08-08",
          weightKg: 79,
          bodyFat: 17,
        },
        {
          id: "next",
          measuredAt: "2026-08-09T08:00:00Z",
          date: "2026-08-09",
          weightKg: 78.5,
          bodyFat: 16.8,
        },
        {
          id: "early",
          measuredAt: "2026-08-08T08:00:00Z",
          date: "2026-08-08",
          weightKg: 80,
          bodyFat: 18,
        },
      ],
      "weight",
    );
    expect(entries.map((point) => point.id)).toEqual(["early", "late", "next"]);
    expect(graphPoints.map((point) => point.id)).toEqual(["late", "next"]);
  });

  it("uses separate body-fat copy, toned change, logging context and no overflow action", () => {
    const onLog = jest.fn();
    const s = render({ metric: "bodyFat", onLog });
    const summary = s.getByTestId("body-history-summary");
    expect(within(summary).getByText("17.8")).toBeTruthy();
    expect(within(summary).getByText("%")).toBeTruthy();
    expect(within(summary).getByText("−1.2 % in 3 months")).toBeTruthy();
    expect(texts(s, "history-chart-y-label")[0]).toMatch(/ %$/);
    expect(s.getByText("+0.3 %")).toBeTruthy();
    fireEvent.press(s.getByTestId("log-bodyFat-button"));
    expect(onLog).toHaveBeenCalledTimes(1);
    expect(s.queryByLabelText(/more|overflow/i)).toBeNull();
  });
});

describe("BodyHistoryPresenter safe area (Brad, 15 Dec)", () => {
  it("keeps the Log button clear of the home indicator", () => {
    const { getByTestId } = render();
    // renderWithTheme's device has a 34pt home indicator: 34 + 8.
    expect(
      StyleSheet.flatten(getByTestId("weight-history-footer").props.style)
        .paddingBottom,
    ).toBe(42);
  });
});

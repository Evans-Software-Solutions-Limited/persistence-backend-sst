import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { HistoryChart } from "../HistoryChart";

const DAY = 86_400_000;
const props = {
  window: { start: 0, end: 30 * DAY },
  domain: { min: 74, max: 82, ticks: [74, 76, 78, 80, 82] },
  unit: "kg",
  ticks: [
    { t: 0, label: "17 Nov" },
    { t: 15 * DAY, label: "1 Dec" },
    { t: 30 * DAY, label: "15 Dec" },
  ],
  points: [
    { t: 2 * DAY, value: 80 },
    { t: 20 * DAY, value: 78 },
  ],
  accessibilityLabel: "Weight",
};

describe("HistoryChart", () => {
  it("places points by date across its measured width", () => {
    const s = renderWithTheme(<HistoryChart {...props} />);
    const latest = () =>
      s.getByTestId("history-chart-latest", { includeHiddenElements: true });
    const before = Number(latest().props.cx);
    fireEvent(s.getByTestId("history-chart"), "layout", {
      nativeEvent: { layout: { width: 640, height: 188 } },
    });
    // Twice as wide: the latest reading (day 20 of 30) moves right.
    expect(Number(latest().props.cx)).toBeGreaterThan(before * 1.5);
  });

  it("keeps edge date labels inside the chart", () => {
    const s = renderWithTheme(<HistoryChart {...props} />);
    const aligns = s
      .getAllByTestId("history-chart-x-label", { includeHiddenElements: true })
      .map((n) => n.props.style.textAlign);
    expect(aligns).toEqual(["left", "center", "right"]);
  });

  it("leaves a goal outside the axis off the chart", () => {
    const s = renderWithTheme(<HistoryChart {...props} goal={100} />);
    expect(
      s.queryByTestId("history-chart-goal", { includeHiddenElements: true }),
    ).toBeNull();
  });
});

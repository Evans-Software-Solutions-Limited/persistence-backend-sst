import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import type { HistoryRange, StepsDay } from "@/domain/services/historyChart";
import { stepsHistoryView } from "../history/historyViews";
import {
  StepsHistoryPresenter,
  type StepsHistoryPresenterProps,
} from "../StepsHistoryPresenter";

const NOW = new Date(2026, 11, 15, 18, 30); // Tue 15 Dec 2026

/** 365 days ending today, oldest first. */
function year(steps: (daysAgo: number) => number | null): StepsDay[] {
  return Array.from({ length: 365 }, (_, i) => {
    const ago = 364 - i;
    const d = new Date(2026, 11, 15 - ago);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { day, steps: steps(ago) };
  });
}

const sparse = year((ago) =>
  ago === 0 ? 9000 : ago === 2 ? 4000 : ago === 100 ? 15000 : null,
);

function props(
  over: Partial<StepsHistoryPresenterProps> & {
    days?: StepsDay[];
    goal?: number | null;
  } = {},
): StepsHistoryPresenterProps {
  const { days = sparse, goal = null, ...rest } = over;
  const range: HistoryRange = rest.range ?? "1m";
  return {
    range,
    status: "ready",
    view: stepsHistoryView(days, { range, goal, now: NOW }),
    hasAny: days.some((d) => (d.steps ?? 0) > 0),
    onRangeChange: jest.fn(),
    onBack: jest.fn(),
    onRetry: jest.fn(),
    onConnect: jest.fn(),
    ...rest,
  };
}

const render = (p: StepsHistoryPresenterProps) =>
  renderWithTheme(<StepsHistoryPresenter {...p} />);

const yLabels = (s: ReturnType<typeof render>) =>
  s
    .getAllByTestId("history-chart-y-label", { includeHiddenElements: true })
    .map((n) => n.props.children);

describe("StepsHistoryPresenter", () => {
  it("offers 1M / 3M / 12M like Weight history", () => {
    const p = props();
    const s = render(p);
    expect(s.getByText("1M")).toBeTruthy();
    expect(s.getByText("3M")).toBeTruthy();
    fireEvent.press(s.getByText("12M"));
    expect(p.onRangeChange).toHaveBeenCalledWith("12m");
    fireEvent.press(s.getByLabelText("Back"));
    expect(p.onBack).toHaveBeenCalled();
  });

  it("summarises the range: daily average, today and best day", () => {
    const s = render(props());
    const summary = s.getByTestId("steps-history-summary");
    expect(within(summary).getByText("DAILY AVERAGE · 1M")).toBeTruthy();
    expect(within(summary).getByText("6,500")).toBeTruthy();
    expect(within(summary).getByText("9,000")).toBeTruthy();
    expect(within(summary).getByText("9,000 · 15 Dec")).toBeTruthy();
  });

  it("labels the y axis in steps and keeps it on every range", () => {
    const one = render(props({ range: "1m" }));
    const labels = yLabels(one);
    expect(labels).toEqual(["0", "5k", "10k", "15k", "20k"]);
    // The 15,000-step day is 100 days back, outside 1M and 3M, but it still
    // sets the axis so a longer range doesn't rescale.
    expect(yLabels(render(props({ range: "3m" })))).toEqual(labels);
    expect(yLabels(render(props({ range: "12m" })))).toEqual(labels);
  });

  it("draws daily bars on 1M and weekly averages on 12M", () => {
    const one = render(props({ range: "1m" }));
    expect(
      one.getAllByTestId("history-chart-bar", { includeHiddenElements: true }),
    ).toHaveLength(2);
    expect(
      one
        .getAllByTestId("history-chart-x-label", {
          includeHiddenElements: true,
        })
        .map((n) => n.props.children),
    ).toEqual(["17 Nov", "24 Nov", "1 Dec", "8 Dec", "15 Dec"]);
    const twelve = render(props({ range: "12m", days: year(() => 5000) }));
    expect(
      twelve.getAllByTestId("history-chart-bar", {
        includeHiddenElements: true,
      }),
    ).toHaveLength(53);
  });

  it("lists days with steps as plain rows, newest first, not cards", () => {
    const s = render(props());
    const list = s.getByTestId("steps-history-list");
    const rows = within(list).getAllByTestId(/steps-history-row-/);
    expect(rows.map((r) => r.props.testID)).toEqual([
      "steps-history-row-2026-12-15",
      "steps-history-row-2026-12-13",
    ]);
    expect(within(rows[0]!).getByText("Today")).toBeTruthy();
    expect(within(rows[0]!).getByText("9,000 steps")).toBeTruthy();
    expect(within(rows[1]!).getByText("Sun 13 Dec")).toBeTruthy();
    // A hairline row on the screen, not a raised card.
    expect(rows[0]!.props.style).toEqual(
      expect.objectContaining({ borderBottomWidth: 1, paddingTop: 12 }),
    );
    expect(rows[0]!.props.style.borderRadius).toBeUndefined();
  });

  it("groups the list by month on 3M and 12M", () => {
    const s = render(props({ range: "12m" }));
    expect(s.getByText("December 2026")).toBeTruthy();
    expect(s.getByText("September 2026")).toBeTruthy();
    expect(s.queryByText("November 2026")).toBeNull();
  });

  it("compares with the previous period", () => {
    const s = render(
      props({
        range: "1m",
        days: year((ago) => (ago < 30 ? 9000 : 8000)),
      }),
    );
    expect(s.getByText("up 13 % on the previous month")).toBeTruthy();
  });

  it("draws the habit goal as a line and names it for screen readers", () => {
    const s = render(props({ goal: 10000 }));
    expect(
      s.getByTestId("history-chart-goal", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(s.getByText("Goal 10k")).toBeTruthy();
    expect(
      s.getByLabelText(
        "Steps, last month, daily, average 6,500 a day, today 9,000, goal 10,000",
      ),
    ).toBeTruthy();
  });

  it("says when the range has no steps but the year does", () => {
    const s = render(
      props({ days: year((ago) => (ago === 200 ? 3000 : null)) }),
    );
    expect(s.getByText("No steps in the last month")).toBeTruthy();
    expect(s.queryByTestId("steps-history-list")).toBeNull();
  });

  it("shows the loader while reading, keeping the range control", () => {
    const s = render(props({ status: "loading" }));
    expect(s.getByTestId("steps-history-loader")).toBeTruthy();
    expect(s.getByTestId("steps-history-range")).toBeTruthy();
    expect(s.queryByTestId("steps-history-list")).toBeNull();
  });

  it("asks to connect Health when steps aren't permitted", () => {
    const p = props({ status: "permission" });
    const s = render(p);
    expect(
      s.getByText("Connect Health to see your steps history."),
    ).toBeTruthy();
    expect(s.queryByTestId("steps-history-range")).toBeNull();
    fireEvent.press(s.getByTestId("steps-history-connect"));
    expect(p.onConnect).toHaveBeenCalled();
  });

  it("says when Health isn't on this device", () => {
    const s = render(props({ status: "unavailable" }));
    expect(
      s.getByText("Health data isn't available on this device."),
    ).toBeTruthy();
    expect(s.queryByTestId("steps-history-connect")).toBeNull();
  });

  it("shows an empty state with no steps in the year", () => {
    const s = render(props({ days: year(() => null) }));
    expect(s.getByTestId("steps-history-empty")).toBeTruthy();
    expect(
      s.getByText("Health has no steps for the last 12 months."),
    ).toBeTruthy();
    expect(s.queryByTestId("steps-history-chart")).toBeNull();
  });

  it("shows an error with retry", () => {
    const p = props({ status: "error" });
    const s = render(p);
    expect(s.getByText("Couldn't load your steps history.")).toBeTruthy();
    fireEvent.press(s.getByText(/try again|retry/i));
    expect(p.onRetry).toHaveBeenCalled();
  });
});

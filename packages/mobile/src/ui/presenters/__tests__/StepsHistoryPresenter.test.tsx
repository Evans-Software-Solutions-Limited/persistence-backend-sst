import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  StepsHistoryPresenter,
  type StepsHistoryPresenterProps,
} from "../StepsHistoryPresenter";

const days = [
  { day: "2026-12-13", steps: 4000 },
  { day: "2026-12-14", steps: null },
  { day: "2026-12-15", steps: 9000 },
];

function props(over: Partial<StepsHistoryPresenterProps> = {}) {
  return {
    range: "7d",
    status: "ready",
    days,
    today: 9000,
    average: 6500,
    goal: null,
    onRangeChange: jest.fn(),
    onBack: jest.fn(),
    onRetry: jest.fn(),
    onConnect: jest.fn(),
    ...over,
  } satisfies StepsHistoryPresenterProps;
}

const render = (p: StepsHistoryPresenterProps) =>
  renderWithTheme(<StepsHistoryPresenter {...p} />);

describe("StepsHistoryPresenter", () => {
  it("shows today, the period average, bars and days newest first", () => {
    const s = render(props());
    expect(s.getByText("Steps")).toBeTruthy();
    expect(
      within(s.getByTestId("steps-today")).getByText("9,000"),
    ).toBeTruthy();
    expect(
      within(s.getByTestId("steps-average")).getByText("DAILY AVG · 7 DAYS"),
    ).toBeTruthy();
    expect(
      within(s.getByTestId("steps-average")).getByText("6,500"),
    ).toBeTruthy();
    expect(
      s.getAllByTestId("steps-history-bar", { includeHiddenElements: true }),
    ).toHaveLength(3);
    const rows = within(s.getByTestId("steps-history-list")).getAllByTestId(
      /steps-history-row-/,
    );
    expect(rows.map((r) => r.props.testID)).toEqual([
      "steps-history-row-2026-12-15",
      "steps-history-row-2026-12-14",
      "steps-history-row-2026-12-13",
    ]);
    expect(within(rows[0]!).getByText("Today")).toBeTruthy();
    expect(within(rows[0]!).getByText("9,000 steps")).toBeTruthy();
    expect(within(rows[1]!).getByText("—")).toBeTruthy();
    expect(within(rows[2]!).getByText("4,000 steps")).toBeTruthy();
    expect(within(rows[2]!).getByText("Sun 13 Dec")).toBeTruthy();
    // No goal set: no goal line or caption.
    expect(s.queryByTestId("steps-history-goal")).toBeNull();
    expect(
      s.queryByTestId("steps-history-goal-line", {
        includeHiddenElements: true,
      }),
    ).toBeNull();
  });

  it.each([
    ["30d", "DAILY AVG · 30 DAYS"],
    ["90d", "DAILY AVG · 90 DAYS"],
  ] as const)("labels the %s range", (range, label) => {
    const s = render(props({ range }));
    expect(s.getByText(label)).toBeTruthy();
    expect(
      s.getByLabelText(`Daily steps, last ${range === "30d" ? 30 : 90} days`),
    ).toBeTruthy();
  });

  it("draws many bars for a long range", () => {
    const many = Array.from({ length: 90 }, (_, i) => ({
      day: `d${i}`,
      steps: i * 100,
    }));
    const s = render(props({ range: "90d", days: many }));
    expect(
      s.getAllByTestId("steps-history-bar", { includeHiddenElements: true }),
    ).toHaveLength(90);
  });

  it("draws the habit goal as a line with a caption", () => {
    const s = render(props({ goal: 10000 }));
    expect(s.getByText("Goal 10,000 a day")).toBeTruthy();
    expect(
      s.getByTestId("steps-history-goal-line", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      s.getByLabelText("Daily steps, last 7 days, goal 10,000"),
    ).toBeTruthy();
  });

  it("switches range and goes back", () => {
    const p = props();
    const s = render(p);
    fireEvent.press(s.getByText("30 days"));
    expect(p.onRangeChange).toHaveBeenCalledWith("30d");
    fireEvent.press(s.getByLabelText("Back"));
    expect(p.onBack).toHaveBeenCalled();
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

  it("shows an empty state with no steps in the range", () => {
    const s = render(
      props({
        range: "30d",
        days: [{ day: "2026-12-15", steps: null }],
        today: null,
        average: null,
      }),
    );
    expect(s.getByTestId("steps-history-empty")).toBeTruthy();
    expect(
      s.getByText("Health has no steps for the last 30 days."),
    ).toBeTruthy();
    expect(s.queryByTestId("steps-history-chart")).toBeNull();
    expect(s.getAllByText("—")).toHaveLength(2);
  });

  it("shows an error with retry", () => {
    const p = props({ status: "error" });
    const s = render(p);
    expect(s.getByText("Couldn't load your steps history.")).toBeTruthy();
    fireEvent.press(s.getByText(/try again|retry/i));
    expect(p.onRetry).toHaveBeenCalled();
  });
});

import { act, fireEvent } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { Gesture } from "react-native-gesture-handler";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { HistoryChart, SCRUB_HOLD_MS } from "../HistoryChart";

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

  it("draws dots and a goal inside the axis", () => {
    const s = renderWithTheme(<HistoryChart {...props} showDots goal={76} />);
    const hidden = { includeHiddenElements: true };
    expect(s.getAllByTestId("history-chart-dot", hidden)).toHaveLength(2);
    expect(s.getByTestId("history-chart-goal", hidden)).toBeTruthy();
    expect(s.getByText("Goal 76 kg", hidden)).toBeTruthy();
  });

  it("can mark a reading alone between two breaks, which has no line", () => {
    const s = renderWithTheme(
      <HistoryChart
        {...props}
        dotLone
        maxGapMs={5 * DAY}
        points={[
          { t: 2 * DAY, value: 80 },
          { t: 15 * DAY, value: 79 },
          { t: 27 * DAY, value: 78 },
          { t: 28 * DAY, value: 78 },
        ]}
      />,
    );
    const hidden = { includeHiddenElements: true };
    expect(s.getAllByTestId("history-chart-dot", hidden)).toHaveLength(2);
    expect(s.getAllByTestId("history-chart-line", hidden)).toHaveLength(1);
  });

  it("leaves a goal outside the axis off the chart", () => {
    const s = renderWithTheme(<HistoryChart {...props} goal={100} />);
    expect(
      s.queryByTestId("history-chart-goal", { includeHiddenElements: true }),
    ).toBeNull();
  });

  describe("press and hold", () => {
    type Handlers = Record<string, (e?: { x: number }) => void>;
    const hidden = { includeHiddenElements: true };
    let panSpy: jest.SpyInstance;
    let holdSpy: jest.Mock;
    beforeEach(() => {
      const realPan = Gesture.Pan;
      holdSpy = jest.fn();
      panSpy = jest.spyOn(Gesture, "Pan").mockImplementation(() => {
        const pan = realPan();
        const hold = pan.activateAfterLongPress.bind(pan);
        pan.activateAfterLongPress = (ms: number) => {
          holdSpy(ms);
          return hold(ms);
        };
        return pan;
      });
      jest.mocked(Haptics.selectionAsync).mockClear();
    });
    afterEach(() => panSpy.mockRestore());

    /** The scrub gesture's handlers, as the chart registered them. */
    const scrub = (): Handlers =>
      (panSpy.mock.results.at(-1)!.value as { __mockHandlers: Handlers })
        .__mockHandlers;

    // At the default 320 width the plot runs from x 42.5 to 310, so day 2
    // sits at about x 60 and day 20 at about x 221.
    const dated = {
      ...props,
      window: {
        start: new Date(2026, 9, 1).getTime(),
        end: new Date(2026, 9, 31).getTime(),
      },
      points: [
        { t: new Date(2026, 9, 3, 12).getTime(), value: 80.04 },
        { t: new Date(2026, 9, 21, 12).getTime(), value: 82.44 },
      ],
    };

    it("waits for a hold before scrubbing", () => {
      renderWithTheme(<HistoryChart {...dated} />);
      expect(holdSpy).toHaveBeenCalledWith(SCRUB_HOLD_MS);
      expect(SCRUB_HOLD_MS).toBe(250);
      expect(Object.keys(scrub()).sort()).toEqual([
        "finalize",
        "start",
        "update",
      ]);
    });

    it("shows the nearest reading's value and date while held", () => {
      const s = renderWithTheme(<HistoryChart {...dated} />);
      expect(s.queryByTestId("history-chart-tooltip", hidden)).toBeNull();

      act(() => scrub().start!({ x: 200 }));
      expect(
        s.getByTestId("history-chart-tooltip-value", hidden).props.children,
      ).toBe("82.4 kg");
      expect(
        s.getByTestId("history-chart-tooltip-date", hidden).props.children,
      ).toBe("21 Oct 2026");
      expect(s.getByTestId("history-chart-guide", hidden)).toBeTruthy();
      const dot = s.getByTestId("history-chart-selected", hidden);
      expect(Number(dot.props.cx)).toBeCloseTo(
        Number(s.getByTestId("history-chart-latest", hidden).props.cx),
      );
      // Near the right edge the card flips to the left of the line.
      const card = s.getByTestId("history-chart-tooltip", hidden);
      expect(card.props.style.left).toBeLessThan(Number(dot.props.cx));

      act(() => scrub().update!({ x: 50 }));
      expect(
        s.getByTestId("history-chart-tooltip-value", hidden).props.children,
      ).toBe("80.0 kg");
      expect(
        s.getByTestId("history-chart-tooltip-date", hidden).props.children,
      ).toBe("3 Oct 2026");
      expect(
        s.getByTestId("history-chart-tooltip", hidden).props.style.left,
      ).toBeGreaterThan(50);
      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);

      // Moving within the same point does not tick again.
      act(() => scrub().update!({ x: 70 }));
      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);

      act(() => scrub().finalize!());
      expect(s.queryByTestId("history-chart-tooltip", hidden)).toBeNull();
      expect(s.queryByTestId("history-chart-guide", hidden)).toBeNull();
    });

    it("highlights the selected bar and words a week", () => {
      const from = new Date(2026, 9, 20).getTime();
      const s = renderWithTheme(
        <HistoryChart
          {...props}
          unit="steps"
          points={undefined}
          domain={{ min: 0, max: 10000, ticks: [0, 5000, 10000] }}
          window={{ start: from - 7 * DAY, end: from + 7 * DAY }}
          bars={[
            { from: from - 7 * DAY, to: from, value: 6000 },
            { from, to: from + 7 * DAY, value: 8411.6, highlight: true },
          ]}
        />,
      );
      act(() => scrub().start!({ x: 300 }));
      expect(
        s.getByTestId("history-chart-tooltip-value", hidden).props.children,
      ).toBe("8,412 steps");
      expect(
        s.getByTestId("history-chart-tooltip-date", hidden).props.children,
      ).toBe("w/c 20 Oct");
      expect(s.getByText("Daily avg", hidden)).toBeTruthy();
      expect(s.getByTestId("history-chart-selected-bar", hidden)).toBeTruthy();
      expect(s.queryByTestId("history-chart-selected", hidden)).toBeNull();
    });

    it("does nothing on a chart with nothing to read", () => {
      const s = renderWithTheme(<HistoryChart {...props} points={[]} />);
      act(() => scrub().start!({ x: 100 }));
      expect(s.queryByTestId("history-chart-tooltip", hidden)).toBeNull();
      expect(Haptics.selectionAsync).not.toHaveBeenCalled();
      expect(
        s.getByTestId("history-chart").props.accessibilityActions,
      ).toBeUndefined();
    });
  });

  it("steps through readings with the accessibility actions", () => {
    const s = renderWithTheme(<HistoryChart {...props} />);
    const chart = s.getByTestId("history-chart");
    expect(chart.props.accessibilityLabel).toBe("Weight");
    expect(
      chart.props.accessibilityActions.map((a: { name: string }) => a.name),
    ).toEqual(["previous", "next"]);
    fireEvent(chart, "accessibilityAction", {
      nativeEvent: { actionName: "previous" },
    });
    expect(
      s.getByTestId("history-chart").props.accessibilityValue.text,
    ).toMatch(/^78\.0 kg, /);
    fireEvent(chart, "accessibilityAction", {
      nativeEvent: { actionName: "previous" },
    });
    expect(
      s.getByTestId("history-chart").props.accessibilityValue.text,
    ).toMatch(/^80\.0 kg, /);
    fireEvent(chart, "accessibilityAction", {
      nativeEvent: { actionName: "magicTap" },
    });
    expect(
      s.getByTestId("history-chart").props.accessibilityValue.text,
    ).toMatch(/^80\.0 kg, /);
    fireEvent(chart, "accessibilityAction", {
      nativeEvent: { actionName: "next" },
    });
    expect(
      s.getByTestId("history-chart").props.accessibilityValue.text,
    ).toMatch(/^78\.0 kg, /);
  });
});

import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { AccessibilityInfo, ScrollView, StyleSheet } from "react-native";
import type { PersonalRecord, RecordType } from "@/domain/models/record";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  exerciseRecordCards,
  type ExerciseRecordCard,
} from "../exerciseRecordCards";
import {
  ExerciseRecordsCarousel,
  RECORD_ROLL_MS,
} from "../ExerciseRecordsCarousel";

const record = (recordType: RecordType, value: number): PersonalRecord => ({
  id: recordType,
  userId: "u",
  exerciseId: "e",
  exerciseName: "Bench Press",
  recordType,
  value,
  achievedAt: "2026-09-01T10:00:00.000Z",
  sessionId: null,
  setId: null,
});
const estimate = {
  estimateKg: 116.6667,
  source: { weightKg: 100, reps: 5, completedAt: "2026-10-02T10:00:00.000Z" },
};

describe("exerciseRecordCards", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("names and explains every record type, the estimate last", () => {
    const cards = exerciseRecordCards(
      [
        record("best_time", 65),
        record("longest_distance", 5250),
        record("max_reps", 20),
        record("10rm", 80),
        record("5rm", 90),
        record("3rm", 95),
        record("1rm", 102.5),
        record("max_volume", 800),
        record("max_weight", 102.5),
      ],
      estimate,
      "kg",
    );
    expect(cards.map((c) => [c.label, c.meaning, c.value, c.unit])).toEqual([
      ["Heaviest weight", "The most you've lifted in any set", "102.5", "kg"],
      ["Best set", "Most weight × reps in a single set", "800", "kg"],
      ["1 rep best", "The most you've lifted for exactly 1 rep", "102.5", "kg"],
      ["3 rep best", "The most you've lifted for exactly 3 reps", "95", "kg"],
      ["5 rep best", "The most you've lifted for exactly 5 reps", "90", "kg"],
      ["10 rep best", "The most you've lifted for exactly 10 reps", "80", "kg"],
      ["Most reps", "The most reps in one set", "20", "reps"],
      ["Longest distance", "The furthest you've gone in one set", "5.25", "km"],
      ["Shortest time", "Your shortest timed set", "1:05", ""],
      [
        "Estimated 1 rep max",
        "The most you could probably lift once, based on 100 kg × 5",
        "116.7",
        "kg",
      ],
    ]);
    expect(cards.map((c) => c.isEstimate)).toEqual([
      ...Array<boolean>(9).fill(false),
      true,
    ]);
    expect(cards[0]!.date).toBe("1 Sep 2026");
  });

  it("follows the lb setting, in the value and in the estimate's line", () => {
    const [heaviest, run, est] = exerciseRecordCards(
      [record("max_weight", 100), record("longest_distance", 1609.344)],
      estimate,
      "lb",
    );
    expect([heaviest!.value, heaviest!.unit]).toEqual(["220.5", "lb"]);
    expect([run!.value, run!.unit]).toEqual(["1.00", "mi"]);
    expect(est!.meaning).toContain("220.5 lb × 5");
    expect([est!.value, est!.unit]).toEqual(["257.2", "lb"]);
  });

  it("reads in German", () => {
    setCurrentLanguage("de");
    const [heaviest] = exerciseRecordCards(
      [record("max_weight", 102.5)],
      null,
      "kg",
    );
    expect([heaviest!.label, heaviest!.value]).toEqual([
      "Höchstes Gewicht",
      "102,5",
    ]);
  });

  it("leaves out a record type this version doesn't know", () => {
    expect(
      exerciseRecordCards([record("new_kind" as RecordType, 1)], null, "kg"),
    ).toEqual([]);
  });
});

describe("ExerciseRecordsCarousel", () => {
  const CARDS: ExerciseRecordCard[] = exerciseRecordCards(
    [record("max_weight", 100), record("max_volume", 800)],
    estimate,
    "kg",
  );
  const WIDTH = 350;
  const STRIDE = 360;
  let reader: jest.SpyInstance;
  let motion: jest.SpyInstance;
  let changed: Record<string, (on: boolean) => void>;
  let scrollTo: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    changed = {};
    motion = jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(false);
    reader = jest
      .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
      .mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((
      name: string,
      on: (v: boolean) => void,
    ) => {
      changed[name] = on;
      return { remove: jest.fn() };
    }) as never);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  async function show(cards = CARDS, isFocused = true) {
    const view = renderWithTheme(
      <ExerciseRecordsCarousel cards={cards} isFocused={isFocused} />,
    );
    await act(async () => {});
    fireEvent(view.getByTestId("exercise-records"), "layout", {
      nativeEvent: { layout: { width: WIDTH, height: 90 } },
    });
    scrollTo = jest.fn();
    (
      view.UNSAFE_getByType(ScrollView) as unknown as {
        instance: { scrollTo: unknown } | null;
      }
    ).instance!.scrollTo = scrollTo;
    return view;
  }
  const wait = (ms = RECORD_ROLL_MS) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });
  const scrolled = (x: number) =>
    fireEvent(screen.getByTestId("exercise-records-scroll"), "scroll", {
      nativeEvent: { contentOffset: { x, y: 0 } },
    });
  const activeDot = () => {
    const dots = screen.getByTestId("exercise-records-dots", {
      includeHiddenElements: true,
    });
    return dots.children.findIndex(
      (d) =>
        (d as { props: { testID?: string } }).props.testID ===
        "exercise-records-dot-active",
    );
  };

  it("rolls through the cards and back to the first", async () => {
    await show();
    await wait(RECORD_ROLL_MS - 1);
    expect(scrollTo).not.toHaveBeenCalled();
    for (const x of [STRIDE, 2 * STRIDE, 0]) {
      await wait();
      expect(scrollTo).toHaveBeenLastCalledWith({ x, animated: true });
      scrolled(x);
      expect(activeDot()).toBe(x / STRIDE);
    }
  });

  it("stops for good at the first touch", async () => {
    await show();
    fireEvent(screen.getByTestId("exercise-records-scroll"), "touchStart");
    await wait(RECORD_ROLL_MS * 5);
    expect(scrollTo).not.toHaveBeenCalled();
    // Swiping still moves the dots.
    scrolled(STRIDE);
    expect(activeDot()).toBe(1);
  });

  it("doesn't roll with Reduce Motion on, or once it is turned on", async () => {
    motion.mockResolvedValue(true);
    const on = await show();
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
    on.unmount();

    motion.mockResolvedValue(false);
    await show();
    act(() => changed.reduceMotionChanged!(true));
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("doesn't roll with a screen reader on, or once one is turned on", async () => {
    reader.mockResolvedValue(true);
    const on = await show();
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
    on.unmount();

    reader.mockResolvedValue(false);
    await show();
    act(() => changed.screenReaderChanged!(true));
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("doesn't roll while it can't tell whether a screen reader is on", async () => {
    reader.mockRejectedValue(new Error("no answer"));
    await show();
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("doesn't roll while another page is on top", async () => {
    const view = await show(CARDS, false);
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
    view.rerender(<ExerciseRecordsCarousel cards={CARDS} isFocused />);
    await wait();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("neither rolls nor shows dots with one card", async () => {
    const view = await show(CARDS.slice(0, 1));
    await wait(RECORD_ROLL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(
      view.queryByTestId("exercise-records-dots", {
        includeHiddenElements: true,
      }),
    ).toBeNull();
  });

  it("gives each card the page's width and one full sentence to read out", async () => {
    const view = await show();
    const card = view.getByTestId("exercise-records-max_weight");
    expect(StyleSheet.flatten(card.props.style).width).toBe(WIDTH);
    expect(card.props.accessibilityLabel).toBe(
      "Heaviest weight, 100 kg. The most you've lifted in any set. 1 Sep 2026",
    );
  });

  it("marks the estimate as one and keeps it out of gold", async () => {
    const view = await show();
    const color = (text: string) =>
      StyleSheet.flatten(view.getByText(text).props.style).color;
    expect(view.getByText("≈ 116.7")).toBeTruthy();
    expect(color("≈ 116.7")).not.toBe(color("800"));
  });
});

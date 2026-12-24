import { renderWithTheme, fireEvent } from "../../../../__tests__/test-utils";
import { TodayHeroPresenter } from "../TodayHeroPresenter";
import { PRCarouselPresenter, relativeDate } from "../PRCarouselPresenter";
import { StyleSheet } from "react-native";
import { addDaysISO, localDayISO } from "@/shared/utils";
import { HabitsGridPresenter, type HabitLoggers } from "../HabitsGridPresenter";

describe("relativeDate", () => {
  const now = new Date("2026-06-10T12:00:00.000Z").getTime();
  it("formats coarse relative dates", () => {
    expect(relativeDate("2026-06-10T00:00:00.000Z", now)).toBe("today");
    expect(relativeDate("2026-06-09T00:00:00.000Z", now)).toBe("yesterday");
    expect(relativeDate("2026-06-07T00:00:00.000Z", now)).toBe("3 days ago");
    expect(relativeDate("2026-06-03T00:00:00.000Z", now)).toBe("1 week ago");
    expect(relativeDate("2026-05-27T00:00:00.000Z", now)).toBe("2 weeks ago");
    expect(relativeDate("2026-05-20T00:00:00.000Z", now)).toBe("3 weeks ago");
    expect(relativeDate("not-a-date", now)).toBe("");
  });
});

describe("TodayHeroPresenter", () => {
  it("renders a non-gated fuel ring with real values", () => {
    const { getByTestId, getByLabelText, queryByText } = renderWithTheme(
      <TodayHeroPresenter
        rings={{
          move: { current: 7420, target: 10000, pct: 0.74, unit: "steps" },
          train: { current: 8400, target: 20000, pct: 0.42, unit: "kg" },
          fuel: { current: 1840, target: 2100, pct: 0.88, unit: "kcal" },
        }}
      />,
    );
    expect(getByTestId("today-hero")).toBeTruthy();
    // The rings say what the legend shows, and the middle is empty.
    expect(
      getByLabelText(
        "MOVE 7,420 / 10,000 steps, 74%. TRAIN 8,400 / 20,000 kg, 42%. FUEL 1,840 / 2,100 kcal, 88%",
      ),
    ).toBeTruthy();
    expect(queryByText(/of goals/i)).toBeNull();
    expect(queryByText(/68/)).toBeNull();
    expect(getByLabelText("MOVE 7,420 / 10,000 steps, 74%")).toBeTruthy();
  });

  it("renders a gated fuel ring", () => {
    const { getByTestId, getByLabelText, getByText } = renderWithTheme(
      <TodayHeroPresenter
        rings={{
          move: { current: 6000, target: 10000, pct: 0.6, unit: "steps" },
          train: { current: 200, target: 500, pct: 0.4, unit: "kcal" },
          fuel: "gated",
        }}
      />,
    );
    expect(getByTestId("today-hero")).toBeTruthy();
    // Fuel shows no target while it's off.
    expect(
      getByLabelText(
        "MOVE 6,000 / 10,000 steps, 60%. TRAIN 200 / 500 kcal, 40%. FUEL -- kcal, 0%",
      ),
    ).toBeTruthy();
    expect(getByText("--")).toBeTruthy();
    expect(getByLabelText("FUEL -- kcal, 0%")).toBeTruthy();
  });
});

describe("HabitsGridPresenter", () => {
  const WEEK = [
    "2026-06-04",
    "2026-06-05",
    "2026-06-06",
    "2026-06-07",
    "2026-06-08",
    "2026-06-09",
    "2026-06-10",
  ];

  it("renders habit rows + 7-day cells", () => {
    const { getByTestId } = renderWithTheme(
      <HabitsGridPresenter
        habits={[
          {
            id: "g1",
            label: "Workout",
            tone: "primary",
            days: [true, true, false, true, false, true, false],
          },
        ]}
        weekDates={WEEK}
      />,
    );
    expect(getByTestId("habits-grid")).toBeTruthy();
  });

  it("shows only the setup hint when there are no habits", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <HabitsGridPresenter habits={[]} weekDates={WEEK} />,
    );
    expect(getByTestId("habits-grid-empty")).toBeTruthy();
    expect(getByText("Get started by setting your habits")).toBeTruthy();
  });

  it("gym days with two or more sessions show how many (PER-247)", () => {
    const gym = {
      id: "g-gym",
      label: "Gym",
      tone: "ember" as const,
      days: [true, true, false, true, false, false, false],
    };
    const v = renderWithTheme(
      <HabitsGridPresenter
        habits={[{ ...gym, sessions: [2, 1, 0, 11, 0, 0, 0] }]}
        weekDates={WEEK}
      />,
    );
    expect(v.getByText("2")).toBeTruthy();
    expect(v.getByText("11")).toBeTruthy();
    expect(v.queryByText("1")).toBeNull();
    expect(v.queryByText("0")).toBeNull();
    // 4 June 2026 is a Thursday.
    expect(v.getByLabelText("Gym Thursday, 2 sessions")).toBeTruthy();
    expect(v.getByLabelText("Gym Sunday, 11 sessions")).toBeTruthy();
    expect(v.getByLabelText("Gym 2026-06-05 done")).toBeTruthy();
    expect(v.getByLabelText("Gym 2026-06-06 not done")).toBeTruthy();
    v.unmount();

    // An older server: ticks, and no numbers.
    const old = renderWithTheme(
      <HabitsGridPresenter
        habits={[{ ...gym, sessions: null }]}
        weekDates={WEEK}
      />,
    );
    expect(old.getByLabelText("Gym 2026-06-04 done")).toBeTruthy();
    expect(old.queryByText(/^\d+$/)).toBeNull();
  });

  it("today is open until it's hit; later days are locked, earlier ones missed", () => {
    jest.useFakeTimers({ now: new Date(2026, 5, 7, 12) });
    try {
      const row = (days: boolean[], sessions: number[]) =>
        renderWithTheme(
          <HabitsGridPresenter
            habits={[{ id: "g", label: "Gym", tone: "ember", days, sessions }]}
            weekDates={WEEK}
          />,
        );
      const none = [0, 0, 0, 0, 0, 0, 0];
      const v = row(
        none.map(() => false),
        none,
      );
      const disabled = (iso: string) =>
        v.getByLabelText(`Gym ${iso} not done`).props.accessibilityState
          .disabled;
      expect(disabled("2026-06-06")).toBe(false);
      expect(disabled("2026-06-07")).toBe(false);
      expect(disabled("2026-06-08")).toBe(true);
      v.unmount();
      // Trained twice today: the number, on today's cell.
      const twice = row(
        none.map((_, i) => i === 3),
        none.map((_, i) => (i === 3 ? 2 : 0)),
      );
      expect(twice.getByText("2")).toBeTruthy();
      expect(twice.getByLabelText("Gym Sunday, 2 sessions")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("today: water keeps its plus beside gym's number, and each reads its own", () => {
    jest.useFakeTimers({ now: new Date(2026, 5, 7, 12) });
    try {
      const days = WEEK.map((d) => d === "2026-06-07");
      const onWater = jest.fn();
      const v = renderWithTheme(
        <HabitsGridPresenter
          habits={[
            {
              id: "w",
              category: "water",
              label: "Water",
              tone: "primary",
              days,
            },
            {
              id: "s",
              category: "sleep",
              label: "Sleep",
              tone: "success",
              days,
            },
            {
              id: "g",
              category: "gym",
              label: "Gym",
              tone: "ember",
              days,
              sessions: days.map((d) => (d ? 2 : 0)),
            },
          ]}
          weekDates={WEEK}
          onLog={{ water: onWater, sleep: jest.fn() }}
        />,
      );
      expect(v.getByTestId("habits-grid-log-water-plus")).toBeTruthy();
      expect(v.queryByTestId("habits-grid-log-sleep-plus")).toBeNull();
      expect(v.getAllByText("2")).toHaveLength(1);
      expect(v.getByLabelText("Gym Sunday, 2 sessions")).toBeTruthy();
      // Gym's row opens nothing; water's still logs.
      expect(v.queryByTestId("habits-grid-row-gym")).toBeNull();
      fireEvent.press(v.getByLabelText("Log water"));
      expect(onWater).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("empty-state CTA navigates to setup when onManageHabits is wired (STORY-007 7.1)", () => {
    const onManageHabits = jest.fn();
    const { getByTestId } = renderWithTheme(
      <HabitsGridPresenter
        habits={[]}
        weekDates={WEEK}
        onManageHabits={onManageHabits}
      />,
    );
    fireEvent.press(getByTestId("habits-grid-empty"));
    expect(onManageHabits).toHaveBeenCalled();
  });

  it("is READ-ONLY: day cells are not pressable (no toggle surface)", () => {
    // The grid reflects logged activity; it must not expose a button/toggle on
    // day cells. A done tile still renders with its state in the a11y label.
    const { getByLabelText, queryByRole } = renderWithTheme(
      <HabitsGridPresenter
        habits={[
          {
            id: "g-water",
            label: "Water",
            tone: "primary",
            days: [false, false, false, false, false, false, true],
          },
        ]}
        weekDates={WEEK}
      />,
    );
    // The last day (today) is done → labelled, but not a button.
    expect(getByLabelText("Water 2026-06-10 done")).toBeTruthy();
    expect(queryByRole("button")).toBeNull();
  });
});

describe("HabitsGridPresenter logging", () => {
  const today = localDayISO();
  const week = [-3, -2, -1, 0, 1, 2, 3].map((d) => addDaysISO(today, d));
  const habit = (category: string, doneToday: boolean) => ({
    id: `g-${category}`,
    category,
    label: category,
    tone: "primary" as const,
    days: week.map((d) => d === today && doneToday),
  });
  const grid = (doneToday: boolean, onLog?: HabitLoggers) =>
    renderWithTheme(
      <HabitsGridPresenter
        habits={["water", "sleep", "gym", "steps", "calories"].map((c) =>
          habit(c, doneToday),
        )}
        weekDates={week}
        onLog={onLog}
      />,
    );

  it("today's water and sleep squares, and their whole rows, open the sheets", () => {
    const water = jest.fn();
    const sleep = jest.fn();
    const v = grid(false, { water, sleep });
    // Only those two: no other row or day is a button.
    expect(
      v.getAllByRole("button").map((b) => b.props.accessibilityLabel),
    ).toEqual(["Log water", "Log sleep"]);
    fireEvent.press(v.getByLabelText("Log water"));
    expect(water).toHaveBeenCalledTimes(1);
    fireEvent.press(v.getByText("water"));
    expect(water).toHaveBeenCalledTimes(2);
    fireEvent.press(v.getByLabelText(`sleep ${week[0]} not done`));
    expect(sleep).toHaveBeenCalledTimes(1);
    fireEvent.press(v.getByText("gym"));
    expect(water).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(
      StyleSheet.flatten(v.getByTestId("habits-grid-row-water").props.style)
        .minHeight,
    ).toBeGreaterThanOrEqual(44);
  });

  it("both show a plus until they're hit; then water keeps it and sleep ticks", () => {
    const onLog = { water: jest.fn(), sleep: jest.fn() };
    const open = grid(false, onLog);
    expect(open.getByTestId("habits-grid-log-water-plus")).toBeTruthy();
    expect(open.getByTestId("habits-grid-log-sleep-plus")).toBeTruthy();
    open.unmount();
    const hit = grid(true, onLog);
    expect(hit.getByTestId("habits-grid-log-water-plus")).toBeTruthy();
    expect(hit.queryByTestId("habits-grid-log-sleep-plus")).toBeNull();
    // Done is still said, and sleep can still be corrected.
    expect(
      hit.getByLabelText("Log water").props.accessibilityState.selected,
    ).toBe(true);
    fireEvent.press(hit.getByLabelText("Log sleep"));
    expect(onLog.sleep).toHaveBeenCalledTimes(1);
  });

  it("nothing is tappable where no logging is passed in", () => {
    expect(grid(true).queryByRole("button")).toBeNull();
  });
});

describe("PRCarouselPresenter", () => {
  it("renders PR cards", () => {
    const { getByTestId } = renderWithTheme(
      <PRCarouselPresenter
        prs={[
          {
            id: "pr1",
            userId: "u1",
            exerciseId: "e1",
            exerciseName: "Bench Press",
            recordType: "1rm",
            value: 85,
            achievedAt: "2026-06-08T00:00:00.000Z",
            sessionId: null,
            setId: null,
          },
        ]}
      />,
    );
    expect(getByTestId("pr-carousel")).toBeTruthy();
  });

  it("labels non-weight PR types with the right unit (reps, not kg)", () => {
    const { getByText, queryByText } = renderWithTheme(
      <PRCarouselPresenter
        prs={[
          {
            id: "pr1",
            userId: "u1",
            exerciseId: "e1",
            exerciseName: "Pull Up",
            recordType: "max_reps",
            value: 15,
            achievedAt: "2026-06-08T00:00:00.000Z",
            sessionId: null,
            setId: null,
          },
        ]}
      />,
    );
    expect(getByText("reps")).toBeTruthy();
    expect(queryByText("kg")).toBeNull();
  });
});

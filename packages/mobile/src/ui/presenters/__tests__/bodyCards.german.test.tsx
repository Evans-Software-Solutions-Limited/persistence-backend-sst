import { act } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { renderWithTheme } from "../../../../__tests__/test-utils";
import { defaultHabitConfig, formatTarget } from "@/domain/models/habit-config";
import { HistoryPresenter } from "../HistoryPresenter";
import { HabitCardPresenter } from "../habits/HabitCardPresenter";
import { PRCarouselPresenter, relativeDate } from "../PRCarouselPresenter";
import { TodayHeroPresenter } from "../TodayHeroPresenter";

const NOW = Date.parse("2026-06-10T00:00:00.000Z");

afterEach(() => act(() => setCurrentLanguage("en")));

it("redraws a memoised PR card when the language changes", () => {
  const view = renderWithTheme(
    <PRCarouselPresenter
      prs={[
        {
          id: "p1",
          userId: "u1",
          exerciseId: "e1",
          exerciseName: "Bench Press",
          recordType: "max_weight",
          value: 82.5,
          achievedAt: new Date().toISOString(),
        } as never,
      ]}
    />,
  );
  expect(view.getByText("NEW PR")).toBeTruthy();
  expect(view.getByText("82.5")).toBeTruthy();
  act(() => setCurrentLanguage("de"));
  expect(view.getByText("NEUER PR")).toBeTruthy();
  expect(view.getByText("82,5")).toBeTruthy();
  expect(view.getByText("heute")).toBeTruthy();
});

it("counts days and weeks in German", () => {
  setCurrentLanguage("de");
  expect(relativeDate("2026-06-07T00:00:00.000Z", NOW)).toBe("vor 3 Tagen");
  expect(relativeDate("2026-06-03T00:00:00.000Z", NOW)).toBe("vor 1 Woche");
  expect(relativeDate("2026-05-27T00:00:00.000Z", NOW)).toBe("vor 2 Wochen");
});

it("translates a habit card without changing what it saves", () => {
  const view = renderWithTheme(
    <HabitCardPresenter
      config={{ ...defaultHabitConfig("steps"), enabled: true }}
      onToggle={jest.fn()}
      onTargetChange={jest.fn()}
      onFreqChange={jest.fn()}
      onLeniencyChange={jest.fn()}
      onAdjustNutrition={jest.fn()}
    />,
  );
  expect(view.getByText("8,000")).toBeTruthy();
  act(() => setCurrentLanguage("de"));
  expect(view.getByText("8.000")).toBeTruthy();
  expect(view.getByText("Schritte / Tag")).toBeTruthy();
  expect(view.getByLabelText("Gewohnheit Schritte")).toBeTruthy();
  expect(view.getByLabelText("1 Tag")).toBeTruthy();
  expect(view.getByLabelText("2 Tage")).toBeTruthy();
  expect(defaultHabitConfig("steps").unit).toBe("steps");
  expect(formatTarget("water", 2.5)).toBe("2,5");
});

it("labels the Home rings in German", () => {
  setCurrentLanguage("de");
  const view = renderWithTheme(
    <TodayHeroPresenter
      rings={{
        move: { current: 6210, target: 8000, pct: 0.78, unit: "steps" },
        train: { current: 1, target: 500, pct: 0, unit: "kcal" },
        fuel: "gated",
      }}
    />,
  );
  for (const text of ["AKTIV", "SPORT", "ESSEN"])
    expect(view.getByText(text)).toBeTruthy();
  expect(view.getByText("/ 8.000 Schr.")).toBeTruthy();
  expect(
    view.getByLabelText(
      "AKTIV 6.210 / 8.000 Schr., 78%. SPORT 1 / 500 kcal, 0%. ESSEN -- kcal, 0%",
    ),
  ).toBeTruthy();
});

it("keeps a History row's testID when its label is German", () => {
  setCurrentLanguage("de");
  const view = renderWithTheme(
    <HistoryPresenter
      monthTitle="Dezember 2026"
      cells={[{ day: 16, key: "2026-12-16", logged: true, future: false }]}
      selectedKey="2026-12-16"
      canGoNext={false}
      day={{
        key: "2026-12-16",
        title: "Mi., 16. Dezember",
        status: "Ruhetag",
        trained: false,
        shading: { regions: [], accessibilityLabel: "" },
        gender: "male",
        musclesText: "Nichts trainiert",
        summary: "Ruhetag",
        workoutsTitle: "Workout",
        workouts: [],
        values: [{ label: "Gewicht", value: "72,4 kg" }],
      }}
      onBack={jest.fn()}
      onPrevMonth={jest.fn()}
      onNextMonth={jest.fn()}
      onSelectDay={jest.fn()}
      onOpenWorkout={jest.fn()}
    />,
  );
  expect(view.getByTestId("history-value-weight")).toBeTruthy();
  expect(view.getByLabelText("16. Dezember, eingetragen")).toBeTruthy();
  expect(view.getAllByText("D")).toHaveLength(2);
});

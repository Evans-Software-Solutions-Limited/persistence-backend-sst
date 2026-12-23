import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";

import type { ActiveProgramme } from "@/domain/models/progress";
import { TrainOverviewPresenter } from "../TrainOverviewPresenter";
import { renderWithTheme } from "../../../../__tests__/test-utils";

const programme = (week: number): ActiveProgramme =>
  ({
    name: "Strength Block",
    week,
    totalWeeks: 8,
    assignedByName: "Jordan",
    scheduleMode: "dated",
  }) as ActiveProgramme;

const screenFor = (week: number) =>
  renderWithTheme(
    <TrainOverviewPresenter
      activeProgramme={programme(week)}
      todaysTraining={[]}
      isRefreshing={false}
      onRefresh={jest.fn()}
      onOpenWorkout={jest.fn()}
      coaching={{
        coachName: "Jordan Reyes",
        coachRole: null,
        nutritionTarget: {
          dailyKcal: 2400,
          proteinG: 162.5,
          carbsG: 250,
          fatG: 70,
        } as never,
        activeGoal: null,
        visibleBriefs: [],
        assignmentLoaded: true,
      }}
    />,
  );

afterEach(() => act(() => setCurrentLanguage("en")));

describe("TrainOverviewPresenter in German", () => {
  it("changes an open screen, with a comma in the macros", () => {
    const screen = screenFor(7);
    expect(
      screen.getByText(
        "Week 7 / 8 · 1 week remaining · Assigned by Coach Jordan",
      ),
    ).toBeTruthy();
    expect(screen.getByText("2,400 kcal a day")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(
      screen.getByText(
        "Woche 7 / 8 · noch 1 Woche · Zugewiesen von Coach Jordan",
      ),
    ).toBeTruthy();
    expect(screen.getByText("2.400 kcal pro Tag")).toBeTruthy();
    expect(
      screen.getByText("162,5 g Eiweiß · 250 g Kohlenhydrate · 70 g Fett"),
    ).toBeTruthy();
  });

  it("counts two weeks left", () => {
    setCurrentLanguage("de");
    expect(screenFor(6).getByText(/noch 2 Wochen/)).toBeTruthy();
  });
});

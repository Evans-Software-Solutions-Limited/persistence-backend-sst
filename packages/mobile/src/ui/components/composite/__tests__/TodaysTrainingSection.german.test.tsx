import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";

import type { TodaysTrainingItem } from "@/domain/models/progress";
import { TodaysTrainingSection } from "@/ui/components/composite/TodaysTrainingSection";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

const item = {
  assignmentId: "a",
  workoutId: "w",
  name: "Push",
  assignedByType: "personal_trainer",
  assignedByName: "Jordan",
  estimatedDurationMinutes: 50,
  dueDate: "2026-12-30",
} as unknown as TodaysTrainingItem;

describe("TodaysTrainingSection in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes a mounted row, with the due date in German order", () => {
    const screen = renderWithTheme(
      <TodaysTrainingSection
        items={[item]}
        onOpenWorkout={jest.fn()}
        todayISO="2026-12-23"
      />,
    );
    expect(
      screen.getByText("Set by Coach Jordan · 50 min · 2026-12-30"),
    ).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Heutiges Training")).toBeTruthy();
    expect(
      screen.getByText("Vom Coach Jordan · 50 Min. · 30. Dez."),
    ).toBeTruthy();
  });
});

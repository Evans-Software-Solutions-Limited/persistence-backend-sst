import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";

import type { Exercise } from "@/domain/models/exercise";
import { ExerciseCard } from "@/ui/components/exercises/ExerciseCard";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

const exercise = {
  id: "ex-1",
  name: "Bench Press",
  difficulty: "intermediate",
  primaryMuscleGroups: ["a", "b"],
  primaryMuscleGroupLabels: ["Chest", "Triceps"],
  equipment: ["c"],
  equipmentLabels: ["Barbell"],
  isCustom: false,
} as unknown as Exercise;

describe("ExerciseCard (library) in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes a mounted row, keeps the name and keeps nouns capitalised", () => {
    const screen = renderWithTheme(
      <ExerciseCard exercise={exercise} onPress={jest.fn()} testID="card" />,
    );
    expect(screen.getByText("intermediate")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Fortgeschritten")).toBeTruthy();
    expect(screen.getByText("Bench Press")).toBeTruthy();
    expect(screen.getByTestId("card").props.accessibilityLabel).toBe(
      "Bench Press öffnen, Fortgeschritten, Brust, Trizeps, Langhantel",
    );
  });
});

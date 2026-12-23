import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { validateExerciseInput } from "@/domain/services/exercise.service";
import { toCreateExerciseInput } from "@/ui/components/exercises/ExerciseFormFields";
import { CreateExercisePresenter } from "@/ui/presenters/CreateExercisePresenter";
import { renderWithTheme } from "../../../../__tests__/test-utils";

describe("CreateExercisePresenter in German", () => {
  afterEach(() => {
    act(() => setCurrentLanguage("en"));
    jest.useRealTimers();
  });

  it("changes an open form to German and still saves the English values", async () => {
    jest.useFakeTimers();
    const onSave = jest.fn().mockResolvedValue(undefined);
    const screen = renderWithTheme(
      <CreateExercisePresenter onClose={jest.fn()} onSave={onSave} />,
    );
    expect(screen.getByText("New exercise")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Neue Übung")).toBeTruthy();
    expect(screen.getByText("BRUST")).toBeTruthy();
    expect(screen.getByText("Langhantel")).toBeTruthy();
    fireEvent.press(screen.getByTestId("exercise-form-primary-Legs"));
    fireEvent.press(screen.getByTestId("exercise-form-level-Beginner"));
    fireEvent.changeText(screen.getByTestId("exercise-form-name"), "Squat");
    await act(async () => {
      fireEvent.press(screen.getByTestId("create-exercise-save"));
    });

    const saved = onSave.mock.calls[0][0];
    expect(saved).toMatchObject({
      categoryLabel: "Strength",
      primaryMuscleLabel: "Legs",
      equipmentLabel: "Barbell",
      level: "Beginner",
    });
    expect(toCreateExerciseInput(saved)).toMatchObject({
      category: "strength",
      difficulty: "beginner",
      equipment: ["barbell"],
    });
    expect(screen.getByText("Gespeichert ✓")).toBeTruthy();
  });

  it("writes form errors in the language on screen when validation runs", () => {
    const input = {
      name: "",
      category: "strength" as const,
      difficulty: "beginner" as const,
      primaryMuscleGroups: [],
      equipment: [],
    };
    const nameError = () => {
      const result = validateExerciseInput(input);
      return result.ok ? null : result.error.fields.name;
    };
    expect(nameError()).toBe("Name is required");
    setCurrentLanguage("de");
    expect(nameError()).toBe("Name ist erforderlich");
  });
});

import { setCurrentLanguage } from "@persistence/i18n";

import type { WorkoutFormState } from "@/ui/hooks/useWorkoutForm";
import { workoutSaveErrors, workoutSaveResolver } from "../workoutForms";

const empty = { name: "", exercises: [] } as unknown as WorkoutFormState;

afterEach(() => setCurrentLanguage("en"));

describe("workout save schema in German", () => {
  it("follows a language switch between two checks of the same schema", async () => {
    expect(workoutSaveErrors(empty)).toEqual({
      name: "Workout name is required",
      exercises: "Please add at least one exercise",
      byExercise: {},
    });

    setCurrentLanguage("de");

    expect(workoutSaveErrors(empty)).toEqual({
      name: "Gib deinem Workout einen Namen.",
      exercises: "Füge mindestens eine Übung hinzu.",
      byExercise: {},
    });
    const { errors } = await workoutSaveResolver({}, empty, {
      fields: {},
      shouldUseNativeValidation: false,
    });
    expect(errors.name?.message).toBe("Gib deinem Workout einen Namen.");
  });

  it("names the limits in German", () => {
    setCurrentLanguage("de");
    const state = {
      name: "Push",
      exercises: [
        { set_reps: Array.from({ length: 21 }, () => ({ min: 5, max: 5 })) },
        { set_reps: [{ min: 0, max: 0 }] },
        { set_reps: [{ min: 10, max: 8 }] },
      ],
    } as unknown as WorkoutFormState;

    expect(workoutSaveErrors(state).byExercise).toEqual({
      0: "1 bis 20 Sätze.",
      1: "Wiederholungen von 1 bis 100.",
      2: "Die erste Zahl eines Bereichs darf nicht über der zweiten liegen.",
    });
  });
});

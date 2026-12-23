import { setCurrentLanguage } from "@persistence/i18n";

import type { Workout, WorkoutExercise } from "@/domain/models/workout";
import { minutesLabel } from "../programmeOrder.service";
import { validateWorkoutInput } from "../workout.service";
import { workoutLine } from "../workoutLibrary.service";

const workout = (count: number, minutes: number): Workout => ({
  id: "w",
  name: "Push Day",
  description: null,
  createdBy: "me",
  visibility: "private",
  estimatedDurationMinutes: minutes,
  showInOwnerLibrary: true,
  exercises: Array.from({ length: count }, () => ({}) as WorkoutExercise),
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

afterEach(() => setCurrentLanguage("en"));

describe("workout lines in German", () => {
  it("counts one and two exercises, in the language at the time of the call", () => {
    expect(workoutLine(workout(1, 50))).toBe("1 exercise · about 50 min");

    setCurrentLanguage("de");

    expect(workoutLine(workout(1, 50))).toBe("1 Übung · ca. 50 Min.");
    expect(workoutLine(workout(2, 0))).toBe("2 Übungen");
    expect(minutesLabel(45)).toBe("ca. 45 Min.");
  });

  it("reads a validation message when validation runs", () => {
    const input = { name: " ", visibility: "private", exercises: [] } as never;
    setCurrentLanguage("de");

    const result = validateWorkoutInput(input);

    expect(result.ok ? null : result.error.fields).toEqual({
      name: "Gib deinem Workout einen Namen.",
      exercises: "Füge mindestens eine Übung hinzu.",
    });
  });
});

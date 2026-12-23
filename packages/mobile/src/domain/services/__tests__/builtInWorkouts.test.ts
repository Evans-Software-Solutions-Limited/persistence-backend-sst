import german from "../../../../../seed/data/workouts.de.json";
import { SYSTEM_USER_ID } from "@/domain/models/exercise";
import { BUILT_IN_WORKOUT_NAMES, loggedWorkoutName } from "../builtInWorkouts";

const text: Record<string, string> = german.text;

it("knows every built-in workout's German name as the server sends it", () => {
  for (const [shown, english] of Object.entries(BUILT_IN_WORKOUT_NAMES))
    expect(text[english]).toBe(shown);
});

it("logs a built-in workout in English and leaves other names alone", () => {
  const name = (name: string, createdBy: string) =>
    loggedWorkoutName({ name, createdBy });
  expect(name("Oberkörper", SYSTEM_USER_ID)).toBe("Upper Body");
  expect(name("Upper Body", SYSTEM_USER_ID)).toBe("Upper Body");
  expect(name("Oberkörper", "user-1")).toBe("Oberkörper");
  expect(name("constructor", SYSTEM_USER_ID)).toBe("constructor");
});

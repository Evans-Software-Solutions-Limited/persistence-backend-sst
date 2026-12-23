import german from "../../../../../seed/data/workouts.de.json";
import { SYSTEM_USER_ID } from "@/domain/models/exercise";
import { BUILT_IN_WORKOUT_TEXT, savedWorkoutText } from "../builtInWorkouts";

it("knows every built-in text's German exactly as the server sends it", () => {
  expect(
    Object.fromEntries(
      Object.entries(BUILT_IN_WORKOUT_TEXT).map(([shown, en]) => [en, shown]),
    ),
  ).toEqual(german.text);
});

it("saves a built-in workout's text in English and leaves other text alone", () => {
  expect(savedWorkoutText("Oberkörper", SYSTEM_USER_ID)).toBe("Upper Body");
  expect(savedWorkoutText("Upper Body", SYSTEM_USER_ID)).toBe("Upper Body");
  expect(savedWorkoutText("Oberkörper", "user-1")).toBe("Oberkörper");
  expect(savedWorkoutText("Oberkörper", undefined)).toBe("Oberkörper");
  expect(savedWorkoutText("constructor", SYSTEM_USER_ID)).toBe("constructor");
  expect(savedWorkoutText(null, SYSTEM_USER_ID)).toBeNull();
});

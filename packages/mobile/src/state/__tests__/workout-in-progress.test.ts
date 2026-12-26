import {
  provideWorkoutInProgress,
  workoutInProgress,
} from "../workout-in-progress";

it("answers no with no app running, and asks the newest reader", () => {
  expect(workoutInProgress()).toBe(false);
  const stopFirst = provideWorkoutInProgress(() => false);
  const stopSecond = provideWorkoutInProgress(() => true);
  // The app that was replaced leaves last: it must not take the new one with it.
  stopFirst();
  expect(workoutInProgress()).toBe(true);
  stopSecond();
  expect(workoutInProgress()).toBe(false);
});

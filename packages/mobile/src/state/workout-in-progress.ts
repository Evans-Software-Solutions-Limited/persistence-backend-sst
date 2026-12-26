/**
 * Lets `AppUpdateGate` ask whether a workout is open in this running app
 * (PER-164). The gate sits above the providers, so it can't read the workout
 * storage itself; `useWorkoutInProgress`, below them, hands it a way to.
 *
 * It is asked at the moment it matters, so there is nothing to keep in step.
 * With no app running below the gate, there is no reader and no workout to
 * interrupt: a fresh open always shows a required update.
 */
let read: (() => boolean) | null = null;

export function provideWorkoutInProgress(reader: () => boolean): () => void {
  read = reader;
  return () => {
    if (read === reader) read = null;
  };
}

/** Unreadable counts as no workout, so it can't put an update off for ever. */
export function workoutInProgress(): boolean {
  try {
    return read?.() ?? false;
  } catch {
    return false;
  }
}

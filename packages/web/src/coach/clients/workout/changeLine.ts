import { t } from "@persistence/i18n";
import type { ExerciseChange } from "./openClientWorkout";
import type { WorkoutChange } from "./types";

/** "Cable curl → Incline DB curl", for the lists of changes. */
export function changeLine(c: WorkoutChange): string {
  switch (c.kind) {
    case "swapped":
      return `${c.fromName} → ${c.toName}`;
    case "added":
      return t("webCoach:trainingSection.added", { name: c.name });
    case "removed":
      return t("webCoach:trainingSection.removed", { name: c.name });
    case "edited":
      return t("webCoachTools:clientWorkout.edited", { name: c.name });
    case "reordered":
      return t("webCoachTools:clientWorkout.reordered");
  }
}

/** A server change as the opener gets it back. */
export function handedBack(c: WorkoutChange): ExerciseChange {
  switch (c.kind) {
    case "swapped":
      return {
        kind: "swapped",
        from: { exerciseId: c.fromExerciseId, name: c.fromName },
        to: { exerciseId: c.toExerciseId, name: c.toName },
      };
    case "reordered":
      return { kind: "reordered" };
    default:
      return { kind: c.kind, exerciseId: c.exerciseId, name: c.name };
  }
}

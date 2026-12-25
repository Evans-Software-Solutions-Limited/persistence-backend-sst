import type {
  ClientWorkout,
  ClientWorkoutChange,
  SaveClientWorkoutInput,
  SavedClientWorkout,
  WorkoutChangeScope,
} from "@/domain/models/clientWorkout";

/**
 * PER-262: the few places the wire differs from the domain. A swap is flat on
 * the wire, and the three reaches have their own names.
 */

export type WireWorkoutChange =
  | {
      kind: "swapped";
      fromExerciseId: string;
      fromName: string;
      toExerciseId: string;
      toName: string;
    }
  | {
      kind: "added" | "removed" | "edited";
      exerciseId: string;
      name: string;
      fields?: string[];
    }
  | { kind: "reordered" };

export type WireClientWorkout = Omit<
  ClientWorkout,
  "differences" | "doneExerciseIds"
> & {
  /** Newer than the rest, so a server may not send it yet. */
  doneExerciseIds?: string[];
  differences: WireWorkoutChange[];
};

export type WireSavedClientWorkout = Omit<SavedClientWorkout, "changes"> & {
  changes: WireWorkoutChange[];
};

const REACH: Record<WorkoutChangeScope, string> = {
  client: "from_now_on",
  next: "next_time",
  everyone: "everyone",
};

function change(c: WireWorkoutChange): ClientWorkoutChange[] {
  switch (c.kind) {
    case "swapped":
      return [
        {
          kind: "swapped",
          from: { exerciseId: c.fromExerciseId, name: c.fromName },
          to: { exerciseId: c.toExerciseId, name: c.toName },
        },
      ];
    case "added":
    case "removed":
    case "edited":
      return [{ kind: c.kind, exerciseId: c.exerciseId, name: c.name }];
    case "reordered":
      return [{ kind: "reordered" }];
    default:
      // A kind from a newer server has no words here, so it is left out.
      return [];
  }
}

export const clientWorkoutFromWire = (w: WireClientWorkout): ClientWorkout => ({
  ...w,
  doneExerciseIds: w.doneExerciseIds ?? [],
  differences: w.differences.flatMap(change),
});

export const savedWorkoutFromWire = (
  w: WireSavedClientWorkout,
): SavedClientWorkout => ({ ...w, changes: w.changes.flatMap(change) });

export function saveBody(input: SaveClientWorkoutInput) {
  return {
    revision: input.revision,
    reach: REACH[input.scope],
    exercises: input.exercises,
    ...(input.alsoSwap && input.alsoSwap.length > 0
      ? { alsoSwap: input.alsoSwap }
      : {}),
    ...(input.replyFollows ? { replyFollows: true } : {}),
  };
}

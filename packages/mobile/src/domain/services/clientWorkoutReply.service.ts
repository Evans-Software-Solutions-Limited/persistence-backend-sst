/**
 * The reply a coach sends after changing a client's workout (PER-262, C14j).
 */
import type { ChatLink, ChatWorkoutChange } from "@/domain/models/chat";
import type { ClientWorkoutChange } from "@/domain/models/clientWorkout";

const changeOf = (c: ClientWorkoutChange): ChatWorkoutChange => {
  if (c.kind === "reordered") return { kind: "reordered" };
  if (c.kind === "swapped")
    return {
      kind: "swapped",
      from: { id: c.from.exerciseId, name: c.from.name },
      to: { id: c.to.exerciseId, name: c.to.name },
    };
  return { kind: c.kind, exercise: { id: c.exerciseId, name: c.name } };
};

/**
 * The workout the client has now, with what changed in it. `opened` is the
 * workout on the card the coach opened.
 */
export function changedWorkoutLink(
  saved: {
    workoutId: string;
    workoutName: string;
    changeId?: string;
    changes: readonly ClientWorkoutChange[];
  },
  opened: string | null = null,
): ChatLink {
  return {
    kind: "workout",
    id: saved.workoutId,
    title: saved.workoutName,
    changes: saved.changes.map(changeOf),
    ...(opened && opened !== saved.workoutId ? { replaces: opened } : {}),
    ...(saved.changeId ? { changeId: saved.changeId } : {}),
  };
}

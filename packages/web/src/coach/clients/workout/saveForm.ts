import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/lib/form";
import type { ChangeScope } from "./openClientWorkout";
import type { AlsoOption } from "./model";
import type { AlsoSwap, ClientWorkoutDetail, SaveReach } from "./types";

/** PER-262: "Who gets this change?" (C13d, C13e) as a form. */
export interface SaveValues {
  reach: SaveReach;
  /** Keys of the ticked "swap it in … too" lines. */
  also: string[];
}

export const saveSchema = Type.Object({
  reach: Type.Union([
    Type.Literal("from_now_on"),
    Type.Literal("next_time"),
    Type.Literal("everyone"),
  ]),
  also: Type.Array(Type.String()),
});

export const saveResolver = schemaResolver<SaveValues>(saveSchema);

/**
 * The choices on offer, in the design's order. One that isn't available is
 * left out: with their own version, for example, "Everyone" would push this
 * client's version onto the others.
 */
export function reachOptions(reach: ClientWorkoutDetail["reach"]): SaveReach[] {
  const out: SaveReach[] = [];
  if (reach.fromNowOn.available) out.push("from_now_on");
  if (reach.nextTime.available) out.push("next_time");
  if (reach.everyone.available) out.push("everyone");
  return out;
}

export const SCOPE_OF: Record<SaveReach, ChangeScope> = {
  from_now_on: "client",
  next_time: "next",
  everyone: "everyone",
};

/** The ticked lines as the save sends them; none with "Everyone". */
export function alsoSwaps(
  v: SaveValues,
  options: readonly AlsoOption[],
): AlsoSwap[] {
  if (v.reach === "everyone") return [];
  const out = new Map<string, AlsoSwap>();
  for (const o of options) {
    if (!v.also.includes(o.key)) continue;
    const key = `${o.fromExerciseId}:${o.toExerciseId}`;
    const swap = out.get(key) ?? {
      fromExerciseId: o.fromExerciseId,
      toExerciseId: o.toExerciseId,
      workoutIds: [],
    };
    swap.workoutIds.push(o.workoutId);
    out.set(key, swap);
  }
  return [...out.values()];
}

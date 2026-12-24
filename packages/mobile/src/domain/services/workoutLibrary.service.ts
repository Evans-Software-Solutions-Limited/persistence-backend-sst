import { t } from "@persistence/i18n";
import {
  coachLabel,
  firstName,
  type MyCoach,
} from "@/domain/models/myCoaching";
import type { Workout } from "@/domain/models/workout";
import type { HomeCoachPlan } from "./homeCoach.service";
import { minutesLabel } from "./programmeOrder.service";

/**
 * Train › Library › Workouts (PER-247, canvas T4): which workouts are the
 * athlete's own and which were assigned, and the line under each. Pure.
 */

export type LibraryWorkout = { workout: Workout; detail: string };

export type WorkoutLibrary = {
  assigned: LibraryWorkout[];
  /** "from Jordan", or null unless one coach set everything assigned. */
  assignedFrom: string | null;
  mine: LibraryWorkout[];
};

/** "4 exercises · about 55 min". */
export function workoutLine(workout: Workout): string {
  const n = workout.exercises.length;
  const minutes = minutesLabel(workout.estimatedDurationMinutes);
  return [t("train:count.exercises", { count: n }), minutes]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Splits the two lists. A workout the athlete assigned to themselves is still
 * their own, so it stays in My workouts, once.
 *
 * Assigned work follows the programme's order, Next first, and names its
 * programme; anything else assigned follows, with its exercises and minutes.
 */
export function workoutLibrary(input: {
  mine: readonly Workout[];
  assigned: readonly Workout[];
  coaches: readonly Pick<MyCoach, "trainerId" | "name">[];
  plans: readonly HomeCoachPlan[];
  userId: string | null;
}): WorkoutLibrary {
  const mineIds = new Set(input.mine.map((w) => w.id));
  const isOwn = (w: Workout) =>
    mineIds.has(w.id) ||
    (input.userId !== null && w.createdBy === input.userId);
  const own = input.assigned.filter((w) => isOwn(w) && !mineIds.has(w.id));
  const assigned = input.assigned.filter((w) => !isOwn(w));

  // Where each workout comes in its programme. A dated programme has no
  // order, and its rows can't be told from a coach's single workouts.
  const place = new Map<string, { at: number; detail: string }>();
  for (const plan of input.plans) {
    plan.order.forEach((row, i) => {
      if (row.sequenceIndex === undefined || place.has(row.workoutId)) return;
      place.set(row.workoutId, {
        at: place.size,
        detail:
          i === 0
            ? t("train:workout.library.nextInProgramme", {
                name: plan.programmeName,
              })
            : plan.programmeName,
      });
    });
  }
  const at = (w: Workout) => place.get(w.id)?.at ?? place.size;

  const only = input.coaches.length === 1 ? input.coaches[0]! : null;
  const inPlan = new Set(
    input.plans.flatMap((plan) => plan.order.map((row) => row.workoutId)),
  );
  const allTheirs =
    only !== null &&
    assigned.every((w) => w.createdBy === only.trainerId || inPlan.has(w.id));

  return {
    assigned: [...assigned]
      .sort((a, b) => at(a) - at(b))
      .map((workout) => ({
        workout,
        detail: place.get(workout.id)?.detail ?? workoutLine(workout),
      })),
    assignedFrom:
      only && allTheirs && only.name.trim()
        ? t("train:workout.library.from", {
            name: coachLabel(firstName(only.name)),
          })
        : null,
    mine: [...input.mine, ...own].map((workout) => ({
      workout,
      detail: workoutLine(workout),
    })),
  };
}

/**
 * One list for quick actions: what was done most recently first. The rest
 * keep Library's order, assigned and then the person's own.
 */
export function recentFirst(
  library: Pick<WorkoutLibrary, "assigned" | "mine">,
  /** When each workout was last done, in ms. */
  lastUsed: ReadonlyMap<string, number>,
): LibraryWorkout[] {
  const at = (row: LibraryWorkout) => lastUsed.get(row.workout.id) ?? 0;
  return [...library.assigned, ...library.mine].sort((a, b) => at(b) - at(a));
}

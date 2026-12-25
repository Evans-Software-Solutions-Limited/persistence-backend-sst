/**
 * What an athlete can ask their coach about (PER-262, C15b–C15i). No I/O.
 */
import { t } from "@persistence/i18n";
import type { ChatExercise, ChatLink, ChatMessage } from "@/domain/models/chat";
import type { WorkoutSession } from "@/domain/models/session";
import type { Workout } from "@/domain/models/workout";
import type { ProgrammeOrder } from "@/domain/services/programmeOrder.service";
import { sessionDisplayName } from "@/domain/services/sessionService";
import { sessionTotals } from "@/domain/services/youPage";

/** Finished workouts offered under "Finished", newest first. */
export const MAX_FINISHED = 10;

/** A workout this coach gave the athlete. */
export type CoachWorkout = {
  id: string;
  name: string;
  /** The programme it's in; null for one given on its own. */
  programme: string | null;
};

/**
 * The coach's workouts, once each, the next one first. Only a programme in
 * order says which rows are its own; a dated one's sit with single workouts.
 */
export function coachWorkouts(
  order: ProgrammeOrder,
  programme: string | null,
): CoachWorkout[] {
  const seen = new Set<string>();
  const rows = [
    ...order.inOrder.map((row) => ({ row, programme })),
    ...order.others.map((row) => ({ row, programme: null })),
  ];
  return rows.flatMap(({ row, programme: from }) => {
    if (seen.has(row.workoutId)) return [];
    seen.add(row.workoutId);
    return [
      {
        id: row.workoutId,
        name: row.name?.trim() || t("together:chat.kind.workout"),
        programme: from,
      },
    ];
  });
}

/**
 * The version of a chat workout the athlete has now. A coach's change can give
 * them their own copy, and the workout they asked about no longer opens. The
 * newest of the plan and the coach's last reply about it says which one it is;
 * a plan with neither id is matched by name, because a copy keeps it.
 */
export function currentWorkoutId(
  link: ChatLink,
  coachId: string,
  messages: readonly ChatMessage[],
  plan: { workouts: readonly CoachWorkout[]; readAt: string | null },
): string {
  let reply: { id: string; at: string } | null = null;
  for (const m of messages) {
    if (m.userId !== coachId || (reply && m.createdAt < reply.at)) continue;
    for (const a of m.attachments) {
      if (
        a.type === "link" &&
        a.link.kind === "workout" &&
        a.link.changes &&
        a.link.title === link.title
      )
        reply = { id: a.link.id, at: m.createdAt };
    }
  }
  const id = reply?.id ?? link.id;
  const planIsNewer =
    !reply ||
    (plan.readAt !== null && Date.parse(plan.readAt) > Date.parse(reply.at));
  if (!planIsNewer || plan.workouts.some((w) => w.id === id)) return id;
  return plan.workouts.find((w) => w.name === link.title)?.id ?? id;
}

/** A finished workout ready to share. */
export type FinishedWorkout = {
  id: string;
  name: string;
  workoutId: string | null;
  completedAt: string;
  minutes: number;
  sets: number;
  exercises: ChatExercise[];
};

/**
 * The newest finished workouts. One still waiting to reach the server
 * (`local-…`) is left out: the coach couldn't open it.
 */
export function finishedWorkouts(
  sessions: readonly WorkoutSession[],
): FinishedWorkout[] {
  return sessions
    .filter((s) => s.completedAt && !s.id.startsWith("local-"))
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))
    .slice(0, MAX_FINISHED)
    .map((s) => {
      const totals = sessionTotals(s);
      return {
        id: s.id,
        name: sessionDisplayName(s.name),
        workoutId: s.workoutId,
        completedAt: s.completedAt!,
        minutes: Math.round(totals.durationSeconds / 60),
        sets: totals.sets,
        exercises: uniqueExercises(
          [...s.exercises]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((e) => ({ id: e.exerciseId, name: e.exerciseName })),
        ),
      };
    });
}

/** A workout's exercises, in order. */
export function workoutExercises(workout: Workout | null): ChatExercise[] {
  return uniqueExercises(
    [...(workout?.exercises ?? [])]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => ({ id: e.exerciseId, name: e.exercise?.name })),
  );
}

function uniqueExercises(
  list: readonly { id: string; name: string | null | undefined }[],
): ChatExercise[] {
  const seen = new Set<string>();
  return list.flatMap((e) => {
    const name = e.name?.trim();
    if (!name || seen.has(e.id)) return [];
    seen.add(e.id);
    return [{ id: e.id, name }];
  });
}

export function workoutLink(
  w: CoachWorkout,
  exercise: ChatExercise | null,
): ChatLink {
  return {
    kind: "workout",
    id: w.id,
    title: w.name,
    ...(w.programme ? { programme: w.programme } : {}),
    ...(exercise ? { exercise } : {}),
  };
}

export function finishedLink(
  w: FinishedWorkout,
  exercise: ChatExercise | null,
): ChatLink {
  return {
    kind: "finished_workout",
    id: w.id,
    title: w.name,
    ...(exercise ? { exercise } : {}),
    finished: {
      workoutId: w.workoutId,
      completedAt: w.completedAt,
      minutes: w.minutes,
      sets: w.sets,
    },
  };
}

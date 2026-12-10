import type { ProgramDetail } from "@/domain/models/program";
import type {
  CreateWorkoutInput,
  SetTarget,
  Workout,
  WorkoutExercise,
  WorkoutExerciseInput,
} from "@/domain/models/workout";
import { clientAssignment } from "@/domain/services/coachClientProgrammes.service";
import {
  deriveFromSetRanges,
  rangeOfTarget,
  setRangesOf,
  setTargetLabels,
  toSetTargets,
} from "@/domain/services/setTargets.service";

/**
 * PER-214 (canvas K3b, C5d, C5e): the coach's Next session hero on the
 * client's Training tab and the Quick edit of that workout.
 *
 * No dates (product rule, 17–18 Nov; Brad, 3 Dec): the canvas's "Thu 07:00"
 * and "Thu 30 Oct" read as programme order instead ("Next", "Workout 22 of
 * 48"). Next is the client's lowest open workout in a `sequence` programme
 * (PER-112), as the programme detail already reports it (PER-152).
 *
 * Quick edit reuses the existing endpoints:
 * - "This session only": the edited workout is saved as a new workout the
 *   coach owns (hidden from their Library), and Next is swapped onto it
 *   (`PATCH …/workout-assignments/:id`).
 * - "Rest of Sam's programme": the same copy, then every open workout of
 *   this client's programme on that workout moves to it
 *   (`PATCH …/program-assignments/:id/workouts`, PER-214).
 * - "The programme in your Library": the programme's own workout is edited
 *   (`PATCH /workouts/:id`), so every client on it gets the change.
 */

/** Where the client is up to in one of this coach's programmes. */
export type NextSession = {
  programmeId: string;
  programmeName: string;
  /** The client's programme assignment (`program_assignments.id`). */
  programmeAssignmentId: string;
  /** Next's own row (`workout_assignments.id`). */
  nextAssignmentId: string;
  /** The workout Next uses now (a client-only copy after a Quick edit). */
  workoutId: string;
  workoutName: string;
  /**
   * Whether Next still uses one of the programme's own workouts (not a
   * client-only copy). Read from the programme's list as a whole, never from
   * the slot at Next's number today: the list can change after the client's
   * workouts were made (PER-214 review).
   */
  onProgrammeWorkout: boolean;
  /** 1-based position of Next in programme order. */
  number: number;
  /** Workouts in all; null for an ongoing programme. */
  of: number | null;
  week: number;
  weeksOf: number | null;
  /** Clients on this programme now (the Library option's reach). */
  activeClients: number;
};

/**
 * The client's Next: the first programme (in the coach's list order) run in
 * programme order that still has an open workout. Dated (1.2.0) programmes
 * have no Next and never show the hero.
 */
export function nextSession(
  details: readonly ProgramDetail[],
  clientId: string,
): NextSession | null {
  for (const d of details) {
    const a = clientAssignment(d, clientId);
    if (!a || a.scheduleMode !== "sequence" || !a.next || !a.nextAssignmentId)
      continue;
    const nextWorkoutId = a.next.workoutId;
    const week = a.weekOfProgramme ?? {
      week: a.currentWeek,
      of: d.durationWeeks,
    };
    return {
      programmeId: d.id,
      programmeName: d.name,
      programmeAssignmentId: a.id,
      nextAssignmentId: a.nextAssignmentId,
      workoutId: a.next.workoutId,
      workoutName: a.next.workoutName,
      onProgrammeWorkout: d.workouts.some((w) => w.workoutId === nextWorkoutId),
      number: a.next.number,
      of: a.next.of,
      week: week.week,
      weeksOf: week.of,
      activeClients: d.activeClientCount,
    };
  }
  return null;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "Lean bulk · week 6 · 7 exercises" (K3b); no count until it's read. */
export function heroLine(
  next: Pick<NextSession, "programmeName" | "week">,
  exerciseCount: number | null,
): string {
  const parts = [next.programmeName, `week ${next.week}`];
  if (exerciseCount !== null)
    parts.push(plural(exerciseCount, "exercise", "exercises"));
  return parts.join(" · ");
}

/** "Lean bulk · week 6 · 7 exercises · ~55 min" (C5d). */
export function quickEditLine(
  next: Pick<NextSession, "programmeName" | "week">,
  workout: Pick<Workout, "exercises" | "estimatedDurationMinutes">,
): string {
  const line = heroLine(next, workout.exercises.length);
  return workout.estimatedDurationMinutes > 0
    ? `${line} · ~${workout.estimatedDurationMinutes} min`
    : line;
}

/** First name for the copy ("Rest of Sam's programme"), else "the client". */
export function firstName(name: string | null | undefined): string | null {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first ? first : null;
}

/** 150 → "2:30". */
export function restLabel(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const MAX_SETS = 20;
const MAX_REPS = 100;

/** Reps per set as the coach edits them (one number per set). */
export function setReps(
  we: Pick<
    WorkoutExercise,
    "setTargets" | "targetSets" | "targetRepsMin" | "targetRepsMax"
  >,
): number[] {
  if (we.setTargets && we.setTargets.length > 0)
    return we.setTargets.map((s) => s.reps);
  const sets = Math.min(Math.max(we.targetSets ?? 1, 1), MAX_SETS);
  return Array.from({ length: sets }, () => Math.max(we.targetRepsMin, 1));
}

/**
 * "4 sets · 8, 6, 6, 5 reps · 2:30 rest" (C5d). An old range with no
 * per-set reps reads "3 sets · 8–12 reps"; a timed one "3 sets · 45s".
 */
export function setsLine(
  we: Pick<
    WorkoutExercise,
    | "setTargets"
    | "targetSets"
    | "targetRepsMin"
    | "targetRepsMax"
    | "targetDurationSeconds"
    | "restSeconds"
  >,
): string {
  const reps = setReps(we);
  const sets = plural(reps.length, "set", "sets");
  let what: string;
  if (we.targetDurationSeconds && !(we.setTargets && we.setTargets.length)) {
    what = `${we.targetDurationSeconds}s`;
  } else if (
    !(we.setTargets && we.setTargets.length) &&
    we.targetRepsMin !== we.targetRepsMax
  ) {
    what = `${we.targetRepsMin}–${we.targetRepsMax} reps`;
  } else {
    // Per-set ranges read "8–10, 10–12, 12 reps".
    what = `${(setTargetLabels(we) ?? reps.map(String)).join(", ")} reps`;
  }
  const rest = we.restSeconds ? ` · ${restLabel(we.restSeconds)} rest` : "";
  return `${sets} · ${what}${rest}`;
}

/** One reps stepper press, kept to the server's 1–100. */
export function stepReps(reps: number, delta: number): number {
  return Math.min(Math.max(reps + delta, 1), MAX_REPS);
}

/** "Add set": repeats the last set's reps, up to 20 sets. */
export function addSet(reps: readonly number[]): number[] {
  if (reps.length >= MAX_SETS) return [...reps];
  return [...reps, reps[reps.length - 1] ?? 10];
}

/** "Same reps for all": every set takes set 1's reps. */
export function sameRepsForAll(reps: readonly number[]): number[] {
  return reps.map(() => reps[0] ?? 10);
}

/** A workout exercise as the create/update body sends it, unchanged. */
export function toExerciseInput(we: WorkoutExercise): WorkoutExerciseInput {
  return {
    exerciseId: we.exerciseId,
    sortOrder: we.sortOrder,
    supersetGroup: we.supersetGroup,
    targetSets: we.targetSets,
    targetRepsMin: we.targetRepsMin,
    targetRepsMax: we.targetRepsMax,
    targetDurationSeconds: we.targetDurationSeconds,
    restSeconds: we.restSeconds,
    notes: we.notes,
    // Ranges ("8–10") ride along unchanged (`repsMax` always sent).
    ...(we.setTargets && we.setTargets.length > 0
      ? { setTargets: toSetTargets(we.setTargets.map(rangeOfTarget)) }
      : {}),
  };
}

/**
 * The edited exercise's per-set targets. Quick edit steps exact reps; a set
 * whose reps the coach left alone keeps its range ("8–10" stays 8–10 when
 * only another set or the rest changed), as long as it is still the same
 * exercise.
 */
function editedSetTargets(
  original: WorkoutExercise | undefined,
  edit: ExerciseEdit,
): SetTarget[] {
  const kept =
    original && original.exerciseId === edit.exerciseId
      ? (setRangesOf(original) ?? [])
      : [];
  return toSetTargets(
    edit.reps.map((reps, i) => {
      const before = kept[i];
      return before && before.min === reps ? before : { min: reps, max: reps };
    }),
  );
}

/** One Quick edit change: an exercise's reps per set, or its swap. */
export type ExerciseEdit = {
  /** Index into the workout's exercises; null adds a new one at the end. */
  index: number | null;
  exerciseId: string;
  reps: number[];
};

/** Reps for a newly added exercise (three sets of ten). */
export const NEW_EXERCISE_REPS = [10, 10, 10];

/** The workout's full exercise list with one change made. */
export function editedExercises(
  workout: Pick<Workout, "exercises">,
  edit: ExerciseEdit,
): WorkoutExerciseInput[] {
  const ordered = [...workout.exercises].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const setTargets = editedSetTargets(
    edit.index === null ? undefined : ordered[edit.index],
    edit,
  );
  const prescribed = {
    ...deriveFromSetRanges(setTargets.map(rangeOfTarget)),
    setTargets,
  };
  const out = ordered.map((we, i) =>
    i === edit.index
      ? {
          ...toExerciseInput(we),
          exerciseId: edit.exerciseId,
          // Reps replace a timed prescription.
          targetDurationSeconds: null,
          ...prescribed,
        }
      : toExerciseInput(we),
  );
  if (edit.index === null) {
    const last = ordered[ordered.length - 1];
    out.push({
      exerciseId: edit.exerciseId,
      sortOrder: last ? last.sortOrder + 1 : 0,
      supersetGroup: null,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
      ...prescribed,
    });
  }
  return out;
}

/**
 * The body for the client-only copy: the same workout with the change,
 * private and kept out of the coach's own Library. The duration is left
 * for the server to work out from the new plan.
 */
export function copyInput(
  workout: Pick<Workout, "name" | "description">,
  exercises: WorkoutExerciseInput[],
): CreateWorkoutInput {
  return {
    name: workout.name,
    description: workout.description,
    visibility: "private",
    showInOwnerLibrary: false,
    exercises,
  };
}

/** How far a Quick edit goes (C5e "Apply to"). */
export type ApplyScope = "session" | "rest" | "library";

export type ApplyOption = {
  scope: ApplyScope;
  title: string;
  detail: string;
  /** False when this option can't be used (shown dimmed). */
  enabled: boolean;
};

/**
 * The three C5e options. The Library option needs Next to still be on the
 * programme's own workout: after a client-only edit it can't be changed
 * from here without overwriting the programme with the client's version.
 */
export function applyOptions(
  next: NextSession,
  clientName: string | null,
): ApplyOption[] {
  const who = firstName(clientName);
  const position =
    next.of !== null
      ? `Workout ${next.number} of ${next.of}`
      : `Workout ${next.number}`;
  const weeks =
    next.weeksOf === null
      ? `From week ${next.week}`
      : next.weeksOf > next.week
        ? `Weeks ${next.week}–${next.weeksOf}`
        : `Week ${next.week}`;
  const libraryReady = next.onProgrammeWorkout;
  return [
    {
      scope: "session",
      title: "This session only",
      detail: position,
      enabled: true,
    },
    {
      scope: "rest",
      title: who ? `Rest of ${who}’s programme` : "Rest of their programme",
      detail: `${weeks} · ${who ?? "This client"} only`,
      enabled: true,
    },
    {
      scope: "library",
      title: "The programme in your Library",
      detail: libraryReady
        ? `${plural(next.activeClients, "client uses", "clients use")} it · they get it from their next workout`
        : `${who ?? "This client"} has their own version of this workout`,
      enabled: libraryReady,
    },
  ];
}

/**
 * What a "Rest of the programme" save left alone, said plainly rather than
 * as a full success; null when it all applied. Two things are kept:
 * - Next, when the client has already started it (the server never changes
 *   a started workout).
 * - Later sessions on a different version of this workout (an earlier edit,
 *   a one-off, a swap): the copy was built from Next's version, so the
 *   server never overwrites them.
 */
export function restNotice(
  clientName: string | null,
  kept: { nextKept: boolean; keptDifferent: number },
): string | null {
  const who = firstName(clientName);
  const programme = who ? `${who}’s programme` : "their programme";
  const n = kept.keptDifferent;
  const later =
    n === 1
      ? "1 later session uses a different version"
      : `${n} later sessions use a different version`;
  if (kept.nextKept && n > 0)
    return `Saved for the rest of ${programme}. ${who ?? "They"} ${who ? "has" : "have"} already started this session, so it keeps its current version, and ${later}, so ${n === 1 ? "it wasn't" : "they weren't"} changed.`;
  if (kept.nextKept)
    return who
      ? `Saved for the rest of ${programme}. ${who} has already started this session, so it keeps its current version.`
      : `Saved for the rest of ${programme}. They've already started this session, so it keeps its current version.`;
  if (n > 0)
    return `Saved. ${n === 1 ? "1 later session" : `${n} later sessions`} in ${programme} ${n === 1 ? "uses" : "use"} a different version, so ${n === 1 ? "it wasn't" : "they weren't"} changed.`;
  return null;
}

/**
 * The code a failed save is described by: the server's domain code first,
 * then a 403 (not the coach's own workout), then the transport code.
 */
export function quickEditErrorCode(error: {
  programCode?: string;
  status?: number;
  code: string;
}): string {
  if (error.programCode) return error.programCode;
  if (error.status === 403) return "forbidden";
  return error.code;
}

/** A Quick edit failure as one line in the sheet. */
export function quickEditErrorCopy(code: string | undefined): string {
  switch (code) {
    case "not_swappable":
      return "This workout has already started, so it can't be changed.";
    case "nothing_to_swap":
      return "Nothing was changed: no later sessions in the programme use this version of the workout.";
    case "not_found":
      return "This workout or programme is no longer assigned.";
    case "not_your_client":
      return "You can only change workouts for your active clients.";
    case "invalid_workout":
      return "You can only change your own workouts.";
    case "forbidden":
      return "You can only change your own workouts in the Library.";
    case "network":
    case "timeout":
      return "You're offline. Connect to save the change.";
    default:
      return "Couldn't save the change. Please try again.";
  }
}

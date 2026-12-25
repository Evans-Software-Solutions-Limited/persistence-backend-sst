import { t } from "@persistence/i18n";
import type { ProgramDetail } from "@/domain/models/program";
import type {
  WorkoutExercise,
  WorkoutExerciseInput,
} from "@/domain/models/workout";
import { clientAssignment } from "@/domain/services/coachClientProgrammes.service";
import {
  rangeOfTarget,
  toSetTargets,
} from "@/domain/services/setTargets.service";

/**
 * PER-214 (canvas K3b): the coach's Next session hero on the client's Training
 * tab, and small pieces the workout screen shares (PER-262).
 *
 * No dates (product rule, 17–18 Nov; Brad, 3 Dec): the canvas's "Thu 07:00"
 * reads as programme order instead. Next is the client's lowest open workout
 * in a `sequence` programme (PER-112), as the programme detail already reports
 * it (PER-152).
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

/** "Lean bulk · week 6 · 7 exercises", without the parts that aren't known. */
export function workoutLine(
  programmeName: string | null,
  week: number | null,
  exerciseCount: number | null,
): string {
  return [
    programmeName,
    programmeName && week !== null ? t("coach:words.week", { week }) : null,
    exerciseCount !== null
      ? t("coach:words.exercises", { count: exerciseCount })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The Next hero's line (K3b); no count until it's read. */
export function heroLine(
  next: Pick<NextSession, "programmeName" | "week">,
  exerciseCount: number | null,
): string {
  return workoutLine(next.programmeName, next.week, exerciseCount);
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

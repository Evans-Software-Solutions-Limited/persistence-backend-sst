/**
 * Add-exercise command — appends an exercise to the active session (M3).
 *
 * Used by Quick Start (+ Add exercise) and mid-session add. Persists
 * via the full-upsert `cacheActiveSession`.
 *
 * Spec: specs/05-active-session/requirements.md STORY-009
 *       specs/milestones/M3-active-session/EXECUTION_PLAN.md § 2 Commit 4
 */

import { t } from "@persistence/i18n";
import {
  addExerciseToSession,
  type IdFactory,
} from "@/domain/services/sessionService";
import type { Exercise } from "@/domain/models/exercise";
import type { WorkoutSession } from "@/domain/models/session";
import type { StoragePort } from "@/domain/ports/storage.port";
import { fail, ok, type Result } from "@/shared/errors";
import type { SessionNotFoundError } from "./log-set.command";

export type AddExerciseCommandDeps = {
  storage: StoragePort;
  generateId: IdFactory;
  userId: string;
};

export type AddExerciseInput = {
  exercise: Exercise;
  /**
   * When set, the new exercise is appended into this superset group
   * (legacy "Add Exercise to Superset" flow). Omit / null for a plain
   * mid-session add.
   */
  supersetGroup?: number | null;
};

export function addExerciseCommand(
  deps: AddExerciseCommandDeps,
  input: AddExerciseInput,
): Result<WorkoutSession, SessionNotFoundError> {
  const session = deps.storage.getActiveSession(deps.userId);
  if (!session) {
    return fail({
      kind: "session_not_found",
      code: "SESSION_NOT_FOUND",
      message: t("train:sessionErrors.addExercise"),
    });
  }

  const updated = addExerciseToSession(
    session,
    input.exercise,
    deps.generateId,
    { supersetGroup: input.supersetGroup ?? null },
  );

  deps.storage.cacheActiveSession(deps.userId, updated);
  deps.storage.invalidateDashboard(deps.userId);

  return ok(updated);
}

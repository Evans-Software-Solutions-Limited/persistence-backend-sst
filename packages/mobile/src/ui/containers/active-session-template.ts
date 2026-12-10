/**
 * Pure helpers for threading workout-template metadata through the
 * active-session presenter. Pulled out of `ActiveSessionContainer.tsx`
 * so the with-template / no-template / null-field branches can be
 * unit-tested in isolation without rendering the modal stack.
 *
 * Spec: specs/05-active-session/requirements.md STORY-002 / STORY-003
 */

import type { Workout } from "@/domain/models/workout";
import type { SessionExercise } from "@/domain/models/session";
import type { SessionExerciseTemplate } from "@/ui/presenters/ActiveSessionPresenter";
import { setTargetLabels } from "@/domain/services/setTargets.service";

export type BuildTemplateMapInput = {
  sessionExercises: readonly SessionExercise[];
  workout: Workout | null | undefined;
  defaultRestSeconds: number;
  categoryByExerciseId?: ReadonlyMap<string, string>;
};

/**
 * Build a per-session-exercise template map from the workout-template
 * lookup. Quick-Start sessions land outside the workout — every
 * exercise gets `{ restSeconds: defaultRestSeconds }`. When a template
 * is found, all of its nullable fields coerce `null → undefined` to
 * keep the presenter prop type clean.
 */
export function buildTemplateMap({
  sessionExercises,
  workout,
  defaultRestSeconds,
  categoryByExerciseId,
}: BuildTemplateMapInput): Record<string, SessionExerciseTemplate> {
  const map: Record<string, SessionExerciseTemplate> = {};
  const templateExercises = workout?.exercises ?? [];
  for (const ex of sessionExercises) {
    const template = templateExercises.find(
      (we) => we.exerciseId === ex.exerciseId,
    );
    map[ex.id] = template
      ? {
          imageUrl: template.exercise?.thumbnailUrl ?? undefined,
          category:
            ex.category ??
            template.exercise?.category ??
            categoryByExerciseId?.get(ex.exerciseId),
          targetSets: template.targetSets ?? undefined,
          targetRepsMin: template.targetRepsMin,
          targetRepsMax: template.targetRepsMax,
          // Per-set reps or ranges ("8–10"); none = the old range above.
          ...withSetLabels(setTargetLabels(template)),
          targetDurationSeconds: template.targetDurationSeconds ?? undefined,
          restSeconds: template.restSeconds ?? defaultRestSeconds,
        }
      : {
          category: ex.category ?? categoryByExerciseId?.get(ex.exerciseId),
          restSeconds: defaultRestSeconds,
        };
  }
  return map;
}

function withSetLabels(
  labels: string[] | null,
): Pick<SessionExerciseTemplate, "targetSetReps"> {
  return labels ? { targetSetReps: labels } : {};
}

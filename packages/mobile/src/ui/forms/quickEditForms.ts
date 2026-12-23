import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaAccepts, schemaResolver } from "@/shared/form";
import type { ApplyScope } from "@/domain/services/coachQuickEdit.service";

/**
 * PER-214 (C5e): one Quick edit change as a react-hook-form (Brad's hard
 * rule: every form). The exercise (after any swap), its reps per set and how
 * far the change goes. The rules are the workout API's: 1–20 sets of 1–100
 * reps. The server keeps the final say; its refusals show as one line.
 */

export type QuickEditValues = {
  exerciseId: string;
  exerciseName: string;
  reps: number[];
  scope: ApplyScope;
};

const pickExercise = () => t("coach:quickEdit.pickExercise");
const repsRange = () => t("coach:quickEdit.repsRange");
const setsRange = () => t("coach:quickEdit.setsRange");

export const quickEditSchema = Type.Object({
  exerciseId: Type.String({ minLength: 1, errorMessage: pickExercise }),
  exerciseName: Type.String(),
  reps: Type.Array(
    Type.Integer({ minimum: 1, maximum: 100, errorMessage: repsRange }),
    { minItems: 1, maxItems: 20, errorMessage: setsRange },
  ),
  scope: Type.Union([
    Type.Literal("session"),
    Type.Literal("rest"),
    Type.Literal("library"),
  ]),
});

export const quickEditResolver =
  schemaResolver<QuickEditValues>(quickEditSchema);

/** True while the values would pass the resolver (Save is enabled). */
export function quickEditAccepts(values: QuickEditValues): boolean {
  return schemaAccepts(quickEditSchema, values);
}

/** The canvas's default: the rest of the client's programme. */
export const DEFAULT_SCOPE: ApplyScope = "rest";

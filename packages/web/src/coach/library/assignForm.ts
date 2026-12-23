import { FORM_SCHEDULE_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/lib/form";

/**
 * The Assign dialogs (C12d, and one workout from Workouts) on
 * react-hook-form with TypeBox (PER-152). The server checks each client's
 * relationship and the programme; its refusals show per client (S10).
 */

export const pickClientsMessage = () => t("webCoachTools:assign.pickClients");
export const pickClientMessage = () => t("webCoachTools:assign.pickClient");

export interface AssignProgrammeValues {
  clientIds: string[];
  showInPlan: boolean;
  showInLibrary: boolean;
}

export const assignProgrammeResolver = schemaResolver<AssignProgrammeValues>(
  Type.Object({
    clientIds: Type.Array(Type.String(), {
      minItems: 1,
      maxItems: FORM_SCHEDULE_LIMITS.maxSelectedClients,
      errorMessage: pickClientsMessage,
    }),
    showInPlan: Type.Boolean(),
    showInLibrary: Type.Boolean(),
  }),
);

export interface AssignWorkoutValues {
  clientId: string;
}

export const assignWorkoutResolver = schemaResolver<AssignWorkoutValues>(
  Type.Object({
    clientId: Type.String({ minLength: 1, errorMessage: pickClientMessage }),
  }),
);

/** The iPhone Assign programme sheet's copy for each refusal (S10). */
export function assignProgrammeError(code: string | null): string {
  switch (code) {
    case "already_assigned":
      return t("webCoachTools:assign.alreadyAssigned");
    case "PROGRAM_EMPTY":
      return t("webCoachTools:assign.programmeEmpty");
    case "not_your_client":
      return t("webCoachTools:assign.programmesActiveOnly");
    case "not_found":
      return t("webCoachTools:assign.programmeGone");
    default:
      return t("webCoachTools:assign.programmeFailed");
  }
}

/** The iPhone Assign workout sheet's copy for each refusal. */
export function assignWorkoutError(code: string | null): string {
  switch (code) {
    case "invalid_workout":
      return t("webCoachTools:assign.workoutNotYours");
    case "not_your_client":
      return t("webCoachTools:assign.workoutsActiveOnly");
    default:
      return t("webCoachTools:assign.workoutFailed");
  }
}

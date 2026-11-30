import { FORM_SCHEDULE_LIMITS } from "@persistence/form-limits";
import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/lib/form";

/**
 * The Assign dialogs (C12d, and one workout from Workouts) on
 * react-hook-form with TypeBox (PER-152). The server checks each client's
 * relationship and the programme; its refusals show per client (S10).
 */

export const PICK_CLIENTS = "Pick at least one client.";
export const PICK_CLIENT = "Pick a client.";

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
      errorMessage: PICK_CLIENTS,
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
    clientId: Type.String({ minLength: 1, errorMessage: PICK_CLIENT }),
  }),
);

/** The iPhone Assign programme sheet's copy for each refusal (S10). */
export function assignProgrammeError(code: string | null): string {
  switch (code) {
    case "already_assigned":
      return "This client already has this programme active.";
    case "PROGRAM_EMPTY":
      return "Add workouts to this programme before assigning it.";
    case "not_your_client":
      return "You can only assign programmes to your active clients.";
    case "not_found":
      return "This programme no longer exists.";
    default:
      return "Couldn't assign the programme. Please try again.";
  }
}

/** The iPhone Assign workout sheet's copy for each refusal. */
export function assignWorkoutError(code: string | null): string {
  switch (code) {
    case "invalid_workout":
      return "That workout must be your own or a public one.";
    case "not_your_client":
      return "You can only assign workouts to your active clients.";
    default:
      return "Couldn't assign the workout. Please try again.";
  }
}

import { Type } from "@sinclair/typebox";
import { schemaAccepts, schemaResolver } from "@/shared/form";

/**
 * PER-140: the iPhone Assign programme sheet (C2d) as a react-hook-form.
 * There's no start date (Brad, 29 Nov on PER-152): every assignment runs in
 * programme order with Next (`sequence` mode, PER-112). The server keeps the
 * final say; its refusals show as one line under the form.
 *
 * `target` is who gets it: a client id, or {@link ME} for the coach's own
 * training ("Me" is listed first).
 */

export const ME = "me";

export const PICK_WHO = "Pick who to assign it to.";
export const PICK_PROGRAMME = "Pick a programme.";

export interface AssignProgramValues {
  target: string;
  programId: string;
  showInPlan: boolean;
  showInLibrary: boolean;
}

export const assignProgramSchema = Type.Object({
  target: Type.String({ minLength: 1, errorMessage: PICK_WHO }),
  programId: Type.String({ minLength: 1, errorMessage: PICK_PROGRAMME }),
  showInPlan: Type.Boolean(),
  showInLibrary: Type.Boolean(),
});

export const assignProgramResolver =
  schemaResolver<AssignProgramValues>(assignProgramSchema);

/** True while the values would pass the resolver (Assign is enabled). */
export function assignProgramAccepts(values: AssignProgramValues): boolean {
  return schemaAccepts(assignProgramSchema, values);
}

/**
 * The line under the switches, in the web C12d wording: no start date, the
 * programme starts at workout 1 and Next moves on each time one is done.
 */
export function startsInOrderLine(who: string | null): string {
  const tail =
    "does them in order. Next moves on each time they finish one. No start date.";
  if (who === ME) {
    return "You start at workout 1 and do them in order. Next moves on each time you finish one. No start date.";
  }
  if (who) return `${who} starts at workout 1 and ${tail}`;
  return `They start at workout 1 and do them in order. Next moves on each time they finish one. No start date.`;
}

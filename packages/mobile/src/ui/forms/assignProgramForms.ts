import { Type } from "@sinclair/typebox";
import { schemaAccepts, schemaResolver } from "@/shared/form";
import type { TrainerClient } from "@/domain/models/trainerClient";

/**
 * PER-140 / PER-196: the iPhone Assign programme sheet (C2d) as a
 * react-hook-form. There's no start date (Brad, 29 Nov on PER-152): every
 * assignment runs in programme order with Next (`sequence` mode, PER-112).
 * The server keeps the final say; its refusals show per person.
 *
 * `targets` is who gets it (PER-196: several at once): client ids, and/or
 * {@link ME} for the coach's own training ("Me" is listed first).
 */

export const ME = "me";

export const PICK_WHO = "Pick who to assign it to.";
export const PICK_PROGRAMME = "Pick a programme.";

export interface AssignProgramValues {
  targets: string[];
  programId: string;
  showInPlan: boolean;
  showInLibrary: boolean;
}

export const assignProgramSchema = Type.Object({
  targets: Type.Array(Type.String({ minLength: 1 }), {
    minItems: 1,
    errorMessage: PICK_WHO,
  }),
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

// ── PER-196: several people at once, with search and filters (C2d) ──────────

/**
 * The C2d filter chips. "Ending soon" is left out on purpose: it is worked out
 * from programme end dates, and assigned programme work shows no dates (Brad,
 * 3 Dec, rule 2). Programme order with Next has no end date to count down to.
 */
export type AssignClientFilter = "all" | "noProgramme";

/** Who a client is on the list: their live programme, or "No programme". */
export function assignClientLine(client: TrainerClient): string {
  return client.programLabel ? `On ${client.programLabel}` : "No programme";
}

/** How many clients each chip would show (before the search). */
export function assignFilterCounts(
  clients: readonly TrainerClient[],
): Record<AssignClientFilter, number> {
  return {
    all: clients.length,
    noProgramme: clients.filter((c) => !c.programLabel).length,
  };
}

/** The clients the list shows for this search and chip. */
export function filterAssignClients(
  clients: readonly TrainerClient[],
  query: string,
  filter: AssignClientFilter,
): TrainerClient[] {
  const q = query.trim().toLocaleLowerCase();
  return clients.filter(
    (c) =>
      (filter === "all" || !c.programLabel) &&
      (q === "" || c.name.toLocaleLowerCase().includes(q)),
  );
}

/** "you", "Tom", "you and Tom", "you, Tom and Sam". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The C2d button: "Assign to you and Tom". Up to three names are spelled
 * out; past that it counts ("Assign to you and 4 clients"). `nameOf` gives a
 * client's first name. With nobody picked it reads "Assign programme".
 */
export function assignButtonLabel(
  targets: readonly string[],
  nameOf: (clientId: string) => string,
): string {
  if (targets.length === 0) return "Assign programme";
  const me = targets.includes(ME);
  const clients = targets.filter((t) => t !== ME);
  if (targets.length <= 3) {
    return `Assign to ${joinNames([...(me ? ["you"] : []), ...clients.map(nameOf)])}`;
  }
  const count = `${clients.length} clients`;
  return me ? `Assign to you and ${count}` : `Assign to ${count}`;
}

/** One person's result from an assign run. */
export type AssignRunOutcome = {
  target: string;
  kind: "assigned" | "queued" | "failed";
};

/**
 * The line above the button after an assign run, so a partial result is
 * never hidden: who got it, who is waiting to send, who didn't get it (each
 * refused row also says why). Empty before a run.
 */
export function assignSummary(
  outcomes: readonly AssignRunOutcome[],
  nameOf: (clientId: string) => string,
): string {
  const names = (kind: AssignRunOutcome["kind"]) =>
    joinNames(
      outcomes
        .filter((o) => o.kind === kind)
        .map((o) => (o.target === ME ? "you" : nameOf(o.target))),
    );
  const parts: string[] = [];
  const assigned = names("assigned");
  const queued = names("queued");
  const failed = names("failed");
  if (assigned) parts.push(`Assigned to ${assigned}.`);
  if (queued) {
    parts.push(
      `Waiting to send to ${queued}: it assigns when you're back online.`,
    );
  }
  if (failed) parts.push(`Couldn't assign to ${failed}.`);
  return parts.join(" ");
}

/**
 * Scope a run to the coach's own ACTIVE clients (and Me): anyone ticked who
 * isn't an active client any more (the roster refreshed under the sheet) is
 * kept back and reported, never sent. The server checks each one again.
 */
export function scopeAssignTargets(
  targets: readonly string[],
  isActiveClient: (clientId: string) => boolean,
): { send: string[]; refused: string[] } {
  const send: string[] = [];
  const refused: string[] = [];
  for (const t of targets) {
    (t === ME || isActiveClient(t) ? send : refused).push(t);
  }
  return { send, refused };
}

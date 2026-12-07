import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";

/**
 * PER-196 (C2d): the offline side of assigning one programme to several
 * people at once ("Assign to you and Tom").
 *
 * Every person is ONE queue row with its OWN `Idempotency-Key` (the queue
 * stamps a fresh key per row), so each assignment sends, retries and fails on
 * its own: one client's refusal never holds back or hides another's.
 *
 * Endpoints are the existing single-assign routes, unchanged:
 *   - a client: `POST /trainers/me/programs/:id/assign` (the server checks the
 *     coach has an ACTIVE relationship with that client, per call);
 *   - "Me": `POST /users/me/program-assignments`.
 * Neither sends a start date: the programme runs in order with Next.
 *
 * Replay safety: a programme can be live only once per person (the
 * `program_assignments_live_uq` index), so a replay can never make a second
 * assignment. A replay after an ambiguous failure (the first attempt timed out
 * after the server saved it) is answered 409 `already_assigned`; that is the
 * state the coach asked for, so the drain resolves it instead of failing it
 * ({@link isSettledProgramAssignRefusal}).
 */

export const PROGRAM_ASSIGN_ENTITY = "coach_program_assign";

/** Who a programme goes to: a client id, or "me" for the coach. */
export const ASSIGN_TO_ME = "me";

export type QueueProgramAssignInput = {
  programId: string;
  target: string;
  showInPlan: boolean;
  showInLibrary: boolean;
};

function entityIdFor(coachId: string, programId: string, target: string) {
  return `${coachId}:${programId}:${target}`;
}

/** The request one assignment sends: the existing single-assign routes. */
export function programAssignRequest(input: QueueProgramAssignInput): {
  endpoint: string;
  payload: Record<string, unknown>;
} {
  if (input.target === ASSIGN_TO_ME) {
    return {
      endpoint: "/users/me/program-assignments",
      payload: {
        programId: input.programId,
        showInPlan: input.showInPlan,
        showInLibrary: input.showInLibrary,
      },
    };
  }
  return {
    endpoint: `/trainers/me/programs/${encodeURIComponent(input.programId)}/assign`,
    payload: {
      clientId: input.target,
      showInPlan: input.showInPlan,
      showInLibrary: input.showInLibrary,
    },
  };
}

/** Queue rows for this coach and programme that can still reach the server. */
export function liveProgramAssignEntries(
  storage: StoragePort,
  coachId: string,
  programId: string,
): SyncQueueEntry[] {
  const prefix = `${coachId}:${programId}:`;
  return storage
    .getUncompletedMutations()
    .filter(
      (e) =>
        e.entityType === PROGRAM_ASSIGN_ENTITY &&
        e.entityId?.startsWith(prefix) === true &&
        isAutoResolvableSyncEntry(e),
    );
}

/** The people this programme is still waiting to be sent to. */
export function pendingProgramAssignTargets(
  storage: StoragePort,
  coachId: string,
  programId: string,
): Set<string> {
  const prefix = `${coachId}:${programId}:`;
  return new Set(
    liveProgramAssignEntries(storage, coachId, programId).map((e) =>
      (e.entityId ?? "").slice(prefix.length),
    ),
  );
}

/**
 * Queue one assignment. Returns false (and queues nothing) when the same
 * programme is already waiting to go to the same person, so a second tap
 * can't stack a duplicate row.
 */
export function queueProgramAssignCommand(
  storage: StoragePort,
  coachId: string,
  input: QueueProgramAssignInput,
): boolean {
  if (
    pendingProgramAssignTargets(storage, coachId, input.programId).has(
      input.target,
    )
  ) {
    return false;
  }
  const { endpoint, payload } = programAssignRequest(input);
  storage.enqueueMutation({
    entityType: PROGRAM_ASSIGN_ENTITY,
    entityId: entityIdFor(coachId, input.programId, input.target),
    operation: "create",
    payload,
    endpoint,
    method: "POST",
  });
  return true;
}

/**
 * A queued assignment answered 409 `already_assigned`: the person already
 * has this programme live (often our own earlier attempt, saved before its
 * response was lost). That is what the coach asked for, so the drain marks it
 * done rather than failed. Any other refusal fails as usual and shows in the
 * sync review.
 */
export function isSettledProgramAssignRefusal(
  entry: Pick<SyncQueueEntry, "entityType">,
  status: number,
  body: string,
): boolean {
  if (entry.entityType !== PROGRAM_ASSIGN_ENTITY || status !== 409) {
    return false;
  }
  try {
    const parsed = JSON.parse(body) as unknown;
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      (parsed as { code?: unknown }).code === "already_assigned"
    );
  } catch {
    return false;
  }
}

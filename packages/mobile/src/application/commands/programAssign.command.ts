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
      String(e.entityId).slice(prefix.length),
    ),
  );
}

/**
 * Queue one assignment and return its queue row id. When the same programme
 * is already waiting to go to the same person, nothing new is queued (a
 * second tap can't stack a duplicate row) and the waiting row's id is
 * returned instead.
 */
export function queueProgramAssignCommand(
  storage: StoragePort,
  coachId: string,
  input: QueueProgramAssignInput,
): number | null {
  const entityId = entityIdFor(coachId, input.programId, input.target);
  const waiting = liveProgramAssignEntries(
    storage,
    coachId,
    input.programId,
  ).find((e) => e.entityId === entityId);
  if (waiting) return waiting.id;
  const before = new Set(rowsFor(storage, entityId).map((e) => e.id));
  const { endpoint, payload } = programAssignRequest(input);
  storage.enqueueMutation({
    entityType: PROGRAM_ASSIGN_ENTITY,
    entityId,
    operation: "create",
    payload,
    endpoint,
    method: "POST",
  });
  return rowsFor(storage, entityId).find((e) => !before.has(e.id))?.id ?? null;
}

function rowsFor(storage: StoragePort, entityId: string): SyncQueueEntry[] {
  return storage
    .getUncompletedMutations()
    .filter(
      (e) => e.entityType === PROGRAM_ASSIGN_ENTITY && e.entityId === entityId,
    );
}

export type ProgramAssignRowState =
  | { kind: "done" }
  | { kind: "pending" }
  | { kind: "failed"; code: string | undefined };

/**
 * Where one queued assignment stands after a flush: sent and accepted (gone
 * from the queue), still waiting, or refused for good (with the server's
 * domain code when its answer had one).
 */
export function programAssignRowState(
  storage: StoragePort,
  rowId: number,
): ProgramAssignRowState {
  const row = storage.getUncompletedMutations().find((e) => e.id === rowId);
  if (!row) return { kind: "done" };
  if (isAutoResolvableSyncEntry(row)) return { kind: "pending" };
  return { kind: "failed", code: refusalCode(row.errorMessage) };
}

/** The `code` in a stored "HTTP 422: {…}" refusal, when there is one. */
function refusalCode(message: string | null): string | undefined {
  const body = /\{.*\}/s.exec(String(message));
  if (!body) return undefined;
  try {
    const code = (JSON.parse(body[0]) as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  } catch {
    return undefined;
  }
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

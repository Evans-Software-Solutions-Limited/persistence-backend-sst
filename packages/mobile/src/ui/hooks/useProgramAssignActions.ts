import { useCallback } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import {
  ASSIGN_TO_ME,
  pendingProgramAssignTargets,
  programAssignRowState,
  queueProgramAssignCommand,
} from "@/application/commands/programAssign.command";
import { processSyncQueue } from "@/application/commands/sync.command";
import type { ProgramApiError } from "@/domain/ports/api.port";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useOnlineStatus } from "./useOnlineStatus";

/**
 * PER-196 (C2d): assign one programme to several people at once.
 *
 * Each person is its own assignment, sent one after another through the
 * existing single-assign routes, so the server checks each client against the
 * coach's ACTIVE relationships on its own. The result is one outcome per
 * person, in the order given, and nothing is hidden:
 *   - `assigned`: the server saved it;
 *   - `failed`: the server refused it (the domain code is kept for copy);
 *   - `queued`: no connection (or the request never got an answer), so it
 *     waits in the offline queue as its own row, with its own
 *     Idempotency-Key, and sends when the phone is back online.
 */

export type ProgramAssignOutcome =
  | { target: string; kind: "assigned" }
  | { target: string; kind: "queued" }
  | {
      target: string;
      kind: "failed";
      programCode: ProgramApiError["programCode"];
    };

export type AssignManyInput = {
  programId: string;
  targets: readonly string[];
  showInPlan: boolean;
  showInLibrary: boolean;
};

const isTransport = (e: ProgramApiError) =>
  e.code === "network" || e.code === "timeout";

export function useProgramAssignActions() {
  const { api, auth, storage } = useAdapters();
  const { session } = useAuth();
  const coachId = session?.userId ?? null;
  const online = useOnlineStatus();

  const assignMany = useCallback(
    async (input: AssignManyInput): Promise<ProgramAssignOutcome[]> => {
      const outcomes: ProgramAssignOutcome[] = [];
      const rowIds = new Map<string, number>();
      for (const target of input.targets) {
        const forMe = target === ASSIGN_TO_ME;
        if (online) {
          const result = forMe
            ? await api.assignProgramToMe({
                programId: input.programId,
                showInPlan: input.showInPlan,
                showInLibrary: input.showInLibrary,
              })
            : await api.assignProgram(input.programId, {
                clientId: target,
                showInPlan: input.showInPlan,
                showInLibrary: input.showInLibrary,
              });
          if (result.ok) {
            outcomes.push({ target, kind: "assigned" });
            continue;
          }
          if (!isTransport(result.error) || coachId === null) {
            outcomes.push({
              target,
              kind: "failed",
              programCode: result.error.programCode,
            });
            continue;
          }
        }
        if (coachId === null) {
          outcomes.push({ target, kind: "failed", programCode: undefined });
          continue;
        }
        const rowId = queueProgramAssignCommand(storage, coachId, {
          programId: input.programId,
          target,
          showInPlan: input.showInPlan,
          showInLibrary: input.showInLibrary,
        });
        if (rowId !== null) rowIds.set(target, rowId);
        outcomes.push({ target, kind: "queued" });
      }
      if (rowIds.size === 0) return outcomes;
      try {
        await processSyncQueue(storage, auth, getApiBaseUrl());
      } catch (err) {
        console.error("[useProgramAssignActions] queue flush failed:", err);
      }
      // Report what the immediate flush actually did: a queued row it sent
      // (or resolved as already live) is assigned; one the server refused
      // for good is failed; only what is still waiting stays "queued".
      return outcomes.map((o): ProgramAssignOutcome => {
        const rowId = rowIds.get(o.target);
        if (o.kind !== "queued" || rowId === undefined) return o;
        const state = programAssignRowState(storage, rowId);
        if (state.kind === "done")
          return { target: o.target, kind: "assigned" };
        if (state.kind === "failed") {
          return {
            target: o.target,
            kind: "failed",
            programCode: state.code as ProgramApiError["programCode"],
          };
        }
        return o;
      });
    },
    [api, auth, storage, coachId, online],
  );

  /** People this programme is still waiting to be sent to (offline queue). */
  const pendingTargets = useCallback(
    (programId: string): Set<string> =>
      coachId === null || programId === ""
        ? new Set()
        : pendingProgramAssignTargets(storage, coachId, programId),
    [storage, coachId],
  );

  return { assignMany, pendingTargets };
}

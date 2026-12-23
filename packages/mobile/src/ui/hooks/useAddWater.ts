import { useCallback } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import {
  isMutationEligible,
  processSyncQueue,
} from "@/application/commands/sync.command";
import { localIdFactory } from "@/application/commands/localId";
import {
  addWaterCommand,
  WATER_LOG_ENTITY,
} from "@/application/commands/waterLog.command";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/**
 * Add cups of water to a day (negative takes some off). The phone's copy
 * changes at once; the promise settles when the sending is over, by which time
 * that copy holds the server's total.
 */
export function useAddWater(): {
  mutate: (args: { date: string; cups: number }) => Promise<void>;
} {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const mutate = useCallback(
    async ({ date, cups }: { date: string; cups: number }) => {
      if (!userId) return;
      addWaterCommand(
        { storage, userId, idFactory: localIdFactory },
        date,
        cups,
      );
      try {
        // A tap made while an earlier one is being sent waits its turn, and
        // the drain sending that one doesn't know about it: go round again.
        do {
          await processSyncQueue(storage, auth, getApiBaseUrl());
        } while (
          storage
            .getPendingMutations()
            .some(
              (m) =>
                m.entityType === WATER_LOG_ENTITY &&
                isMutationEligible(storage, m),
            )
        );
      } catch (err) {
        console.error("[useAddWater] queue flush failed:", err);
      }
    },
    [auth, storage, userId],
  );

  return { mutate };
}

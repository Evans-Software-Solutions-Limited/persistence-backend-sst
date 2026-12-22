import type { WorkoutUse } from "@/domain/services/homeWorkoutCarousel";
import { accountSlot } from "./account-slot";

/** How often each workout was done, counted from the server's session list. */
export type WorkoutUseRecord = {
  /** When the read began. */
  syncedAt: string;
  /**
   * The sessions counted, as far back as the phone's log goes. A logged
   * workout takes its server id once it uploads, so one missing here is not
   * in `counts` yet.
   */
  sessionIds: string[];
  counts: Record<string, WorkoutUse>;
  /**
   * Set once own workouts past the first list page were ranked too: the most
   * used of them, whose details are in the workout cache.
   */
  moreIds: string[] | null;
};

export const keptWorkoutUse = accountSlot<WorkoutUseRecord>(
  "persistence.home.workout-use.v1",
  (value) => {
    const v = value as Partial<WorkoutUseRecord> | null | undefined;
    return typeof v?.syncedAt === "string" &&
      Array.isArray(v.sessionIds) &&
      typeof v.counts === "object" &&
      v.counts !== null &&
      (v.moreIds === null || Array.isArray(v.moreIds))
      ? (v as WorkoutUseRecord)
      : null;
  },
);

import { useMemo } from "react";
import { HOME_TABLES, TRAINING_LOG_TABLES } from "@/adapters/storage/tables";
import type { MyCoach } from "@/domain/models/myCoaching";
import {
  coachWorkouts,
  type CoachWorkout,
} from "@/domain/services/askAboutWorkout.service";
import { homeWorkFromCoach } from "@/domain/services/homeCoach.service";
import {
  homeReadSentAt,
  programmeOrder,
  readSentAt,
  withSyncTimes,
} from "@/domain/services/programmeOrder.service";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useCacheRevision } from "./useCacheRevision";
import { useClientRelationships } from "./useClientRelationships";

/** How far back this phone's own finished workouts move Next on. */
const RECENT_DAYS = 14;

/**
 * The workouts each of the athlete's coaches gave them, by the coach's user
 * id, the next one first: the same rows and order as Train › Plan
 * (`TrainOverviewContainer`). Without a connection they come from the saved
 * Home. No coaches: nothing is read.
 */
export function useCoachWorkouts(coaches: readonly MyCoach[]): {
  byCoach: ReadonlyMap<string, CoachWorkout[]>;
  isLoading: boolean;
  /** When the workouts were read from the server; null when not known. */
  readAt: string | null;
} {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const relationships = useClientRelationships("active", coaches.length > 0);
  const homeRevision = useCacheRevision(HOME_TABLES);
  const logRevision = useCacheRevision(TRAINING_LOG_TABLES);

  const byCoach = useMemo(() => {
    void homeRevision;
    void logRevision;
    const all = new Map<string, CoachWorkout[]>();
    if (coaches.length === 0 || !userId) return all;
    const home = storage.getCachedHome(userId);
    const now = new Date();
    const from = new Date(now);
    from.setDate(from.getDate() - RECENT_DAYS);
    const finished = withSyncTimes(
      storage
        .getTrainingLog(userId, { from: from.toISOString() })
        .map(({ id, workoutId, completedAt }) => ({
          id,
          workoutId,
          completedAt,
        })),
    );
    for (const coach of coaches) {
      const assignment = relationships.data.find(
        (r) => r.trainerId === coach.trainerId,
      )?.assignment;
      const saved = homeWorkFromCoach(
        home,
        coach,
        coaches.filter((c) => c.trainerId !== coach.trainerId),
      );
      const order = programmeOrder(
        assignment?.upcomingWorkouts ?? saved.rows,
        finished,
        assignment
          ? readSentAt(relationships.data)
          : (homeReadSentAt(userId) ?? storage.getHomeAge(userId)),
        now.toISOString().slice(0, 10),
      );
      const programme = assignment
        ? assignment.activeProgramme
        : saved.programme;
      all.set(coach.trainerId, coachWorkouts(order, programme?.name ?? null));
    }
    return all;
  }, [storage, userId, coaches, relationships.data, homeRevision, logRevision]);

  const readAt =
    relationships.data.length > 0
      ? readSentAt(relationships.data)
      : userId
        ? homeReadSentAt(userId)
        : null;
  return { byCoach, isLoading: relationships.isLoading, readAt };
}

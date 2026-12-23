import { useCallback, useMemo } from "react";
import type { MyCoach } from "@/domain/models/myCoaching";
import type { HomePayload } from "@/domain/models/progress";
import {
  homeWorkFromCoach,
  type HomeCoachPlan,
} from "@/domain/services/homeCoach.service";
import {
  homeReadSentAt,
  programmeOrder,
  readSentAt,
  withSyncTimes,
} from "@/domain/services/programmeOrder.service";
import { useAdapters } from "./useAdapters";
import { useClientRelationships } from "./useClientRelationships";
import { useTrainingLog } from "./useTrainingLog";

/** How far back the training log is read for workouts done offline (as Train). */
const RECENT_DAYS = 14;

/**
 * Each coach's programme on this phone, with its open workouts in order, for
 * Home and Train › Library (PER-247). It is the coach's relationship read,
 * whose Next moves on as soon as a workout ends; without that read (offline
 * after a restart) the cached Home payload stands in, for the programme and
 * workouts known to be this coach's.
 */
export function useCoachPlans(input: {
  userId: string | null;
  coaches: readonly MyCoach[];
  enabled: boolean;
  home: HomePayload | null;
}): { plans: HomeCoachPlan[]; refresh(): void } {
  const { userId, coaches, enabled, home } = input;
  const { storage } = useAdapters();
  const relationships = useClientRelationships("active", enabled);

  const recent = useMemo(() => {
    const from = new Date();
    from.setDate(from.getDate() - RECENT_DAYS);
    const to = new Date();
    to.setDate(to.getDate() + 1);
    return { from, to };
  }, []);
  const log = useTrainingLog(enabled ? userId : null, recent);

  const plans = useMemo((): HomeCoachPlan[] => {
    if (!enabled || !userId) return [];
    const finished = withSyncTimes(
      log.sessions.map((s) => ({
        id: s.id,
        workoutId: s.workoutId,
        completedAt: s.completedAt,
      })),
    );
    const today = new Date().toISOString().slice(0, 10);
    return coaches.flatMap((coach) => {
      const relationship = relationships.data.find(
        (r) => r.trainerId === coach.trainerId,
      );
      const cached = homeWorkFromCoach(
        home,
        coach,
        coaches.filter((c) => c.trainerId !== coach.trainerId),
      );
      const source = relationship
        ? relationship.assignment?.activeProgramme
          ? {
              name: relationship.assignment.activeProgramme.name,
              rows: relationship.assignment.upcomingWorkouts,
              readAt: readSentAt(relationships.data),
            }
          : null
        : cached.programme
          ? {
              name: cached.programme.name,
              rows: cached.rows,
              readAt: homeReadSentAt(userId) ?? storage.getHomeAge(userId),
            }
          : null;
      if (!source) return [];
      const order = programmeOrder(source.rows, finished, source.readAt, today);
      return [
        {
          trainerId: coach.trainerId,
          programmeName: source.name,
          // A dated programme (1.2.0) has no order: its rows come by date.
          order: order.inOrder.length
            ? order.inOrder
            : order.others.filter((row) => row.dueDate !== null),
        },
      ];
    });
  }, [
    enabled,
    userId,
    coaches,
    relationships.data,
    home,
    log.sessions,
    storage,
  ]);

  const refreshRelationships = relationships.refresh;
  const refresh = useCallback(() => {
    if (enabled) void refreshRelationships({ silent: true });
  }, [enabled, refreshRelationships]);

  return { plans, refresh };
}

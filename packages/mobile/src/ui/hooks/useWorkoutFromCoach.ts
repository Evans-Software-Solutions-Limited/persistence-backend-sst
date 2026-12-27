import { useMemo } from "react";
import { router } from "expo-router";
import { TRAINING_LOG_TABLES } from "@/adapters/storage/tables";
import { chatThreadRoute } from "@/application/notifications/chatPushRoute";
import type { MyCoach } from "@/domain/models/myCoaching";
import type { Workout } from "@/domain/models/workout";
import { firstNameOf } from "@/domain/services/chat.service";
import {
  isNewerThanRead,
  withSyncTimes,
} from "@/domain/services/programmeOrder.service";
import { useUserMode } from "@/state/user-mode";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useCacheRevision } from "./useCacheRevision";
import { useChatThreads } from "./useChat";
import { useCoachWorkouts } from "./useCoachWorkouts";
import { useMyCoaches } from "./useMyCoaches";
import { useT } from "./useT";

const NO_COACHES: MyCoach[] = [];
const NOTHING_CHANGED: ReadonlyMap<string, string> = new Map();

/**
 * What a workout's page says about the coach it came from (PER-262): "Ask
 * Ellie about this" (C15h), and "Changed by Ellie" on each exercise they
 * changed since it was last done (C15g).
 *
 * It came from a coach when that coach made it or it's in what they gave the
 * athlete now. There is no asking a coach they have no open thread with.
 */
export function useWorkoutFromCoach(
  workout: Workout | null,
  /** When this copy of the workout was read. */
  readAt: string | null,
): {
  ask: { label: string; onPress(): void } | null;
  changedBy: ReadonlyMap<string, string>;
} {
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const workoutId = workout?.id ?? null;
  const isAthlete = useUserMode((s) => s.mode !== "coach");
  const my = useMyCoaches({ enabled: isAthlete });
  const { threads } = useChatThreads();
  const logRevision = useCacheRevision(TRAINING_LOG_TABLES);

  const coaches = useMemo(
    () =>
      isAthlete
        ? my.coaches.filter((c) => c.features?.messages !== false)
        : NO_COACHES,
    [isAthlete, my.coaches],
  );
  const threadWith = (c: MyCoach) =>
    threads.find(
      (th) => th.otherParty.id === c.trainerId && th.state === "active",
    );
  const maker = coaches.find((c) => c.trainerId === workout?.createdBy) ?? null;
  const { byCoach } = useCoachWorkouts(coaches);
  const giver =
    coaches.find((c) =>
      byCoach.get(c.trainerId)?.some((w) => w.id === workoutId),
    ) ?? maker;
  const thread = giver ? threadWith(giver) : undefined;

  const change = isAthlete ? workout?.coachChange : undefined;
  const changedBy = useMemo(() => {
    void logRevision;
    if (!change || !userId || !workoutId) return NOTHING_CHANGED;
    // Done since this copy was read, which offline can be a while: the server
    // drops `coachChange` itself on the next read.
    const doneSince = withSyncTimes(storage.getTrainingLog(userId)).some(
      (s) => s.workoutId === workoutId && isNewerThanRead(s, readAt),
    );
    if (doneSince) return NOTHING_CHANGED;
    const label = change.coachName?.trim()
      ? t("together:chat.workout.changedBy", {
          name: firstNameOf(change.coachName),
        })
      : t("together:chat.workout.changedByCoach");
    return new Map(change.exerciseIds.map((id) => [id, label]));
  }, [storage, userId, change, workoutId, readAt, logRevision, t]);

  return {
    ask:
      giver && thread && workoutId
        ? {
            label: giver.name.trim()
              ? t("together:chat.workout.askName", {
                  name: firstNameOf(giver.name),
                })
              : t("together:chat.workout.askCoach"),
            onPress: () =>
              router.push(
                `${chatThreadRoute(thread.channelId)}?ask=${encodeURIComponent(workoutId)}` as never,
              ),
          }
        : null,
    changedBy,
  };
}

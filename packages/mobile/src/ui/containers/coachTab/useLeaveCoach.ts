import { t } from "@persistence/i18n";
import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { notifyChatChanged } from "@/application/commands/chat.command";
import { forgetCoachCommand } from "@/application/commands/leaveCoach.command";
import { refreshWorkouts } from "@/application/queries/workouts.query";
import {
  habitConfigFromEntry,
  type HabitConfig,
} from "@/domain/models/habit-config";
import type { MyCoach } from "@/domain/models/myCoaching";
import type { ApiPort } from "@/domain/ports/api.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { notifyFormLocalsChanged } from "@/ui/hooks/useAthleteForms";
import { useAuth } from "@/ui/hooks/useAuth";
import { dropClientRelationship } from "@/ui/hooks/useClientRelationships";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { notifyMyCoachesChanged } from "@/ui/hooks/useMyCoaches";

/** Their coach ended it first, or an earlier attempt landed: already left. */
const alreadyEnded = (e: ApiError) => e.code === "not_found";

/** Reads with no hook on the Plan page that leaving also changes. */
async function refreshAround(
  api: ApiPort,
  storage: StoragePort,
  userId: string,
): Promise<void> {
  void refreshWorkouts(api, storage, userId, "assigned");
  // Habits they set can be edited from now on.
  const habits = await api.getHabitConfigs();
  if (habits.ok) {
    storage.cacheHabitConfigs(
      userId,
      habits.value
        .map(habitConfigFromEntry)
        .filter((c): c is HabitConfig => c !== null),
    );
  }
}

/**
 * "Leave coach" (spec 25, AC-4.2): asks first, then ends the relationship on
 * the server and forgets that coach on this phone. It needs a connection: a
 * failure says so and changes nothing, and it's never queued.
 */
export function useLeaveCoach(opts: { onLeft(): void; onFailed(): void }): {
  leave(coach: MyCoach): void;
  isLeaving: boolean;
} {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const refreshHome = useGetHome().refresh;
  // A ref, because a second tap can land before a state update renders.
  const busy = useRef(false);
  const [isLeaving, setLeaving] = useState(false);
  const callbacks = useRef(opts);
  callbacks.current = opts;

  const end = useCallback(
    async (coach: MyCoach) => {
      if (!userId) return;
      const result = await api.leaveCoach(coach.relationshipId);
      if (!result.ok && !alreadyEnded(result.error)) {
        Alert.alert(t("coach:leave.failed"), result.error.message, [
          { text: t("coach:words.ok") },
        ]);
        callbacks.current.onFailed();
        return;
      }
      forgetCoachCommand(storage, userId, coach);
      dropClientRelationship(coach.relationshipId);
      notifyFormLocalsChanged();
      notifyChatChanged();
      notifyMyCoachesChanged();
      callbacks.current.onLeft();
      void refreshHome({ silent: true, waitForInFlight: true });
      void refreshAround(api, storage, userId);
    },
    [api, storage, userId, refreshHome],
  );

  const leave = useCallback(
    (coach: MyCoach) => {
      if (busy.current) return;
      busy.current = true;
      const release = () => {
        busy.current = false;
      };
      Alert.alert(
        t("coach:leave.title", {
          name: coach.name.trim() || t("coach:leave.thisCoach"),
        }),
        t("coach:leave.body"),
        [
          { text: t("cancel"), style: "cancel", onPress: release },
          {
            text: t("coach:leave.confirm"),
            style: "destructive",
            onPress: async () => {
              setLeaving(true);
              try {
                await end(coach);
              } finally {
                release();
                setLeaving(false);
              }
            },
          },
        ],
        // Android's back or a tap outside presses neither button.
        { cancelable: true, onDismiss: release },
      );
    },
    [end],
  );

  return { leave, isLeaving };
}

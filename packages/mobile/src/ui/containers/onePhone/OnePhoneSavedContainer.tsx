import { useCallback, useEffect } from "react";
import type { OnePhoneSentWorkout } from "@/domain/services/onePhoneSession";
import {
  muscleShare,
  type WorkoutSummaryModel,
} from "@/domain/services/workoutSummary";
import type { WeightUnit } from "@/shared/utils";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAppForeground } from "@/ui/hooks/useAppForeground";
import { useNow } from "@/ui/hooks/useNow";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { OnePhoneSavedPresenter } from "@/ui/presenters/onePhone/OnePhoneSavedPresenter";
import { summaryShareText } from "@/ui/presenters/summaryFormat";

const NO_MUSCLES = muscleShare([]);

/** Canvas A12–A14: asks how each half stands on opening, on return and back online. */
export function OnePhoneSavedContainer(p: {
  userId: string;
  sent: OnePhoneSentWorkout;
  model: WorkoutSummaryModel;
  rating: number | null;
  weightUnit: WeightUnit;
  onBack(): void;
  onShare(text: string): void;
}) {
  const { api } = useAdapters();
  const onePhone = api.onePhone;
  const online = useOnlineStatus();
  const now = useNow();
  const { userId } = p;
  const id = p.sent.clientWorkoutId;
  // Only a waiting half can still change.
  const open = p.sent.partners.some((x) => x.status === "waiting");
  const refresh = useCallback(() => {
    if (!onePhone || !open) return;
    void onePhone
      .sentStatus(id)
      .then((result) =>
        result.ok
          ? useOnePhoneSessionStore.getState().receive(userId, id, result.value)
          : undefined,
      )
      .catch(() => undefined);
  }, [onePhone, open, id, userId]);
  useEffect(() => {
    if (online) refresh();
  }, [online, refresh]);
  useAppForeground(refresh);
  return (
    <OnePhoneSavedPresenter
      model={p.model}
      rating={p.rating}
      partners={p.sent.partners}
      now={now}
      offline={!online}
      weightUnit={p.weightUnit}
      onBack={p.onBack}
      onShare={() =>
        p.onShare(
          summaryShareText("details", {
            model: p.model,
            muscles: NO_MUSCLES,
            records: [],
            rating: p.rating,
            unit: p.weightUnit,
          }),
        )
      }
    />
  );
}

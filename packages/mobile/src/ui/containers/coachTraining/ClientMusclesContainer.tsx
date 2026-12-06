import { asOfTime } from "@/domain/services/coachTrainingReview.service";
import type { MusclesPlace } from "@/domain/services/coachTrainingReview.service";
import { firstName } from "@/domain/services/coachClientProfiles.service";
import type { ApiError } from "@/shared/errors";
import { useCoachTrainingReview } from "@/ui/hooks/useCoachTrainingReview";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { ClientMusclesPresenter } from "@/ui/presenters/coach/ClientMusclesPresenter";

const isOffline = (e: ApiError | null) =>
  e?.code === "network" || e?.code === "timeout";

/**
 * PER-142 (APP-H2): the client's muscle map in one place on iPhone: the C3
 * Overview, the C3.1 Training tab or a C8 expanded row. Reads the training
 * review cache-first (`useCoachTrainingReview`); offline, the kept answer
 * shows with its "as of" time. Weights follow the coach's unit (PER-98).
 */
export function ClientMusclesContainer(p: {
  clientId: string;
  clientName: string | null;
  place: MusclesPlace;
  /** Bumped by the page's pull-to-refresh. */
  refreshKey?: number;
  /** Overview's "Training" link. */
  onOpenTraining?: () => void;
  /** PER-225: the client switched Workouts off for this coach. */
  notShared?: boolean;
}) {
  const online = useOnlineStatus();
  const review = useCoachTrainingReview(p.clientId, {
    refreshKey: p.refreshKey,
  });
  const weightUnit = useProfilePage().payload?.profile.weightUnit ?? "kg";
  const offline = !online || isOffline(review.error);
  return (
    <ClientMusclesPresenter
      place={p.place}
      review={review.review}
      denied={review.denied}
      notShared={p.notShared}
      failed={
        review.review || !review.error ? false : offline ? "offline" : "server"
      }
      offlineAsOf={
        review.review && offline ? asOfTime(review.review.asOf) : null
      }
      clientFirst={firstName(p.clientName ?? "")}
      weightUnit={weightUnit}
      onRetry={() => void review.refresh()}
      onOpenTraining={p.onOpenTraining}
    />
  );
}

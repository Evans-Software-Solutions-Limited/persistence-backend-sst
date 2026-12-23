import { TRAIN_ROUTE } from "@/application/notifications/deep-link";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";

/**
 * Train › Plan (PER-242): where everything from the athlete's coach lives.
 * It replaced the athlete Coach tab.
 */

/**
 * Makes Train open on Plan, whichever page it was left on. Both writes are
 * needed: `setSegment` moves a live hub, and the pending one is applied when
 * the hub comes back into focus, in case react-native-screens froze it on the
 * page it last drew.
 */
export function primeTrainPlan(): void {
  const train = useTrainSegment.getState();
  train.setPendingSegment("Training");
  train.setSegment("Training");
}

/** What Plan can open on; both are optional. */
export type TrainPlanTarget = {
  /** The coach to show, by relationship id. */
  coachId?: string;
  /** A session to pick out. */
  sessionId?: string;
};

/**
 * Primes Plan and returns the route to it. Call it as the link is followed,
 * not while rendering.
 */
export function trainPlanRoute(target: TrainPlanTarget = {}): string {
  primeTrainPlan();
  const query = [
    target.coachId && `coachId=${encodeURIComponent(target.coachId)}`,
    target.sessionId && `sessionId=${encodeURIComponent(target.sessionId)}`,
  ].filter(Boolean);
  if (query.length === 0) return TRAIN_ROUTE;
  // `nav` marks each link as its own navigation, so following the same one
  // again still wins over a coach picked on Plan since.
  return `${TRAIN_ROUTE}?${query.join("&")}&nav=${Date.now()}`;
}

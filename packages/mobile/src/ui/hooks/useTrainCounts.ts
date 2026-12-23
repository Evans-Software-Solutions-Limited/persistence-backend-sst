import { unreadFromCoaches } from "@/domain/services/chat.service";
import type { MyCoach } from "@/domain/models/myCoaching";
import { useChatThreads } from "./useChat";
import { useOnePhoneWaitingCount } from "./useOnePhoneWaiting";

export type TrainCounts = {
  /** Unread messages from the athlete's coaches: the Plan tab. */
  plan: number;
  /** Workouts a partner logged, waiting to be saved: the Together tab. */
  together: number;
};

/**
 * The counts on Train's header tabs. The Train tab in the tab bar shows their
 * sum, so the two always agree.
 */
export function useTrainCounts(coaches: readonly MyCoach[]): TrainCounts {
  const { threads } = useChatThreads();
  const together = useOnePhoneWaitingCount();
  return {
    plan: unreadFromCoaches(threads, coaches),
    together,
  };
}

import { unreadFromCoaches } from "@/domain/services/chat.service";
import type { MyCoach } from "@/domain/models/myCoaching";
import { useChatThreads } from "./useChat";

export type TrainCounts = {
  /** Unread messages from the athlete's coaches: the Plan tab. */
  plan: number;
  /** Workouts waiting for the athlete: the Together tab. */
  together: number;
};

/**
 * The counts on Train's header tabs. The Train tab in the tab bar shows their
 * sum, so the two always agree.
 */
export function useTrainCounts(coaches: readonly MyCoach[]): TrainCounts {
  const { threads } = useChatThreads();
  return {
    plan: unreadFromCoaches(threads, coaches),
    // PER-254 (#705) goes here: `useOnePhoneWaitingCount()`. Nothing else
    // needs to change for it to show on Together and on Train.
    together: 0,
  };
}

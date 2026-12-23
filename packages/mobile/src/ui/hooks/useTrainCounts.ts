import { dueCount } from "@/domain/services/athleteForms.service";
import { unreadFromCoaches } from "@/domain/services/chat.service";
import type { MyCoach } from "@/domain/models/myCoaching";
import { useAthleteForms } from "./useAthleteForms";
import { useChatThreads } from "./useChat";
import { useOnePhoneWaitingCount } from "./useOnePhoneWaiting";
import { useT } from "@/ui/hooks/useT";

/** A count, and what a screen reader says for it ("2 unread, 1 form to fill in"). */
export type TrainCount = { count: number; label: string };

export type TrainCounts = {
  /** Unread messages and forms to fill in, from the athlete's coaches. */
  plan: TrainCount;
  /** Workouts a partner logged, waiting to be saved. */
  together: TrainCount;
  /** Both, for the Train tab in the tab bar. */
  train: TrainCount;
};

const joined = (parts: readonly (string | false)[]) =>
  parts.filter(Boolean).join(", ");

/**
 * The counts on Train's header tabs. The Train tab in the tab bar shows their
 * sum, so the two always agree.
 *
 * Forms come from the cache, so they count offline and one sent offline drops
 * off at once; until the list has been read, the server's count per coach
 * stands in. The tab bar is always there, so only it fetches the list
 * (`fetchForms`).
 */
export function useTrainCounts(
  coaches: readonly MyCoach[],
  opts?: { fetchForms?: boolean },
): TrainCounts {
  const t = useT();
  const { threads } = useChatThreads();
  const waiting = useOnePhoneWaitingCount();
  const cached = useAthleteForms({
    enabled: opts?.fetchForms === true && coaches.length > 0,
  });
  const unread = unreadFromCoaches(threads, coaches);
  const forms = cached.data
    ? dueCount(
        cached.requests,
        cached.locals,
        new Set(coaches.map((c) => c.trainerId)),
      )
    : coaches.reduce((n, c) => n + (c.due?.forms ?? 0), 0);

  const planLabel = joined([
    unread > 0 && t("unread", { number: unread }),
    forms > 0 && t("train:trainHub.counts.forms", { count: forms }),
  ]);
  const togetherLabel =
    waiting > 0 ? t("train:trainHub.counts.waiting", { number: waiting }) : "";
  return {
    plan: { count: unread + forms, label: planLabel },
    together: { count: waiting, label: togetherLabel },
    train: {
      count: unread + forms + waiting,
      label: joined([
        planLabel,
        waiting > 0 &&
          t("train:trainHub.counts.workoutsWaiting", { count: waiting }),
      ]),
    },
  };
}

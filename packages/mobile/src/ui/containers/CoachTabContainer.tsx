import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { coachLabel } from "@/domain/models/myCoaching";
import {
  coachFormsView,
  joiningForms,
  offlineLine,
  shouldShowJoinIntro,
} from "@/domain/services/athleteForms.service";
import { useAthleteForms } from "@/ui/hooks/useAthleteForms";
import { useAthleteFormHistory } from "@/ui/hooks/useAthleteFormHistory";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { CoachTabPresenter } from "@/ui/presenters/CoachTabPresenter";
import { CoachSharingContainer } from "@/ui/containers/CoachSharingContainer";
import {
  CoachFormsDone,
  CoachFormsToFill,
} from "@/ui/presenters/athleteForms/CoachFormsSection";
import { resourcesFromCoach } from "@/domain/services/coachResources.service";
import { useMyResources } from "@/ui/hooks/useCoachResources";
import { useOpenResource } from "@/ui/containers/coachResources/useOpenResource";
import type {
  ChatMessage,
  ChatOutboxItem,
  ChatThread,
} from "@/domain/models/chat";
import {
  listTime,
  outboxAsMessage,
  previewOf,
} from "@/domain/services/chat.service";
import { CoachMessageCard } from "@/ui/presenters/chat/CoachMessageCard";
import { useMyCoachSessionsSection } from "./coachCalendar/useMyCoachSessionsSection";
import { TrainOverviewContainer } from "./TrainOverviewContainer";
import { useCoachTabPlan } from "./coachTab/useCoachTabPlan";
import type { PlanCoach } from "./coachTab/usePlanCoach";

/** The newest message in a thread, counting this phone's unsent ones. */
export function latestFromCoach(
  thread: ChatThread,
  outbox: readonly ChatOutboxItem[],
  myId: string,
): ChatMessage | null {
  const mine = outbox
    .filter((o) => o.channelId === thread.channelId && o.userId === myId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const out = mine[mine.length - 1];
  if (
    out &&
    (!thread.lastMessage || out.createdAt > thread.lastMessage.createdAt)
  ) {
    return outboxAsMessage(out);
  }
  return thread.lastMessage;
}

/**
 * C2e "Coaching you since August · Lean bulk": the header adds the
 * programme this coach set, when one is known (PER-180), as the coach's
 * preview of this screen does (C11s).
 */
export function withProgramme(
  subtitle: string,
  programmeName: string | null | undefined,
): string {
  const name = programmeName?.trim();
  return name ? `${subtitle} · ${name}` : subtitle;
}

/**
 * <CoachTabContainer> — Train › Plan while someone coaches the athlete
 * (PER-242). It was the athlete's Coach tab (PER-126), and now also holds
 * what Train's old Training page showed (`training`). Cache-first from
 * `cached_my_coaches`, so it works offline; refreshes on focus. Which coach
 * shows is {@link usePlanCoach}'s, because the Train header needs it too.
 *
 * PER-130: the selected coach's due forms lead the page (C10p/r), from
 * `cached_form_requests` so they show offline. PER-154: "Done and missed"
 * adds the server's history (`cached_form_history`): the coach's reply,
 * missed and paused forms, and a chevron to a past response. While that coach's joining
 * forms are untouched, C10q opens by itself once, when the page is in view.
 *
 * PER-170: "Your plan from <coach>" (`useCoachTabPlan`): that coach's
 * programme with Next (no weekday) and meal plan, refreshed with the page.
 *
 * PER-180: the order of C2e / C10p (see the presenter), and the header
 * names the programme ("Coaching you since August · Lean bulk").
 */
export function CoachTabContainer({ planCoach }: { planCoach: PlanCoach }) {
  const router = useRouter();
  const { my, chat, coaches, selected, sessions: mySessions } = planCoach;
  const forms = useAthleteForms();
  // PER-154: completed (with the coach's reply), missed and paused forms.
  const history = useAthleteFormHistory();
  const online = useOnlineStatus();
  const [focused, setFocused] = useState(false);
  // Bumped by a pull, so the programme below is read again with the rest.
  const [pulls, setPulls] = useState(0);

  const refresh = my.refresh;
  const refreshForms = forms.refresh;
  // PER-143: the selected coach's resources, cache-first.
  const resources = useMyResources();
  const openResource = useOpenResource(resources);
  const refreshResources = resources.refresh;
  // PER-144: upcoming sessions with the selected coach, cache-first.
  const sessions = useMyCoachSessionsSection({
    sessions: mySessions,
    coachId: selected?.trainerId ?? null,
    showCoach: false,
    online,
    highlightId: planCoach.pushedSessionId,
    testID: "coach-tab-sessions",
  });
  const refreshSessions = sessions.refresh;
  const refreshHistory = history.refresh;
  // PER-170: the selected coach's programme and meal plan.
  const otherCoaches = useMemo(
    () => coaches.filter((c) => c.id !== selected?.id),
    [coaches, selected?.id],
  );
  const plan = useCoachTabPlan({ coach: selected, otherCoaches, online });
  const refreshPlan = plan.refresh;
  const programmeName = plan.vm.programme?.title;
  const shown = useMemo(
    () =>
      selected
        ? {
            ...selected,
            subtitle: withProgramme(selected.subtitle, programmeName),
          }
        : null,
    [selected, programmeName],
  );
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void refresh({ silent: true });
      void refreshForms({ silent: true });
      void refreshResources({ silent: true });
      refreshSessions();
      void refreshHistory({ silent: true });
      refreshPlan({ silent: true });
      return () => setFocused(false);
    }, [
      refresh,
      refreshForms,
      refreshResources,
      refreshSessions,
      refreshHistory,
      refreshPlan,
    ]),
  );
  const coachResources = useMemo(
    () =>
      resources.data && selected
        ? resourcesFromCoach(resources.data, selected.trainerId)
        : null,
    [resources.data, selected],
  );

  const view = useMemo(
    () =>
      selected
        ? coachFormsView({
            requests: forms.requests,
            locals: forms.locals,
            coachId: selected.trainerId,
            history: history.data,
          })
        : null,
    [selected, forms.requests, forms.locals, history.data],
  );

  // C10q: open the joining forms page once per coach, while none of them
  // has been seen there or started ("Later" marks them seen).
  // Which have been opened outlives this page, so leaving Plan and coming
  // back doesn't open them again.
  const introOpened = planCoach.introOpened;
  const coachId = selected?.trainerId ?? null;
  const showIntro = useMemo(
    () =>
      coachId !== null &&
      shouldShowJoinIntro(
        joiningForms(forms.requests, forms.locals, coachId),
        forms.locals,
      ),
    [coachId, forms.requests, forms.locals],
  );
  useEffect(() => {
    if (!focused || !showIntro || coachId === null) return;
    if (introOpened.current.has(coachId)) return;
    introOpened.current.add(coachId);
    router.push({
      pathname: "/(app)/forms/joining",
      params: { coachId },
    } as never);
  }, [focused, showIntro, coachId, introOpened, router]);

  // PER-136: the thread with the selected coach (one per coach).
  const { thread, openThread } = planCoach;
  const latest = useMemo(() => {
    if (!thread) return null;
    const last = latestFromCoach(thread, chat.outbox, chat.userId ?? "");
    return last
      ? {
          preview: previewOf(last, chat.userId ?? ""),
          time: listTime(last.createdAt, new Date()),
        }
      : null;
  }, [thread, chat.outbox, chat.userId]);
  const showMessages = selected?.messages === true;
  // PER-212: what the athlete lets the selected coach see.
  const selectedSharing = selected
    ? my.coaches.find((c) => c.relationshipId === selected.id)?.sharing
    : undefined;

  return (
    <CoachTabPresenter
      coaches={coaches}
      selected={shown}
      isLoading={my.data === null}
      isRefreshing={my.isRefreshing}
      onSelect={planCoach.select}
      onRefresh={() => {
        void refresh();
        void refreshForms({ silent: true });
        void refreshResources();
        refreshSessions();
        void refreshHistory({ silent: true });
        refreshPlan();
        setPulls((n) => n + 1);
      }}
      sessions={sessions.element}
      training={
        selected ? (
          <TrainOverviewContainer
            coach={selected}
            otherCoaches={otherCoaches}
            pulls={pulls}
          />
        ) : null
      }
      plan={plan.vm}
      onOpenProgramme={plan.onOpenProgramme}
      onOpenMealPlan={plan.onOpenMealPlan}
      onMessage={showMessages ? openThread : null}
      messages={
        showMessages && selected ? (
          <CoachMessageCard
            coachFirstName={selected.firstName}
            latest={latest}
            unread={thread?.unread ?? 0}
            available={thread !== null}
            onOpen={() => openThread?.()}
            afterForms={(view?.toFill.length ?? 0) > 0}
            beforeDone={(view?.done.length ?? 0) > 0}
          />
        ) : null
      }
      forms={
        view ? (
          <CoachFormsToFill
            toFill={view.toFill}
            offlineNote={
              !online &&
              (view.toFill.length > 0 || view.waitingTitles.length > 0)
                ? offlineLine(view.waitingTitles)
                : null
            }
            onOpen={(requestId) =>
              router.push({
                pathname: "/(app)/forms/[id]",
                params: { id: requestId },
              } as never)
            }
          />
        ) : null
      }
      formsDone={
        view ? (
          <CoachFormsDone
            done={view.done}
            onOpenPast={(requestId) =>
              router.push({
                pathname: "/(app)/forms/past/[id]",
                params: { id: requestId },
              } as never)
            }
          />
        ) : null
      }
      resources={coachResources}
      onOpenResource={(id) => void openResource(id)}
      sharing={
        selected && selectedSharing ? (
          <CoachSharingContainer
            relationshipId={selected.id}
            firstName={coachLabel(selected.firstName)}
            sharing={selectedSharing}
            onSaved={() => void refresh({ silent: true })}
          />
        ) : null
      }
    />
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  coachLabel,
  firstName,
  type MyCoach,
} from "@/domain/models/myCoaching";
import {
  coachFormsView,
  joiningForms,
  offlineLine,
  shouldShowJoinIntro,
} from "@/domain/services/athleteForms.service";
import { useAthleteForms } from "@/ui/hooks/useAthleteForms";
import { useAthleteFormHistory } from "@/ui/hooks/useAthleteFormHistory";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  CoachTabPresenter,
  type CoachTabCoach,
} from "@/ui/presenters/CoachTabPresenter";
import { CoachSharingContainer } from "@/ui/containers/CoachSharingContainer";
import {
  CoachFormsDone,
  CoachFormsToFill,
} from "@/ui/presenters/athleteForms/CoachFormsSection";
import { coachInitials } from "@/ui/presenters/coaching/coachingKit";
import { resourcesFromCoach } from "@/domain/services/coachResources.service";
import { useMyResources } from "@/ui/hooks/useCoachResources";
import { useOpenResource } from "@/ui/containers/coachResources/useOpenResource";
import { chatThreadRoute } from "@/application/notifications/chatPushRoute";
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
import { useChatThreads } from "@/ui/hooks/useChat";
import { CoachMessageCard } from "@/ui/presenters/chat/CoachMessageCard";
import { useMyCoachSessionsSection } from "./coachCalendar/useMyCoachSessionsSection";
import { useMyCoachSessions } from "@/ui/hooks/useCoachCalendar";
import { useCoachTabPlan } from "./coachTab/useCoachTabPlan";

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

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * C2e "Coaching you since August"; C11k "Your coach from today" on the day
 * coaching starts. The year is added once it isn't this year.
 */
export function coachingSince(since: string | null, now: Date): string {
  const d = since ? new Date(since) : null;
  if (!d || Number.isNaN(d.getTime())) return "Your coach";
  if (d.toDateString() === now.toDateString()) return "Your coach from today";
  const month = MONTHS[d.getMonth()]!;
  return d.getFullYear() === now.getFullYear()
    ? `Coaching you since ${month}`
    : `Coaching you since ${month} ${d.getFullYear()}`;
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

export function toCoachTabCoach(c: MyCoach, now: Date): CoachTabCoach {
  return {
    id: c.relationshipId,
    trainerId: c.trainerId,
    // A coach with no name yet reads "Your coach", never a blank header.
    name: c.name.trim() || "Your coach",
    firstName: firstName(c.name).trim(),
    initials: coachInitials(c.name) || "?",
    subtitle: coachingSince(c.since, now),
    // C3.9: the coach can switch Messages off for this client.
    messages: c.features?.messages !== false,
  };
}

/**
 * <CoachTabContainer> — the athlete Coach tab (PER-126). Cache-first from
 * `cached_my_coaches`, so it works offline; refreshes on focus. Opens on the
 * coach named by `?coachId=` (You → Coaching row), else the first coach.
 * When a coach is removed (ended coaching), the selection falls back to the
 * next coach; with none left the tab layout hides the tab.
 *
 * PER-130: the selected coach's due forms lead the tab (C10p/r), from
 * `cached_form_requests` so they show offline. PER-154: "Done and missed"
 * adds the server's history (`cached_form_history`): the coach's reply,
 * missed and paused forms, and a chevron to a past response. While that coach's joining
 * forms are untouched, C10q opens by itself once, when the tab is in view.
 *
 * PER-170: "Your plan from <coach>" (`useCoachTabPlan`): that coach's
 * programme with Next (no weekday) and meal plan, refreshed with the tab.
 *
 * PER-180: the order of C2e / C10p (see the presenter), and the header
 * names the programme ("Coaching you since August · Lean bulk").
 */
export function CoachTabContainer() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    coachId?: string;
    nav?: string;
    sessionId?: string;
  }>();
  // Each You → Coaching tap carries its own `nav` key, so tapping the same
  // coach again still wins over an earlier chip choice (Inspector Brad, #547).
  // PER-144: a session push (`?sessionId=`) is a navigation of its own too.
  const navKey =
    params.coachId === undefined && params.sessionId === undefined
      ? undefined
      : `${params.coachId ?? ""}|${params.nav ?? ""}|${params.sessionId ?? ""}`;
  const my = useMyCoaches();
  const forms = useAthleteForms();
  // PER-154: completed (with the coach's reply), missed and paused forms.
  const history = useAthleteFormHistory();
  const chat = useChatThreads();
  const online = useOnlineStatus();
  // A chip tap wins until the next You → Coaching navigation.
  const [picked, setPicked] = useState<{
    id: string;
    param: string | undefined;
  } | null>(null);
  const [focused, setFocused] = useState(false);

  const coaches = useMemo(() => {
    const now = new Date();
    return my.coaches.map((c) => toCoachTabCoach(c, now));
  }, [my.coaches]);

  // PER-144: a session push opens the coach it's with, the session picked
  // out. A session that's gone (or not loaded) leaves the tab as it is.
  const mySessions = useMyCoachSessions();
  const pushed = params.sessionId
    ? (mySessions.data?.sessions.find((s) => s.id === params.sessionId) ?? null)
    : null;
  const pushedCoach = pushed
    ? (coaches.find((c) => c.trainerId === pushed.coach.id) ?? null)
    : null;

  const wanted =
    picked && picked.param === navKey
      ? picked.id
      : (pushedCoach?.id ?? params.coachId ?? null);
  const selected = coaches.find((c) => c.id === wanted) ?? coaches[0] ?? null;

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
    highlightId: pushed?.id ?? null,
    testID: "coach-tab-sessions",
  });
  const refreshSessions = sessions.refresh;
  const refreshHistory = history.refresh;
  // PER-170: the selected coach's programme and meal plan.
  const plan = useCoachTabPlan({ coach: selected, online });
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
  const introOpened = useRef(new Set<string>());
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
  }, [focused, showIntro, coachId, router]);

  // PER-136: the thread with the selected coach (one per coach).
  const thread = selected
    ? (chat.threads.find((t) => t.otherParty.id === selected.trainerId) ?? null)
    : null;
  const openThread = () => {
    if (!thread) return;
    router.push(chatThreadRoute(thread.channelId) as never);
  };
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
      onSelect={(id) => setPicked({ id, param: navKey })}
      onRefresh={() => {
        void refresh();
        void refreshForms({ silent: true });
        void refreshResources();
        refreshSessions();
        void refreshHistory({ silent: true });
        refreshPlan();
      }}
      sessions={sessions.element}
      plan={plan.vm}
      onOpenProgramme={plan.onOpenProgramme}
      onOpenMealPlan={plan.onOpenMealPlan}
      onMessage={showMessages && thread ? openThread : null}
      messages={
        showMessages && selected ? (
          <CoachMessageCard
            coachFirstName={selected.firstName}
            latest={latest}
            unread={thread?.unread ?? 0}
            available={thread !== null}
            onOpen={openThread}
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

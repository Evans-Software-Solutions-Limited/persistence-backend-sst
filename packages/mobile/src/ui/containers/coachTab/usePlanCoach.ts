import { t } from "@persistence/i18n";
import { useCallback, useMemo, useRef, useState, type RefObject } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { chatThreadRoute } from "@/application/notifications/chatPushRoute";
import type { ChatThread } from "@/domain/models/chat";
import type { MyCoachSessions } from "@/domain/models/coachCalendar";
import { firstName, type MyCoach } from "@/domain/models/myCoaching";
import type { CachedResourceState } from "@/ui/hooks/useCachedResource";
import { useChatThreads, type ChatThreadsState } from "@/ui/hooks/useChat";
import { useMyCoachSessions } from "@/ui/hooks/useCoachCalendar";
import { useMyCoaches, type MyCoachesState } from "@/ui/hooks/useMyCoaches";
import type { CoachTabCoach } from "@/ui/presenters/CoachTabPresenter";
import { coachInitials } from "@/ui/presenters/coaching/coachingKit";
import { monthLong } from "@/domain/services/coachCalendar.service";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * C2e "Coaching you since August"; C11k "Your coach from today" on the day
 * coaching starts. The year is added once it isn't this year.
 */
export function coachingSince(since: string | null, now: Date): string {
  const d = since ? new Date(since) : null;
  if (!d || Number.isNaN(d.getTime())) return t("coach:planTab.yourCoach");
  if (d.toDateString() === now.toDateString()) return t("coach:since.today");
  const month = monthLong(d);
  return d.getFullYear() === now.getFullYear()
    ? t("coach:since.month", { month })
    : t("coach:since.monthYear", { month, year: d.getFullYear() });
}

export function toCoachTabCoach(c: MyCoach, now: Date): CoachTabCoach {
  return {
    id: c.relationshipId,
    trainerId: c.trainerId,
    // A coach with no name yet reads "Your coach", never a blank header.
    name: c.name.trim() || t("coach:planTab.yourCoach"),
    firstName: firstName(c.name).trim(),
    initials: coachInitials(c.name) || "?",
    subtitle: coachingSince(c.since, now),
    // C3.9: the coach can switch Messages off for this client.
    messages: c.features?.messages !== false,
  };
}

export type PlanCoach = {
  my: MyCoachesState;
  chat: ChatThreadsState;
  sessions: CachedResourceState<MyCoachSessions>;
  coaches: readonly CoachTabCoach[];
  /** The coach Plan shows; null while the athlete has none. */
  selected: CoachTabCoach | null;
  select(id: string): void;
  /** The session a push opened, when it's one the athlete still has. */
  pushedSessionId: string | null;
  /** The thread with the selected coach, once there is one. */
  thread: ChatThread | null;
  /** Null when there's no thread, or the coach turned Messages off. */
  openThread: (() => void) | null;
  /** Coaches whose joining forms have opened by themselves (C10q). */
  introOpened: RefObject<Set<string>>;
};

/**
 * Which coach Train › Plan shows (PER-126, PER-242). It belongs to the Train
 * hub rather than the page: the hub's header has the Messages button for this
 * coach, and the choice survives a visit to Library or Together.
 *
 * Opens on the coach named by `?coachId=` (You → Coaching), or the one a
 * session push is about (`?sessionId=`, PER-144), else the first. When a
 * coach is removed the selection falls back to the next.
 */
export function usePlanCoach(): PlanCoach {
  const router = useRouter();
  const params = useLocalSearchParams<{
    coachId?: string;
    nav?: string;
    sessionId?: string;
  }>();
  // Each You → Coaching tap carries its own `nav` key, so tapping the same
  // coach again still wins over an earlier chip choice (Inspector Brad, #547).
  // PER-144: a session push is a navigation of its own too.
  const navKey =
    params.coachId === undefined && params.sessionId === undefined
      ? undefined
      : `${params.coachId ?? ""}|${params.nav ?? ""}|${params.sessionId ?? ""}`;
  const language = useLanguage();
  const my = useMyCoaches();
  const chat = useChatThreads();
  // A chip tap wins until the next link to a coach.
  const [picked, setPicked] = useState<{
    id: string;
    param: string | undefined;
  } | null>(null);
  const introOpened = useRef(new Set<string>());

  const coaches = useMemo(() => {
    const now = new Date();
    // The lines are in the language on screen.
    void language;
    return my.coaches.map((c) => toCoachTabCoach(c, now));
  }, [my.coaches, language]);

  // A session that's gone (or not loaded) leaves the page as it is.
  const sessions = useMyCoachSessions({ enabled: coaches.length > 0 });
  const pushed = params.sessionId
    ? (sessions.data?.sessions.find((s) => s.id === params.sessionId) ?? null)
    : null;
  const pushedCoach = pushed
    ? (coaches.find((c) => c.trainerId === pushed.coach.id) ?? null)
    : null;

  const wanted =
    picked && picked.param === navKey
      ? picked.id
      : (pushedCoach?.id ?? params.coachId ?? null);
  const selected = coaches.find((c) => c.id === wanted) ?? coaches[0] ?? null;

  const select = useCallback(
    (id: string) => setPicked({ id, param: navKey }),
    [navKey],
  );

  const thread = selected
    ? (chat.threads.find((th) => th.otherParty.id === selected.trainerId) ??
      null)
    : null;
  const openThread =
    thread && selected?.messages
      ? () => router.push(chatThreadRoute(thread.channelId) as never)
      : null;

  return {
    my,
    chat,
    sessions,
    coaches,
    selected,
    select,
    pushedSessionId: pushed?.id ?? null,
    thread,
    openThread,
    introOpened,
  };
}

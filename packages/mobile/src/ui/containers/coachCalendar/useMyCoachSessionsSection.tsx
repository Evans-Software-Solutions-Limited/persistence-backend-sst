import { useCallback, useMemo, type ReactElement } from "react";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import {
  KIND_TONE,
  UPCOMING_LIMIT,
  canAnswer,
  firstNameOf,
  mySessionDetail,
  upcomingSessions,
  whenLabel,
} from "@/domain/services/coachCalendar.service";
import {
  useAnswerCoachSession,
  useMyCoachSessions,
} from "@/ui/hooks/useCoachCalendar";
import {
  CoachSessionsSection,
  type MySessionRowVM,
} from "@/ui/presenters/coachCalendar/CoachSessionsSection";

/** One booking as the athlete's section shows it. */
export function toMySessionRow(
  s: MyCoachSession,
  now: Date,
  showCoach: boolean,
): MySessionRowVM {
  return {
    id: s.id,
    when: whenLabel(s.startsAt, now),
    detail: mySessionDetail(s),
    coach: showCoach ? `With ${firstNameOf(s.coach.name)}` : null,
    tone: KIND_TONE[s.kind],
    answer: s.status === "cancelled" ? "invited" : s.status,
    cancelled: s.cancelledAt !== null,
    canAnswer: canAnswer(s, now),
  };
}

/**
 * PER-144 part 2: the athlete's upcoming sessions for the Coach tab (one
 * coach, `coachId`) and Home (every coach, with "With Ellie"). Cache-first
 * from `cached_my_coach_sessions`, so it opens offline; answers are queued
 * and show at once. Returns the section and a refresh for the screen's
 * pull-to-refresh and focus.
 */
export function useMyCoachSessionsSection(opts: {
  coachId?: string | null;
  showCoach: boolean;
  enabled?: boolean;
  /** The screen's connection state, for the offline line (Home has none). */
  online?: boolean;
  testID: string;
  now?: () => Date;
}): { element: ReactElement | null; refresh: () => void } {
  const enabled = opts.enabled ?? true;
  const sessions = useMyCoachSessions({ enabled });
  const online = opts.online ?? true;
  const answer = useAnswerCoachSession({ onLocalWrite: sessions.reload });
  const at = opts.now?.() ?? new Date();
  const minute = Math.floor(at.getTime() / 60_000);

  const upcoming = useMemo(
    () =>
      sessions.data
        ? upcomingSessions(
            sessions.data.sessions,
            new Date(minute * 60_000),
            opts.coachId,
          )
        : [],
    [sessions.data, opts.coachId, minute],
  );

  const refreshSessions = sessions.refresh;
  const refresh = useCallback(() => {
    if (enabled) void refreshSessions({ silent: true });
  }, [enabled, refreshSessions]);

  if (!enabled || upcoming.length === 0) return { element: null, refresh };
  const shown = upcoming.slice(0, UPCOMING_LIMIT);
  const element = (
    <CoachSessionsSection
      title="Upcoming sessions"
      rows={shown.map((s) => toMySessionRow(s, at, opts.showCoach))}
      more={upcoming.length - shown.length}
      note={online ? null : "You're offline. Answers send when you're back."}
      onAnswer={(id, status) => void answer(id, status)}
      top={opts.showCoach ? 0 : 22}
      testID={opts.testID}
    />
  );
  return { element, refresh };
}

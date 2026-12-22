import { useCallback, useMemo } from "react";
import type { HomePayload } from "@/domain/models/progress";
import type { SessionAnswer } from "@/domain/models/coachCalendar";
import {
  homeCoachSections,
  homeWorkFromCoach,
  type HomeCoachPlan,
  type HomeCoachSection,
} from "@/domain/services/homeCoach.service";
import {
  homeReadSentAt,
  programmeOrder,
  readSentAt,
  withSyncTimes,
} from "@/domain/services/programmeOrder.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAthleteForms } from "@/ui/hooks/useAthleteForms";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import {
  useAnswerCoachSession,
  useMyCoachSessions,
} from "@/ui/hooks/useCoachCalendar";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useTrainingLog } from "@/ui/hooks/useTrainingLog";

/** How far back the training log is read for workouts done offline (as Train). */
const RECENT_DAYS = 14;

export type HomeCoach = {
  sections: HomeCoachSection[];
  plans: HomeCoachPlan[];
  refresh(): void;
  onAnswer(sessionId: string, answer: SessionAnswer): void;
};

/**
 * Home's "From <coach>" (PER-247): the forms to fill in, today's sessions and
 * the programme's Next, for each coach. Forms and sessions come from their
 * caches, so they show offline and answers queue. The programme is the
 * coach's relationship read, whose Next moves on as soon as a workout ends;
 * without that read (offline after a restart) the cached Home payload stands
 * in, for the programme and workouts known to be this coach's.
 */
export function useHomeCoach(input: {
  userId: string | null;
  /** Athlete mode: a coach on their own Home has no coach section. */
  enabled: boolean;
  home: HomePayload | null;
}): HomeCoach {
  const { userId, enabled, home } = input;
  const { storage } = useAdapters();
  // Home asks for the coaches itself: reading only the cache left the section
  // hidden until another screen had filled it (a newly accepted coach).
  const { coaches: list } = useMyCoaches({ enabled });
  const coached = enabled && list.length > 0;
  const forms = useAthleteForms({ enabled: coached });
  const sessions = useMyCoachSessions({ enabled: coached });
  const relationships = useClientRelationships("active", coached);
  const answer = useAnswerCoachSession({ onLocalWrite: sessions.reload });

  const recent = useMemo(() => {
    const from = new Date();
    from.setDate(from.getDate() - RECENT_DAYS);
    const to = new Date();
    to.setDate(to.getDate() + 1);
    return { from, to };
  }, []);
  const log = useTrainingLog(coached ? userId : null, recent);

  const plans = useMemo((): HomeCoachPlan[] => {
    if (!coached || !userId) return [];
    const finished = withSyncTimes(
      log.sessions.map((s) => ({
        id: s.id,
        workoutId: s.workoutId,
        completedAt: s.completedAt,
      })),
    );
    const today = new Date().toISOString().slice(0, 10);
    return list.flatMap((coach) => {
      const relationship = relationships.data.find(
        (r) => r.trainerId === coach.trainerId,
      );
      const cached = homeWorkFromCoach(
        home,
        coach,
        list.filter((c) => c.trainerId !== coach.trainerId),
      );
      const source = relationship
        ? relationship.assignment?.activeProgramme
          ? {
              name: relationship.assignment.activeProgramme.name,
              rows: relationship.assignment.upcomingWorkouts,
              readAt: readSentAt(relationships.data),
            }
          : null
        : cached.programme
          ? {
              name: cached.programme.name,
              rows: cached.rows,
              readAt: homeReadSentAt(userId) ?? storage.getHomeAge(userId),
            }
          : null;
      if (!source) return [];
      const order = programmeOrder(source.rows, finished, source.readAt, today);
      return [
        {
          trainerId: coach.trainerId,
          programmeName: source.name,
          // A dated programme (1.2.0) has no order: its rows come by date.
          order: order.inOrder.length
            ? order.inOrder
            : order.others.filter((row) => row.dueDate !== null),
        },
      ];
    });
  }, [coached, userId, list, relationships.data, home, log.sessions, storage]);

  const minute = Math.floor(Date.now() / 60_000);
  const sections = useMemo(
    () =>
      coached
        ? homeCoachSections({
            coaches: list,
            requests: forms.requests,
            locals: forms.locals,
            sessions: sessions.data?.sessions ?? [],
            plans,
            now: new Date(minute * 60_000),
          })
        : [],
    [coached, list, forms.requests, forms.locals, sessions.data, plans, minute],
  );

  const refreshForms = forms.refresh;
  const refreshSessions = sessions.refresh;
  const refreshRelationships = relationships.refresh;
  const refresh = useCallback(() => {
    if (!coached) return;
    void refreshForms({ silent: true });
    void refreshSessions({ silent: true });
    void refreshRelationships({ silent: true });
  }, [coached, refreshForms, refreshSessions, refreshRelationships]);

  const onAnswer = useCallback(
    (sessionId: string, status: SessionAnswer) =>
      void answer(sessionId, status),
    [answer],
  );

  return { sections, plans, refresh, onAnswer };
}

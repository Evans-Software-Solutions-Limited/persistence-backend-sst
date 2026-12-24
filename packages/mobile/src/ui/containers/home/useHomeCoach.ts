import { useCallback, useMemo } from "react";
import type { HomePayload } from "@/domain/models/progress";
import type { SessionAnswer } from "@/domain/models/coachCalendar";
import {
  homeCoachSections,
  type HomeCoachPlan,
  type HomeCoachSection,
} from "@/domain/services/homeCoach.service";
import { useAthleteForms } from "@/ui/hooks/useAthleteForms";
import {
  useAnswerCoachSession,
  useMyCoachSessions,
} from "@/ui/hooks/useCoachCalendar";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useCoachPlans } from "@/ui/hooks/useCoachPlans";
import { useLanguage } from "@/ui/hooks/useT";

export type HomeCoach = {
  sections: HomeCoachSection[];
  plans: HomeCoachPlan[];
  refresh(): void;
  onAnswer(sessionId: string, answer: SessionAnswer): void;
};

/**
 * Home's "From <coach>" (PER-247): the forms to fill in, today's sessions and
 * the programme's Next, for each coach. Forms and sessions come from their
 * caches, so they show offline and answers queue; the programme comes from
 * {@link useCoachPlans}.
 */
export function useHomeCoach(input: {
  userId: string | null;
  /** Athlete mode: a coach on their own Home has no coach section. */
  enabled: boolean;
  home: HomePayload | null;
}): HomeCoach {
  const { userId, enabled, home } = input;
  // Home asks for the coaches itself: reading only the cache left the section
  // hidden until another screen had filled it (a newly accepted coach).
  const { coaches: list } = useMyCoaches({ enabled });
  const coached = enabled && list.length > 0;
  const forms = useAthleteForms({ enabled: coached });
  const sessions = useMyCoachSessions({ enabled: coached });
  const { plans, refresh: refreshPlans } = useCoachPlans({
    userId,
    coaches: list,
    enabled: coached,
    home,
  });
  const answer = useAnswerCoachSession({ onLocalWrite: sessions.reload });

  const minute = Math.floor(Date.now() / 60_000);
  const language = useLanguage();
  const sections = useMemo(() => {
    void language; // The forms' due dates follow the language.
    return coached
      ? homeCoachSections({
          coaches: list,
          requests: forms.requests,
          locals: forms.locals,
          sessions: sessions.data?.sessions ?? [],
          plans,
          now: new Date(minute * 60_000),
        })
      : [];
  }, [
    coached,
    list,
    forms.requests,
    forms.locals,
    sessions.data,
    plans,
    minute,
    language,
  ]);

  const refreshForms = forms.refresh;
  const refreshSessions = sessions.refresh;
  const refresh = useCallback(() => {
    if (!coached) return;
    void refreshForms({ silent: true });
    void refreshSessions({ silent: true });
    refreshPlans();
  }, [coached, refreshForms, refreshSessions, refreshPlans]);

  const onAnswer = useCallback(
    (sessionId: string, status: SessionAnswer) =>
      void answer(sessionId, status),
    [answer],
  );

  return { sections, plans, refresh, onAnswer };
}

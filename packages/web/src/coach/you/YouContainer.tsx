import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { COACH_NETWORK_MODE, useCoachProfile } from "../hooks/coachQueries";
import { initials } from "../lib/people";
import { useNotificationSettings, useToday } from "../notifications/queries";
import { useCoachLayout } from "../shell/layoutContext";
import { useYouApi, youKeys } from "./api";
import {
  coachLine,
  monthName,
  notificationsLine,
  ownSession,
  practiceCells,
  subscriptionLine,
  weekCells,
} from "./lib";
import { YouView } from "./YouView";

/**
 * C9a · the web You place (PER-217). Reads the coach's practice numbers
 * (`/trainers/me/practice`), their own training week (`/users/me/recap`),
 * and reuses Today (per-area adherence and today's own training) and the
 * notification settings already on the web. Presenter is `YouView`.
 */
export function YouContainer() {
  const api = useYouApi();
  const layout = useCoachLayout();
  const profile = useCoachProfile();
  const practice = useQuery({
    queryKey: youKeys.practice,
    queryFn: () => api.practice(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
  });
  const week = useQuery({
    queryKey: youKeys.week,
    queryFn: () => api.week(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
  });
  const today = useToday();
  const settings = useNotificationSettings();
  const [appHint, setAppHint] = useState(false);

  const name = profile.data?.fullName ?? practice.data?.trainer.name ?? "Coach";
  const p = practice.data;

  return (
    <YouView
      name={name}
      initials={initials(name)}
      line={p ? coachLine(p.seats.plan, p.trainer.coachSince) : ""}
      practice={
        p
          ? {
              state: "ok",
              month: monthName(p.month.from),
              cells: practiceCells(p, today.data?.strip ?? null),
            }
          : practice.isError
            ? { state: "error", onRetry: () => void practice.refetch() }
            : { state: "loading" }
      }
      session={
        // Judged at Today's last fetch (it refreshes every minute).
        today.data
          ? ownSession(today.data.schedule, new Date(today.dataUpdatedAt))
          : null
      }
      week={week.data ? weekCells(week.data) : null}
      notificationsLine={notificationsLine(settings.data)}
      subscriptionLine={subscriptionLine(p)}
      plansHref={COACH_PLANS_PATH}
      appHint={appHint}
      onAppOnly={() => setAppHint(true)}
      onSignOut={layout?.onSignOut}
    />
  );
}

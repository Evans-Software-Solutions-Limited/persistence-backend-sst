import { useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { useT } from "@/lib/useT";
import { COACH_NETWORK_MODE, useCoachProfile } from "../hooks/coachQueries";
import { initials } from "../lib/people";
import { useNotificationSettings, useToday } from "../notifications/queries";
import { useCoachLayout } from "../shell/layoutContext";
import { usePractice, useYouApi, youKeys } from "./api";
import { CancelPlanContainer } from "./CancelPlanContainer";
import { EditProfileContainer } from "./EditProfileContainer";
import {
  coachLine,
  monthName,
  notificationsLine,
  ownSession,
  practiceCells,
  programmeLine,
  setupLine,
  storeLabel,
  subscriptionLine,
  webPlanLine,
  weekCells,
} from "./lib";
import { YouView } from "./YouView";

/**
 * C9a · the web You place (PER-217). Reads the coach's practice numbers
 * (`/trainers/me/practice`), their own training week (`/users/me/recap`) and
 * programme (`/users/me/home`), and reuses Today (per-area adherence and
 * today's own training) and the notification settings already on the web.
 * Presenter is `YouView`. `?edit=profile` opens Edit profile, so the setup
 * checklist can link straight to it.
 */
export function YouContainer() {
  // The view's lines are made here, so this renders again with the language.
  const t = useT();
  const api = useYouApi();
  const layout = useCoachLayout();
  const profile = useCoachProfile();
  const practice = usePractice();
  const week = useQuery({
    queryKey: youKeys.week,
    queryFn: () => api.week(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
  });
  const programme = useQuery({
    queryKey: youKeys.programme,
    queryFn: () => api.programme(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 5 * 60_000,
  });
  // Never fatal: no link (or a failed read) keeps the plans link.
  const management = useQuery({
    queryKey: youKeys.management,
    queryFn: () => api.management(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const today = useToday();
  const settings = useNotificationSettings();
  const [appHint, setAppHint] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [params, setParams] = useSearchParams();
  const editing = params.get("edit") === "profile";

  const ownName = profile.data?.fullName ?? practice.data?.trainer.name ?? null;
  const name = ownName || t("webCoachTools:you.coach");
  const p = practice.data;
  const link = management.data?.link ?? null;
  const webPlan = management.data?.webPlan ?? null;

  return (
    <>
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
        programme={
          // Waits for the profile: "set by you" compares the coach's id.
          programme.data && !profile.isPending
            ? programmeLine(programme.data, profile.data?.id ?? null)
            : null
        }
        week={week.data ? weekCells(week.data) : null}
        notificationsLine={notificationsLine(settings.data)}
        subscriptionLine={subscriptionLine(p)}
        setupLine={setupLine(p)}
        plansHref={COACH_PLANS_PATH}
        manage={
          link
            ? { href: link.managementUrl, label: storeLabel(link.store) }
            : null
        }
        webPlan={
          webPlan
            ? {
                line: webPlanLine(webPlan),
                onCancel: webPlan.cancelled ? null : () => setCancelling(true),
              }
            : null
        }
        appHint={appHint}
        onAppOnly={() => setAppHint(true)}
        onEditProfile={() => setParams({ edit: "profile" })}
        onSignOut={layout?.onSignOut}
      />
      {cancelling && webPlan && !webPlan.cancelled && (
        <CancelPlanContainer
          plan={webPlan}
          onClose={() => setCancelling(false)}
        />
      )}
      {editing && (profile.data || p) && (
        <EditProfileContainer
          name={ownName ?? ""}
          onClose={() => setParams({}, { replace: true })}
        />
      )}
    </>
  );
}

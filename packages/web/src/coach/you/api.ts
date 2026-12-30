import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { coachFetch } from "../api/coachApi";
import { withLang } from "../lib/nameLanguage";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import type { CoachProfile } from "../api/types";
import type {
  OwnProgramme,
  PlanManagement,
  PracticeSummary,
  SubscriptionManagement,
  WebPlan,
  WeekRecap,
} from "./types";

/**
 * The You place's reads (PER-217): the coach's practice numbers, and their
 * own training week (the athlete recap route, PER-113). Its own context,
 * like `TrainingApiContext`, so tests hand in a fake and the shared API file
 * stays untouched.
 */
export const youApi = {
  practice: async (): Promise<PracticeSummary> =>
    (
      await coachFetch<{ data: PracticeSummary }>(
        withLang("/trainers/me/practice"),
      )
    ).data,
  week: async (): Promise<WeekRecap> =>
    (
      await coachFetch<{ data: WeekRecap }>(
        withLang("/users/me/recap?period=week"),
      )
    ).data,
  /** The coach's own programme line (C9a), from their Home read. */
  programme: async (): Promise<OwnProgramme | null> =>
    (
      await coachFetch<{ data: { activeProgramme: OwnProgramme | null } }>(
        withLang("/users/me/home"),
      )
    ).data.activeProgramme,
  /** Manage subscription: the coach's own store link or website plan. */
  management: async (): Promise<PlanManagement> => {
    const res = await coachFetch<{
      data: SubscriptionManagement | null;
      // Missing from a server that predates it.
      webPlan?: WebPlan | null;
    }>("/subscriptions/me/management");
    return { link: res.data, webPlan: res.webPlan ?? null };
  },
  /**
   * Turns off renewal of a website plan; access lasts to the end of the paid
   * period. The key is one per press of Cancel plan: the server's own fallback
   * key is the same every time, so Stripe would answer a second cancel (after
   * turning renewal back on) from its cache and change nothing.
   */
  cancelPlan: async (
    planId: string,
    idempotencyKey: string,
  ): Promise<{ subscription_ends_at: string }> =>
    coachFetch(`/subscriptions/${encodeURIComponent(planId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ idempotency_key: idempotencyKey }),
    }),
  /**
   * Edit profile: the same `PATCH /profile` the app's Edit Profile screen
   * uses. The server edits only the signed-in user's own row.
   */
  updateProfile: async (
    input: Partial<Pick<CoachProfile, "fullName" | "language">>,
  ): Promise<CoachProfile> =>
    (
      await coachFetch<{ data: CoachProfile }>("/profile", {
        method: "PATCH",
        body: JSON.stringify(input),
      })
    ).data,
};

export type YouApi = typeof youApi;

export const YouApiContext = createContext<YouApi>(youApi);

export function useYouApi(): YouApi {
  return useContext(YouApiContext);
}

/** Under `["coach", …]`, so signing out drops them too. */
export const youKeys = {
  practice: ["coach", "you", "practice"] as const,
  week: ["coach", "you", "week"] as const,
  programme: ["coach", "you", "programme"] as const,
  management: ["coach", "you", "management"] as const,
};

/** The practice summary, shared by the You page and its setup checklist. */
export function usePractice() {
  const api = useYouApi();
  return useQuery({
    queryKey: youKeys.practice,
    queryFn: () => api.practice(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
  });
}

import { createContext, useContext, useEffect, useState } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { coachApi, type CoachApi } from "../api/coachApi";

/**
 * Data access for the coach workspace. Containers read the API through this
 * context so tests can hand in a fake; presenters never see it.
 */
export const CoachApiContext = createContext<CoachApi>(coachApi);

export function useCoachApi(): CoachApi {
  return useContext(CoachApiContext);
}

/**
 * Run coach queries even when the browser says it's offline: the request then
 * fails as offline and the screen says so, instead of React Query pausing it
 * and showing "Loading…" for ever. Data already loaded stays on screen.
 */
export const COACH_NETWORK_MODE = "always" as const;

export const coachKeys = {
  all: ["coach"] as const,
  profile: ["coach", "profile"] as const,
  roster: ["coach", "roster"] as const,
  clientProfile: (id: string) => ["coach", "client-profile", id] as const,
  preview: (id: string) => ["coach", "preview", id] as const,
  forms: ["coach", "forms"] as const,
  schedules: ["coach", "form-schedules"] as const,
  mealPlans: ["coach", "meal-plans"] as const,
  formStats: ["coach", "form-stats"] as const,
  templates: ["coach", "form-templates"] as const,
  clientForms: (clientId: string) =>
    ["coach", "client-forms", clientId] as const,
  responses: (clientId: string) => ["coach", "responses", clientId] as const,
  settings: (clientId: string) => ["coach", "settings", clientId] as const,
  declaration: ["coach", "declaration"] as const,
  resources: ["coach", "resources"] as const,
  clientResources: (clientId: string) =>
    ["coach", "client-resources", clientId] as const,
  // PER-135: the full meal-plan library, a client's plans, recipes, meals.
  libraryPlans: ["coach", "library-plans"] as const,
  clientMealPlans: (clientId: string) =>
    ["coach", "client-meal-plans", clientId] as const,
  clientAdherence: (clientId: string) =>
    ["coach", "client-adherence", clientId] as const,
  recipes: ["coach", "recipes"] as const,
  savedMeals: ["coach", "saved-meals"] as const,
  foodSearch: (query: string) => ["coach", "food-search", query] as const,
  chatChannels: ["coach", "chat-channels"] as const,
  translationConsents: ["coach", "translation-consents"] as const,
  workouts: ["coach", "workouts"] as const,
  // PER-127: the C8a expanded row's Weight and Next session lines.
  clientBodyTrend: (clientId: string) =>
    ["coach", "client-body-trend", clientId] as const,
  nextSessions: ["coach", "next-sessions"] as const,
  // PER-155: Library → Resources "Shared with".
  resourceShares: ["coach", "resource-shares"] as const,
};

/** `navigator.onLine`, kept live by the browser's online/offline events. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

export function useCoachProfile() {
  const api = useCoachApi();
  return useQuery({
    queryKey: coachKeys.profile,
    queryFn: () => api.profile(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useRoster() {
  const api = useCoachApi();
  return useQuery({
    queryKey: coachKeys.roster,
    queryFn: () => api.roster(),
    networkMode: COACH_NETWORK_MODE,
  });
}

export function useClientProfile(id: string | undefined) {
  const api = useCoachApi();
  return useQuery({
    queryKey: coachKeys.clientProfile(id ?? ""),
    queryFn: () => api.profileDetail(id!),
    enabled: !!id,
    networkMode: COACH_NETWORK_MODE,
  });
}

/** The coach's library: forms, send rules and meal plans. */
export function useLibrary() {
  const api = useCoachApi();
  const forms = useQuery({
    queryKey: coachKeys.forms,
    queryFn: () => api.forms(),
    staleTime: 60_000,
    networkMode: COACH_NETWORK_MODE,
  });
  const schedules = useQuery({
    queryKey: coachKeys.schedules,
    queryFn: () => api.formSchedules(),
    staleTime: 60_000,
    networkMode: COACH_NETWORK_MODE,
  });
  const plans = useQuery({
    queryKey: coachKeys.mealPlans,
    queryFn: () => api.mealPlans(),
    staleTime: 60_000,
    networkMode: COACH_NETWORK_MODE,
  });
  return {
    forms: forms.data,
    schedules: schedules.data,
    plans: plans.data,
  };
}

/** PER-135: every query that shows the coach's plans, refreshed after a change. */
export async function refreshMealPlans(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: coachKeys.libraryPlans }),
    queryClient.invalidateQueries({ queryKey: coachKeys.mealPlans }),
    queryClient.invalidateQueries({
      queryKey: ["coach", "client-meal-plans"],
    }),
  ]);
}

/**
 * PER-209: the coach's Resources library, for the set-up's Resources
 * section and the invited client's Overview. Same cache as the Library and
 * the client Resources tab.
 */
export function useResourceLibrary() {
  const api = useCoachApi();
  return useQuery({
    queryKey: coachKeys.resources,
    queryFn: () => api.resources(),
    staleTime: 60_000,
    networkMode: COACH_NETWORK_MODE,
  });
}

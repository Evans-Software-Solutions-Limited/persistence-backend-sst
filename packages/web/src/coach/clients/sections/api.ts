import { createContext, useContext } from "react";
import { coachFetch, isCoachApiError } from "../../api/coachApi";
import { withLang } from "../../lib/nameLanguage";
import type {
  BodyTrendPoint,
  ClientDetailSlice,
  CoachChanges,
  ExpectedWeek,
  HabitsWeek,
  TrainingWeek,
} from "./types";

/**
 * PER-159: the reads behind the Overview and Training sections. Its own
 * context, like `PhotosApiContext`, so tests hand in a fake and the shared
 * API file stays untouched.
 */
const client = (id: string) => `/trainers/me/clients/${encodeURIComponent(id)}`;

export const sectionsApi = {
  trainingWeek: async (clientId: string): Promise<TrainingWeek> =>
    (
      await coachFetch<{ data: TrainingWeek }>(
        withLang(`${client(clientId)}/training-week`),
      )
    ).data,
  habitsWeek: async (clientId: string): Promise<HabitsWeek> =>
    (await coachFetch<{ data: HabitsWeek }>(`${client(clientId)}/habits-week`))
      .data,
  coachChanges: async (clientId: string): Promise<CoachChanges> =>
    (
      await coachFetch<{ data: CoachChanges }>(
        withLang(`${client(clientId)}/coach-changes`),
      )
    ).data,
  clientDetail: async (clientId: string): Promise<ClientDetailSlice> =>
    (await coachFetch<{ data: ClientDetailSlice }>(withLang(client(clientId))))
      .data,
  bodyTrend: async (clientId: string): Promise<BodyTrendPoint[]> =>
    (
      await coachFetch<{ data: BodyTrendPoint[] }>(
        `/clients/${encodeURIComponent(clientId)}/body-trend?window=30d`,
      )
    ).data,
  // PER-221: "Expected this week" (C10f).
  expectedWeek: async (clientId: string): Promise<ExpectedWeek> =>
    (
      await coachFetch<{ data: ExpectedWeek }>(
        `${client(clientId)}/expected-week`,
      )
    ).data,
};

/** Under `["coach", …]`, so signing out drops them too. */
export const sectionKeys = {
  trainingWeek: (id: string) => ["coach", "training-week", id] as const,
  habitsWeek: (id: string) => ["coach", "habits-week", id] as const,
  coachChanges: (id: string) => ["coach", "coach-changes", id] as const,
  clientDetail: (id: string) => ["coach", "client-detail", id] as const,
  bodyTrend: (id: string) => ["coach", "body-trend", id] as const,
  expectedWeek: (id: string) => ["coach", "expected-week", id] as const,
};

export type SectionsApi = typeof sectionsApi;

export const SectionsApiContext = createContext<SectionsApi>(sectionsApi);

export function useSectionsApi(): SectionsApi {
  return useContext(SectionsApiContext);
}

/**
 * A refusal is the server's answer, and offline the request never left:
 * show either at once. Anything else is tried twice more.
 */
export const sectionRetry = (failures: number, e: unknown) =>
  !(isCoachApiError(e) && (e.status === 403 || e.offline)) && failures < 2;

import { createContext, useContext } from "react";
import { coachFetch } from "../../api/coachApi";
import type { WeeklySummary } from "./types";

/**
 * PER-128: the coach's AI weekly summary read (PER-156). Reading it is what
 * makes it: there's no generate call. Its own context, like
 * `TrainingApiContext`, so tests hand in a fake and the shared API file stays
 * untouched.
 */
export const aiSummaryApi = {
  summary: async (clientId: string): Promise<WeeklySummary> =>
    (
      await coachFetch<{ data: WeeklySummary }>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/ai-summary`,
      )
    ).data,
};

/**
 * Under `["coach", …]`, so signing out drops it too. One key per client, so
 * the C8 row and the client's Overview share the read.
 */
export const aiSummaryKey = (clientId: string) =>
  ["coach", "ai-summary", clientId] as const;

export type AiSummaryApi = typeof aiSummaryApi;

export const AiSummaryApiContext = createContext<AiSummaryApi>(aiSummaryApi);

export function useAiSummaryApi(): AiSummaryApi {
  return useContext(AiSummaryApiContext);
}

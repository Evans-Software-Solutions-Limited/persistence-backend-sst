import { createContext, useContext } from "react";
import { coachFetch } from "../api/coachApi";
import { withLang } from "../lib/nameLanguage";
import type { TrainingReview } from "./types";

/**
 * The coach's training-review read (BE-H1, PER-113) for the muscle sections
 * (PER-142). Its own context, like `PhotosApiContext`, so tests hand in a
 * fake and the shared API file stays untouched.
 */
export const trainingApi = {
  review: async (clientId: string): Promise<TrainingReview> =>
    (
      await coachFetch<{ data: TrainingReview }>(
        withLang(
          `/trainers/me/clients/${encodeURIComponent(clientId)}/training-review?window=7d`,
        ),
      )
    ).data,
};

/** Under `["coach", …]`, so signing out drops it too. */
export const trainingKey = (clientId: string) =>
  ["coach", "training-review", clientId] as const;

export type TrainingApi = typeof trainingApi;

export const TrainingApiContext = createContext<TrainingApi>(trainingApi);

export function useTrainingApi(): TrainingApi {
  return useContext(TrainingApiContext);
}

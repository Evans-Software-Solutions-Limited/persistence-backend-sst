import { createContext, useContext } from "react";
import { coachFetch } from "../api/coachApi";
import type { PracticeSummary, WeekRecap } from "./types";

/**
 * The You place's reads (PER-217): the coach's practice numbers, and their
 * own training week (the athlete recap route, PER-113). Its own context,
 * like `TrainingApiContext`, so tests hand in a fake and the shared API file
 * stays untouched.
 */
export const youApi = {
  practice: async (): Promise<PracticeSummary> =>
    (await coachFetch<{ data: PracticeSummary }>("/trainers/me/practice")).data,
  week: async (): Promise<WeekRecap> =>
    (await coachFetch<{ data: WeekRecap }>("/users/me/recap?period=week")).data,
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
};

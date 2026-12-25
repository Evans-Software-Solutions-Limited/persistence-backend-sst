import { createContext, useContext } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { coachFetch, isCoachApiError } from "../../api/coachApi";
import { COACH_NETWORK_MODE } from "../../hooks/coachQueries";
import { withLang } from "../../lib/nameLanguage";
import { refreshWorkouts } from "../../library/queries";
import { sectionKeys } from "../sections/api";
import type {
  ClientWorkoutDetail,
  ClientWorkouts,
  FinishedWorkout,
  SaveClientWorkout,
  SavedClientWorkout,
} from "./types";

/**
 * PER-262: one client's workouts. Its own context, like the Library's, so
 * tests hand in a fake.
 */
const q = encodeURIComponent;
const workouts = (clientId: string) =>
  `/trainers/me/clients/${q(clientId)}/workouts`;

type Data<T> = { data: T };

export const clientWorkoutApi = {
  list: async (clientId: string) =>
    (await coachFetch<Data<ClientWorkouts>>(withLang(workouts(clientId)))).data,

  open: async (clientId: string, workoutId: string) =>
    (
      await coachFetch<Data<ClientWorkoutDetail>>(
        withLang(`${workouts(clientId)}/${q(workoutId)}`),
      )
    ).data,

  save: async (clientId: string, workoutId: string, input: SaveClientWorkout) =>
    (
      await coachFetch<Data<SavedClientWorkout>>(
        withLang(`${workouts(clientId)}/${q(workoutId)}`),
        { method: "PUT", body: JSON.stringify(input) },
      )
    ).data,

  /** Go back to the Library copy (C13g). */
  dropVersion: async (
    clientId: string,
    workoutId: string,
    revision: string,
    replyFollows: boolean,
  ) =>
    (
      await coachFetch<Data<SavedClientWorkout>>(
        withLang(
          `${workouts(clientId)}/${q(workoutId)}/version?${new URLSearchParams({
            revision,
            replyFollows: String(replyFollows),
          })}`,
        ),
        { method: "DELETE" },
      )
    ).data,

  finished: async (clientId: string, sessionId: string) =>
    (
      await coachFetch<Data<FinishedWorkout>>(
        withLang(
          `/trainers/me/clients/${q(clientId)}/sessions/${q(sessionId)}`,
        ),
      )
    ).data,
};

export type ClientWorkoutApi = typeof clientWorkoutApi;

export const ClientWorkoutApiContext =
  createContext<ClientWorkoutApi>(clientWorkoutApi);

export const useClientWorkoutApi = () => useContext(ClientWorkoutApiContext);

/** Under `["coach", …]`, so signing out drops them too. */
export const clientWorkoutKeys = {
  list: (clientId: string) => ["coach", "client-workouts", clientId] as const,
  opened: (clientId: string) => ["coach", "client-workout", clientId] as const,
  open: (clientId: string, workoutId: string) =>
    ["coach", "client-workout", clientId, workoutId] as const,
  finished: (clientId: string, sessionId: string) =>
    ["coach", "client-session", clientId, sessionId] as const,
};

/** A refusal is the server's answer, and offline it never left: show it now. */
const retry = (failures: number, e: unknown) =>
  !(isCoachApiError(e) && (e.offline || (e.status >= 400 && e.status < 500))) &&
  failures < 2;

export function useClientWorkouts(clientId: string) {
  const api = useClientWorkoutApi();
  return useQuery({
    queryKey: clientWorkoutKeys.list(clientId),
    queryFn: () => api.list(clientId),
    networkMode: COACH_NETWORK_MODE,
    retry,
  });
}

export function useOpenWorkout(clientId: string, workoutId: string) {
  const api = useClientWorkoutApi();
  return useQuery({
    queryKey: clientWorkoutKeys.open(clientId, workoutId),
    queryFn: () => api.open(clientId, workoutId),
    networkMode: COACH_NETWORK_MODE,
    retry,
  });
}

export function useFinishedWorkout(clientId: string, sessionId: string) {
  const api = useClientWorkoutApi();
  return useQuery({
    queryKey: clientWorkoutKeys.finished(clientId, sessionId),
    queryFn: () => api.finished(clientId, sessionId),
    networkMode: COACH_NETWORK_MODE,
    retry,
  });
}

/**
 * After a change: every client's workouts (a change for everyone reaches
 * others too), the Library's copies and this client's Coach changes. The
 * opened workouts are dropped, so none opens again on an old revision.
 */
export async function refreshClientWorkouts(
  queryClient: QueryClient,
  clientId: string,
) {
  queryClient.removeQueries({ queryKey: ["coach", "client-workout"] });
  await Promise.all([
    refreshWorkouts(queryClient),
    queryClient.invalidateQueries({ queryKey: ["coach", "client-workouts"] }),
    queryClient.invalidateQueries({ queryKey: ["coach", "client-session"] }),
    queryClient.invalidateQueries({
      queryKey: ["coach", "client-single-workouts"],
    }),
    queryClient.invalidateQueries({
      queryKey: sectionKeys.coachChanges(clientId),
    }),
  ]);
}

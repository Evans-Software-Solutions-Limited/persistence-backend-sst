import { createContext, useContext } from "react";
import { coachFetch } from "../../api/coachApi";
import type {
  HabitsMonth,
  Measurement,
  MeasurementInput,
  NotesTimeline,
} from "./types";

/**
 * PER-218: the reads and writes behind the Body, Habits and Notes tabs.
 * All existing coach routes except the notes timeline. Its own context, like
 * `SectionsApiContext`, so tests hand in a fake and the shared API file
 * stays untouched.
 */
const client = (id: string) => `/trainers/me/clients/${encodeURIComponent(id)}`;

/** How many measurements the Body tab reads (its "Start" is the oldest). */
export const MEASUREMENTS_READ = 100;

/** The Body tab's weight line covers this many days. */
export const BODY_TREND_DAYS = 90;

export const clientTabsApi = {
  measurements: async (clientId: string): Promise<Measurement[]> =>
    (
      await coachFetch<{ data: Measurement[] }>(
        `${client(clientId)}/measurements?limit=${MEASUREMENTS_READ}`,
      )
    ).data,
  logMeasurement: async (
    clientId: string,
    input: MeasurementInput,
  ): Promise<Measurement> =>
    (
      await coachFetch<{ data: Measurement }>(
        `${client(clientId)}/measurements`,
        { method: "POST", body: JSON.stringify(input) },
      )
    ).data,
  bodyTrend: async (clientId: string) =>
    (
      await coachFetch<{
        data: {
          date: string;
          weightKg: number | null;
          bodyFat: number | null;
        }[];
      }>(
        `/clients/${encodeURIComponent(clientId)}/body-trend?window=${BODY_TREND_DAYS}d`,
      )
    ).data,
  habitsMonth: async (clientId: string): Promise<HabitsMonth> =>
    (
      await coachFetch<{ data: HabitsMonth }>(
        `${client(clientId)}/habits-week?days=28`,
      )
    ).data,
  setHabit: async (
    clientId: string,
    category: string,
    targetValue: number,
  ): Promise<unknown> =>
    (
      await coachFetch<{ data: unknown }>(
        `${client(clientId)}/habits/${encodeURIComponent(category)}/config`,
        { method: "PUT", body: JSON.stringify({ targetValue }) },
      )
    ).data,
  notesTimeline: async (clientId: string): Promise<NotesTimeline> =>
    (
      await coachFetch<{ data: NotesTimeline }>(
        `${client(clientId)}/notes-timeline`,
      )
    ).data,
  addNote: async (clientId: string, content: string): Promise<unknown> =>
    (
      await coachFetch<{ data: unknown }>(`${client(clientId)}/notes`, {
        method: "POST",
        body: JSON.stringify({ content, noteType: "general" }),
      })
    ).data,
  sendBrief: async (clientId: string, message: string): Promise<unknown> =>
    (
      await coachFetch<{ data: unknown }>(`${client(clientId)}/brief`, {
        method: "POST",
        body: JSON.stringify({ message }),
      })
    ).data,
};

/** Under `["coach", …]`, so signing out drops them too. */
export const tabKeys = {
  measurements: (id: string) => ["coach", "measurements", id] as const,
  bodyTrend: (id: string) => ["coach", "body-trend-90", id] as const,
  habitsMonth: (id: string) => ["coach", "habits-month", id] as const,
  notesTimeline: (id: string) => ["coach", "notes-timeline", id] as const,
};

export type ClientTabsApi = typeof clientTabsApi;

export const ClientTabsApiContext = createContext<ClientTabsApi>(clientTabsApi);

export function useClientTabsApi(): ClientTabsApi {
  return useContext(ClientTabsApiContext);
}

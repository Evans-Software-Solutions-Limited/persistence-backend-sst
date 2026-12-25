import { createContext, useContext } from "react";
import { coachFetch } from "../api/coachApi";
import { withLang } from "../lib/nameLanguage";
import type {
  AssignProgrammeInput,
  CoachClientAssignment,
  CoachWorkout,
  LibraryExercise,
  ProgramDetail,
  ProgramInput,
  ProgramSummary,
  ReferenceItem,
  WorkoutInput,
} from "./types";

/**
 * The programme and workout routes the iPhone coach already uses, for the
 * web Library (PER-152). Its own context, like the calendar's, so tests hand
 * in a fake and the shared API file stays untouched.
 */

/** One page holds every workout a coach has built. */
export const WORKOUT_PAGE = 200;
/** Exercise search shows this many at a time. */
export const EXERCISE_PAGE = 60;

type Data<T> = { data: T };

const send = (method: string, body?: unknown, headers?: HeadersInit) => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  ...(headers ? { headers } : {}),
});

const q = encodeURIComponent;

export const libraryApi = {
  programmes: async () =>
    (await coachFetch<Data<ProgramSummary[]>>("/trainers/me/programs")).data,

  programme: async (id: string) =>
    (await coachFetch<Data<ProgramDetail>>(`/trainers/me/programs/${q(id)}`))
      .data,

  createProgramme: async (input: ProgramInput) =>
    (
      await coachFetch<Data<ProgramDetail>>(
        "/trainers/me/programs",
        send("POST", input),
      )
    ).data,

  updateProgramme: async (id: string, input: ProgramInput) =>
    (
      await coachFetch<Data<ProgramDetail>>(
        `/trainers/me/programs/${q(id)}`,
        send("PUT", input),
      )
    ).data,

  deleteProgramme: async (id: string) => {
    await coachFetch<unknown>(`/trainers/me/programs/${q(id)}`, send("DELETE"));
  },

  /** No start date: the programme runs in order with Next (PER-112). */
  assignProgramme: async (id: string, input: AssignProgrammeInput) => {
    await coachFetch<unknown>(
      `/trainers/me/programs/${q(id)}/assign`,
      send("POST", input),
    );
  },

  unassignProgramme: async (id: string, assignmentId: string) => {
    await coachFetch<unknown>(
      `/trainers/me/programs/${q(id)}/assignments/${q(assignmentId)}`,
      send("DELETE"),
    );
  },

  /** Every workout the coach built, hidden-from-my-workouts ones too. */
  workouts: async () =>
    (
      await coachFetch<Data<CoachWorkout[]>>(
        withLang(`/workouts?type=mine&limit=${WORKOUT_PAGE}`),
      )
    ).data,

  workout: async (id: string) =>
    (await coachFetch<Data<CoachWorkout>>(withLang(`/workouts/${q(id)}`))).data,

  createWorkout: async (input: WorkoutInput, idempotencyKey: string) =>
    (
      await coachFetch<Data<CoachWorkout>>(
        withLang("/workouts"),
        send("POST", input, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  updateWorkout: async (id: string, input: WorkoutInput) =>
    (
      await coachFetch<Data<CoachWorkout>>(
        withLang(`/workouts/${q(id)}`),
        send("PATCH", input),
      )
    ).data,

  /** A single workout for one client, with no due date (no-dates rule). */
  assignWorkout: async (clientId: string, workoutId: string) => {
    await coachFetch<unknown>(
      `/trainers/me/clients/${q(clientId)}/workout-assignments`,
      send("POST", { workoutId }),
    );
  },

  exercises: async (search: string, muscleIds: readonly string[]) => {
    const params = new URLSearchParams({ limit: String(EXERCISE_PAGE) });
    if (search) params.set("q", search);
    for (const id of muscleIds) params.append("targeted_muscles_any", id);
    return (
      await coachFetch<Data<{ data: LibraryExercise[] }>>(
        withLang(`/exercises?${params}`),
      )
    ).data.data;
  },

  /**
   * One exercise: its name after the language changes, and the muscles it
   * works for the close matches in a swap (PER-262).
   */
  exercise: async (id: string) =>
    (await coachFetch<Data<LibraryExercise>>(withLang(`/exercises/${q(id)}`)))
      .data,

  muscleGroups: async () =>
    (await coachFetch<Data<ReferenceItem[]>>("/exercises/muscle-groups")).data,

  equipment: async () =>
    (await coachFetch<Data<ReferenceItem[]>>("/exercises/equipment")).data,

  /**
   * PER-140: the client's open single workouts from this coach (C3.1).
   * `?scope=single` lists only workouts with no programme, so a long sequence
   * programme can't fill the route's 20 rows and hide them. The route wraps
   * the list as `{ data: { assignments } }`.
   */
  clientSingleWorkouts: async (clientId: string) =>
    (
      await coachFetch<Data<{ assignments: CoachClientAssignment[] }>>(
        `/trainers/me/clients/${q(clientId)}/workout-assignments?scope=single`,
      )
    ).data.assignments,
};

export type LibraryApi = typeof libraryApi;

export const LibraryApiContext = createContext<LibraryApi>(libraryApi);

export function useLibraryApi(): LibraryApi {
  return useContext(LibraryApiContext);
}

import { useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import { useLibraryApi } from "./api";
import type { ProgramDetail } from "./types";

/**
 * Library queries for programmes and workouts (PER-152). Keys sit under
 * `["coach", …]`, so signing out (which drops `coachKeys.all`) drops them.
 */
export const libraryKeys = {
  programmes: ["coach", "programmes"] as const,
  programme: (id: string) => ["coach", "programme", id] as const,
  workouts: ["coach", "library-workouts"] as const,
  workout: (id: string) => ["coach", "library-workout", id] as const,
  exercises: (search: string, muscles: string) =>
    ["coach", "exercises", search, muscles] as const,
  exercise: (id: string) => ["coach", "exercise", id] as const,
  muscleGroups: ["coach", "muscle-groups"] as const,
  equipment: ["coach", "equipment"] as const,
};

export function useProgrammes(enabled = true) {
  const api = useLibraryApi();
  return useQuery({
    queryKey: libraryKeys.programmes,
    queryFn: () => api.programmes(),
    networkMode: COACH_NETWORK_MODE,
    enabled,
  });
}

export function useProgramme(id: string | undefined) {
  const api = useLibraryApi();
  return useQuery({
    queryKey: libraryKeys.programme(id ?? ""),
    queryFn: () => api.programme(id!),
    networkMode: COACH_NETWORK_MODE,
    enabled: !!id,
  });
}

/**
 * Every programme's detail, for "In programmes" on the Workouts tab. The
 * list read has no workout ids, so each programme is read once and shared
 * with its detail page through the same key.
 */
export function useProgrammeDetails(ids: readonly string[]) {
  const api = useLibraryApi();
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: libraryKeys.programme(id),
      queryFn: () => api.programme(id),
      networkMode: COACH_NETWORK_MODE,
      staleTime: 60_000,
    })),
    combine: (results) =>
      results
        .map((r) => r.data)
        .filter((d): d is ProgramDetail => d !== undefined),
  });
}

export function useLibraryWorkouts() {
  const api = useLibraryApi();
  return useQuery({
    queryKey: libraryKeys.workouts,
    queryFn: () => api.workouts(),
    networkMode: COACH_NETWORK_MODE,
  });
}

/**
 * These exercises' names now, by id (PER-246): for ones added to a workout
 * that isn't saved yet, so it can't be read again after the language changes.
 */
export function useExerciseNames(
  ids: readonly string[],
): ReadonlyMap<string, string> {
  const api = useLibraryApi();
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: libraryKeys.exercise(id),
      queryFn: () => api.exercise(id),
      networkMode: COACH_NETWORK_MODE,
      staleTime: 60_000,
    })),
    combine: (results) =>
      new Map(
        results.flatMap((r) => (r.data ? [[r.data.id, r.data.name]] : [])),
      ),
  });
}

export function useMuscleGroups() {
  const api = useLibraryApi();
  return useQuery({
    queryKey: libraryKeys.muscleGroups,
    queryFn: () => api.muscleGroups(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60 * 60_000,
  });
}

export function useEquipment() {
  const api = useLibraryApi();
  return useQuery({
    queryKey: libraryKeys.equipment,
    queryFn: () => api.equipment(),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60 * 60_000,
  });
}

/** After a programme changes: its list, every detail, and the roster line. */
export async function refreshProgrammes(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: libraryKeys.programmes }),
    queryClient.invalidateQueries({ queryKey: ["coach", "programme"] }),
    queryClient.invalidateQueries({ queryKey: ["coach", "roster"] }),
  ]);
}

/** After a workout changes: the workout list and programme details. */
export async function refreshWorkouts(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: libraryKeys.workouts }),
    queryClient.invalidateQueries({ queryKey: ["coach", "library-workout"] }),
    queryClient.invalidateQueries({ queryKey: ["coach", "programme"] }),
    queryClient.invalidateQueries({ queryKey: ["coach", "workouts"] }),
  ]);
}

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { FoodResult } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
} from "../hooks/coachQueries";
import { MIN_FOOD_QUERY, rankFoods } from "../lib/foodPicking";

/** Wait this long after typing before searching foods (the phone's 300 ms). */
export const SEARCH_DELAY_MS = 300;

export interface FoodSearch {
  /** Best match first; [] while the query is short or the search failed; null while searching. */
  rows: FoodResult[] | null;
  /** The query is under 2 letters: nothing was searched. */
  short: boolean;
  /** The search reached the API and failed, or never reached it. */
  failed: boolean;
}

/**
 * Debounced food search (`GET /foods`), the phone's `useSearchFoods` on the
 * web: 2+ letters, 300 ms after the last key, results ranked by how well the
 * name matches. Cached per query for a minute; the last results stay up
 * while the next ones load.
 */
export function useFoodSearch(query: string, enabled = true): FoodSearch {
  const api = useCoachApi();
  const [debounced, setDebounced] = useState(query.trim());
  useEffect(() => {
    const t = window.setTimeout(
      () => setDebounced(query.trim()),
      SEARCH_DELAY_MS,
    );
    return () => window.clearTimeout(t);
  }, [query]);
  const short = debounced.length < MIN_FOOD_QUERY;
  const foods = useQuery({
    queryKey: coachKeys.foodSearch(debounced),
    queryFn: () => api.searchFoods(debounced),
    enabled: enabled && !short,
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
    // Keep showing the last results while the next query loads, so a row
    // clicked mid-typing is still the row that's on screen.
    placeholderData: (previous) => previous,
  });
  if (short) return { rows: [], short, failed: false };
  if (foods.data) {
    return { rows: rankFoods(foods.data, debounced), short, failed: false };
  }
  if (foods.isError) return { rows: [], short, failed: true };
  return { rows: null, short, failed: false };
}

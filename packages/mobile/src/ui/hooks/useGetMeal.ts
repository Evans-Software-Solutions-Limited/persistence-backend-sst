import type { Food, Meal } from "@/domain/models/nutrition";
import { MEAL_TABLES } from "@/adapters/storage";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * Cache-first read of ONE saved meal with its items (PER-177, N13).
 *
 * Reads the meal from the saved-meals cache (instant, offline), then fetches
 * `GET /meals/:id`, whose items carry their food / recipe so the meal page
 * can list every ingredient. The `GET /meals` list omits items, so a meal
 * synced from the server only gets its ingredients from this read. The
 * fetched meal is written back with `cacheMeal`, and its foods into the food
 * cache, so the ingredients stay visible offline.
 */
export function isLocalMealId(id: string): boolean {
  return id.startsWith("local-");
}

export function useGetMeal(id: string): CachedResourceState<Meal | null> {
  return useCachedResource<Meal | null>({
    read: (storage, userId) => ({
      value: storage.getCachedMeals(userId).find((m) => m.id === id) ?? null,
      isStale: true,
    }),
    fetcher: (api) => api.getMeal(id),
    write: (storage, userId, value) => {
      if (!value) return;
      storage.cacheMeal(userId, value);
      const foods = value.items
        .map((item) => item.food ?? null)
        .filter((f): f is Food => f !== null);
      storage.cacheFoods(foods);
    },
    tables: MEAL_TABLES,
    // A meal saved offline has a `local-…` id until its POST syncs; the
    // server has no such meal, so serve the cached copy without a fetch.
    enabled: !isLocalMealId(id),
  });
}

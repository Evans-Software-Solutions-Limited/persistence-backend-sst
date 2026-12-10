import type { Food, Recipe } from "@/domain/models/nutrition";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * Cache-first read of a single recipe with its ingredients (M9). Keyed by `id`
 * — the recipe-detail route mounts fresh per id, so capturing `id` in the read
 * closure is safe (no in-screen key change, unlike the Fuel day aggregate).
 * `GET /recipes/:id` sends each ingredient's linked food; those go into the
 * food cache so the page and the edit form can total them offline.
 */
export function useGetRecipe(id: string): CachedResourceState<Recipe | null> {
  return useCachedResource<Recipe | null>({
    read: (storage, userId) => ({
      value: storage.getCachedRecipe(userId, id),
      isStale: true,
    }),
    fetcher: (api) => api.getRecipe(id),
    write: (storage, userId, value) => {
      if (!value) return;
      storage.cacheRecipe(userId, value);
      const foods = value.ingredients
        .map((ing) => ing.food ?? null)
        .filter((f): f is Food => f !== null);
      if (foods.length > 0) storage.cacheFoods(foods);
    },
  });
}

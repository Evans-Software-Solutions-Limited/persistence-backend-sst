import { useCallback } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import { processSyncQueue } from "@/application/commands/sync.command";
import { updateMealCommand } from "@/application/commands/nutrition.command";
import { mealItemsTotals } from "@/domain/services/libraryEdit";
import type { Meal, UpdateMealInput } from "@/domain/models/nutrition";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/**
 * Edit a saved meal: its name and its whole list of foods and recipes.
 * Optimistic: re-totals from the cached foods / recipes, writes the cached
 * meal, enqueues `PUT /meals/:id`, then drains (offline it waits in the
 * queue). Returns the optimistic meal (null when signed out).
 */
export function useUpdateMeal(): {
  mutate: (meal: Meal, input: UpdateMealInput) => Promise<Meal | null>;
} {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const mutate = useCallback(
    async (meal: Meal, input: UpdateMealInput) => {
      if (!userId) return null;
      const totals = mealItemsTotals(
        input.items,
        (foodId) => storage.getCachedFoodById(foodId),
        (recipeId) => storage.getCachedRecipe(userId, recipeId),
      );
      const next = updateMealCommand({ storage, userId }, meal, input, totals);
      try {
        await processSyncQueue(storage, auth, getApiBaseUrl());
      } catch (err) {
        console.error("[useUpdateMeal] queue flush failed:", err);
      }
      return next;
    },
    [auth, storage, userId],
  );

  return { mutate };
}

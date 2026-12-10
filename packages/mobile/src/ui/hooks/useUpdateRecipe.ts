import { useCallback } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import { processSyncQueue } from "@/application/commands/sync.command";
import { updateRecipeCommand } from "@/application/commands/nutrition.command";
import { computeRecipeDraftMacros } from "@/domain/services";
import type { Recipe, UpdateRecipeInput } from "@/domain/models/nutrition";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/**
 * Edit a recipe, ingredients included. Optimistic: re-totals from the
 * ingredients' cached foods (the server's rule decides whether that total,
 * a provided one or the stored one applies — see `editedRecipeTotals`),
 * writes the cached recipe, enqueues `PUT /recipes/:id` with the whole form,
 * then drains. Offline the edit waits in the queue. Returns the optimistic
 * recipe (null when signed out).
 */
export function useUpdateRecipe(): {
  mutate: (recipe: Recipe, input: UpdateRecipeInput) => Promise<Recipe | null>;
} {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const mutate = useCallback(
    async (recipe: Recipe, input: UpdateRecipeInput) => {
      if (!userId) return null;
      const derived = computeRecipeDraftMacros(
        input.ingredients.map((i) => ({
          foodId: i.foodId ?? null,
          quantity: i.quantity,
          unit: i.unit,
        })),
        (foodId) => storage.getCachedFoodById(foodId),
      );
      const next = updateRecipeCommand(
        { storage, userId },
        recipe,
        input,
        derived,
      );
      try {
        await processSyncQueue(storage, auth, getApiBaseUrl());
      } catch (err) {
        console.error("[useUpdateRecipe] queue flush failed:", err);
      }
      return next;
    },
    [auth, storage, userId],
  );

  return { mutate };
}

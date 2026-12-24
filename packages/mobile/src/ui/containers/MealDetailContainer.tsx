import { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useT } from "@/ui/hooks/useT";
import { isLocalMealId, useGetMeal } from "@/ui/hooks/useGetMeal";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  mealIngredientRows,
  toMealItemRecipe,
} from "@/domain/services/mealIngredients";
import { MealDetailPresenter } from "@/ui/presenters/MealDetailPresenter";
import { LogMealSheetContainer } from "./LogMealSheetContainer";
import { AddToPlanSheetContainer } from "./AddToPlanSheetContainer";

/**
 * <MealDetailContainer> — `/(app)/fuel/meal/[id]` (canvas N13, PER-177).
 *
 * The meal comes from the saved-meals cache first (instant, offline), then
 * `GET /meals/:id` (`useGetMeal`), whose items carry their food / recipe so
 * every ingredient shows with its kcal, macros and amount. The `GET /meals`
 * list omits items, so until that read lands (or offline, for a meal synced
 * from the server and never opened) the page shows the totals without the
 * ingredient list. A meal saved on this device has its items at once and
 * resolves them from the food / recipe caches.
 *
 * PER-133 (N13/N14): "Log meal" opens the Log sheet (day, meal, portion) and
 * "Add to plan" adds the meal to one of the person's own plans.
 */

export function MealDetailContainer({ id }: { id: string }) {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const mealQuery = useGetMeal(id);
  const [sheet, setSheet] = useState<"log" | "plan" | null>(null);

  // A 404 means the meal is gone (deleted on another device, or no longer
  // served): show "not found", not the error state or a stale cached copy
  // with a live "Log meal", and drop it from the cache below. `gone` is
  // sticky (see `useGetMeal`): the refresh the cache drop wakes, or a failed
  // refetch after it, can't bring the stale copy back.
  const notFound = mealQuery.gone;
  const meal = notFound ? null : mealQuery.data;
  const found = meal !== null;
  const cachedButGone = notFound && mealQuery.data !== null;
  useEffect(() => {
    if (cachedButGone && userId) storage.removeCachedMeal(userId, id);
  }, [cachedButGone, userId, storage, id]);
  // Gate the loader on `isLoading && !found` (presenter): a warm-cache hit
  // shows the meal at once; only a cold cache waits for the fetch. A local
  // (unsynced) meal is never fetched, so it never waits.
  const isLoading =
    !notFound &&
    !isLocalMealId(id) &&
    (mealQuery.isRefreshing || (mealQuery.isStale && mealQuery.error === null));
  const error = notFound ? null : mealQuery.error;

  // Not memoised: the rows hold translated text, so they follow the language.
  useT();
  const ingredients = meal
    ? mealIngredientRows(meal, {
        food: (foodId) => storage.getCachedFoodById(foodId),
        recipe: (recipeId) => {
          if (!userId) return null;
          const r = storage.getCachedRecipe(userId, recipeId);
          return r ? toMealItemRecipe(r) : null;
        },
      })
    : [];

  const onBack = useCallback(() => router.back(), []);
  const onRetry = useCallback(() => {
    void mealQuery.refresh();
  }, [mealQuery]);

  const onCloseSheet = useCallback(() => setSheet(null), []);
  const leaveAfterSave = useLeaveAfterSave();
  const onLogged = useCallback(() => {
    setSheet(null);
    leaveAfterSave(() => router.back());
  }, [leaveAfterSave]);

  return (
    <>
      <MealDetailPresenter
        found={found}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
        onBack={onBack}
        name={meal?.name ?? ""}
        photoUrl={meal?.photoUrl ?? null}
        foodCount={meal && meal.items.length > 0 ? meal.items.length : null}
        kcal={meal?.totalKcal ?? 0}
        proteinG={meal?.totalProteinG ?? 0}
        carbsG={meal?.totalCarbsG ?? 0}
        fatG={meal?.totalFatG ?? 0}
        ingredients={ingredients}
        onLog={() => setSheet("log")}
        onEdit={
          meal && meal.items.length > 0
            ? () =>
                router.push(
                  `/(app)/fuel/meal-edit?id=${encodeURIComponent(meal.id)}` as never,
                )
            : undefined
        }
        onAddToPlan={() => setSheet("plan")}
      />
      <LogMealSheetContainer
        visible={sheet === "log" && meal !== null}
        item={
          meal
            ? {
                kind: "meal",
                id: meal.id,
                name: meal.name,
                kcal: meal.totalKcal,
              }
            : null
        }
        onClose={onCloseSheet}
        onLogged={onLogged}
      />
      <AddToPlanSheetContainer
        visible={sheet === "plan" && meal !== null}
        source={meal ? { kind: "meal", meal } : null}
        onClose={onCloseSheet}
      />
    </>
  );
}

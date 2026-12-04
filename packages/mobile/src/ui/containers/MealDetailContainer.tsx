import { useCallback, useMemo, useState } from "react";
import { router } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useGetMeal } from "@/ui/hooks/useGetMeal";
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

  const meal = mealQuery.data;
  const found = meal !== null;
  // A 404 means the meal is gone: show "not found", not the error state.
  const notFound = mealQuery.error?.status === 404;
  // Gate the loader on `isLoading && !found` (presenter): a warm-cache hit
  // shows the meal at once; only a cold cache waits for the fetch.
  const isLoading =
    !notFound &&
    (mealQuery.isRefreshing || (mealQuery.isStale && mealQuery.error === null));
  const error = notFound ? null : mealQuery.error;

  const ingredients = useMemo(() => {
    if (!meal) return [];
    return mealIngredientRows(meal, {
      food: (foodId) => storage.getCachedFoodById(foodId),
      recipe: (recipeId) => {
        if (!userId) return null;
        const r = storage.getCachedRecipe(userId, recipeId);
        return r ? toMealItemRecipe(r) : null;
      },
    });
  }, [meal, storage, userId]);

  const onBack = useCallback(() => router.back(), []);
  const onRetry = useCallback(() => {
    void mealQuery.refresh();
  }, [mealQuery]);

  const onCloseSheet = useCallback(() => setSheet(null), []);
  const onLogged = useCallback(() => {
    setSheet(null);
    router.back();
  }, []);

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

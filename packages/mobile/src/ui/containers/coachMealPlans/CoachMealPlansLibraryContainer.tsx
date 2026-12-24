import { t } from "@persistence/i18n";
import { useState } from "react";
import { router } from "expo-router";

import {
  clientsPill,
  kcalText,
  librarySubline,
} from "@/domain/services/coachMealPlans.service";
import type { Meal } from "@/domain/models/nutrition";
import { visibleMyPlans } from "@/domain/services/nutritionPlans.service";
import { useGetMeals } from "@/ui/hooks/useGetMeals";
import { useGetRecipes } from "@/ui/hooks/useGetRecipes";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  CoachMealPlansLibraryPresenter,
  type MealsLibraryTab,
} from "@/ui/presenters/coachMealPlans/CoachMealPlansLibraryPresenter";
import { Note } from "@/ui/presenters/coachForms/kit";
import { CoachRecipeShareContainer } from "./CoachRecipeShareContainer";
import { useCoachPlanActions } from "./useCoachPlanActions";
import { useT } from "@/ui/hooks/useT";

const portionKcal = (total: number | null, servings: number) =>
  kcalText((total ?? 0) / (servings > 0 ? servings : 1));

/**
 * "Saved meal · 4 foods" (canvas C1). The list's `itemCount`, else the items
 * a cached detail read left; plain "Saved meal" when neither is known (an
 * older server's list sends no items and no count).
 */
export function mealSubline(meal: Pick<Meal, "items" | "itemCount">): string {
  const n =
    meal.itemCount ?? (meal.items.length > 0 ? meal.items.length : null);
  const saved = t("coachTools:nutrition.savedMeal");
  if (n === null) return saved;
  return `${saved} · ${t("coachTools:nutrition.foods", { count: n })}`;
}

/**
 * C1 Library · Nutrition (iPhone, PER-135 / PER-197). The coach's plans are
 * their own plans on this phone (PER-133 cache and queue), so they show and
 * edit offline; Delete queues too. Assign and recipe share need a connection.
 * A tap on a plan opens its read-only page (Brad, 15 Dec 2026: not the
 * editor); each row's ⋯ button (and its long press, kept as a shortcut)
 * opens the plan menu: Assign to a client, Edit plan, Add to my plans and
 * Delete (`useCoachPlanActions`). "With N clients" is the plans read's
 * `clientCounts` (cached with it). "Import a recipe from a link" is the
 * athlete-side import (PER-56): the recipe lands in the coach's own recipes.
 */
export function CoachMealPlansLibraryContainer() {
  const t = useT();
  const online = useOnlineStatus();
  const plans = useNutritionPlans();
  const recipes = useGetRecipes();
  const meals = useGetMeals();
  const clients = useGetTrainerClients();
  const [tab, setTab] = useState<MealsLibraryTab>("plans");
  const [shareId, setShareId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const actions = useCoachPlanActions({
    plans,
    onEdit: (id) =>
      router.push(
        `/(app)/coach-meal-plans/edit?id=${encodeURIComponent(id)}` as never,
      ),
    onToast: setToast,
  });

  const mine = visibleMyPlans(plans.cache);
  const sharing = (recipes.data ?? []).find((r) => r.id === shareId) ?? null;
  const conflictId = plans.cache.conflictPlanIds[0] ?? null;
  const clientCounts = plans.cache.clientCounts ?? {};
  const openPlan = (id: string) =>
    router.push(
      `/(app)/coach-meal-plans/view?id=${encodeURIComponent(id)}` as never,
    );

  return (
    <>
      <CoachMealPlansLibraryPresenter
        tab={tab}
        plans={
          plans.isLoading && mine.length === 0
            ? null
            : mine.map((p) => ({
                id: p.id,
                title: p.name,
                subtitle: librarySubline(p),
                kcal: kcalText(p.totals.kcal),
                pill: clientsPill(clientCounts[p.id]),
              }))
        }
        recipes={
          recipes.data
            ? recipes.data.map((r) => ({
                id: r.id,
                title: r.name,
                subtitle: `${
                  r.sourceUrl
                    ? t("coachTools:nutrition.imported")
                    : t("coachTools:nutrition.recipe")
                } · ${t("coachTools:nutrition.portions", { count: r.servings })}`,
                kcal: portionKcal(r.totalKcal, r.servings),
              }))
            : null
        }
        meals={
          meals.data
            ? meals.data.map((m) => ({
                id: m.id,
                title: m.name,
                subtitle: mealSubline(m),
                kcal: kcalText(m.totalKcal),
              }))
            : null
        }
        online={online}
        conflict={!!conflictId}
        onTab={setTab}
        onNew={() => router.push("/(app)/coach-meal-plans/edit" as never)}
        onPlan={openPlan}
        onPlanMenu={actions.openMenu}
        onRecipe={setShareId}
        onImport={() => router.push("/(app)/fuel/recipe-import" as never)}
        onDismissConflict={() => conflictId && plans.clearConflict(conflictId)}
      />
      {toast ? (
        <Note onDismiss={() => setToast(null)} testID="coach-meals-toast">
          {toast}
        </Note>
      ) : null}
      {actions.sheets}
      {sharing ? (
        <CoachRecipeShareContainer
          recipe={sharing}
          client={null}
          clients={clients.data ?? []}
          onDone={setToast}
          onClose={() => setShareId(null)}
        />
      ) : null}
    </>
  );
}

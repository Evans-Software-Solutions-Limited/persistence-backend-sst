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
import {
  ActionsSheetPresenter,
  ConfirmSheetPresenter,
} from "@/ui/presenters/coachMealPlans/CoachPlanSheets";
import { Note } from "@/ui/presenters/coachForms/kit";
import { CoachPlanSendContainer } from "./CoachPlanSendContainer";
import { CoachRecipeShareContainer } from "./CoachRecipeShareContainer";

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
  if (n === null) return "Saved meal";
  return `Saved meal · ${n} ${n === 1 ? "food" : "foods"}`;
}

/**
 * C1 Library · Nutrition (iPhone, PER-135 / PER-197). The coach's plans are
 * their own plans on this phone (PER-133 cache and queue), so they show and
 * edit offline; Delete queues too. Send and recipe share need a connection.
 * A tap on a plan opens the editor; a long press offers Send, Add to my
 * plans (a copy in the coach's own Fuel plans, offline too) and Delete.
 * "With N clients" is the plans read's `clientCounts` (cached with it).
 * "Import a recipe from a link" is the athlete-side import (PER-56): the
 * recipe lands in the coach's own recipes.
 */
export function CoachMealPlansLibraryContainer() {
  const online = useOnlineStatus();
  const plans = useNutritionPlans();
  const recipes = useGetRecipes();
  const meals = useGetMeals();
  const clients = useGetTrainerClients();
  const [tab, setTab] = useState<MealsLibraryTab>("plans");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [sendId, setSendId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const mine = visibleMyPlans(plans.cache);
  const byId = (id: string | null) => mine.find((p) => p.id === id) ?? null;
  const menuPlan = byId(menuId);
  const sendPlan = byId(sendId);
  const deletePlan = byId(deleteId);
  const sharing = (recipes.data ?? []).find((r) => r.id === shareId) ?? null;
  const conflictId = plans.cache.conflictPlanIds[0] ?? null;
  const clientCounts = plans.cache.clientCounts ?? {};
  const openEditor = (id: string) =>
    router.push(
      `/(app)/coach-meal-plans/edit?id=${encodeURIComponent(id)}` as never,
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
                subtitle: `${r.sourceUrl ? "Imported from a link" : "Recipe"} · ${r.servings} ${r.servings === 1 ? "portion" : "portions"}`,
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
        onPlan={openEditor}
        onPlanMenu={setMenuId}
        onRecipe={setShareId}
        onImport={() => router.push("/(app)/fuel/recipe-import" as never)}
        onDismissConflict={() => conflictId && plans.clearConflict(conflictId)}
      />
      {toast ? (
        <Note onDismiss={() => setToast(null)} testID="coach-meals-toast">
          {toast}
        </Note>
      ) : null}
      <ActionsSheetPresenter
        visible={!!menuPlan}
        title={menuPlan?.name ?? ""}
        actions={[
          {
            key: "send",
            title: "Send to a client",
            subtitle: online ? "With a note, no days" : "Needs a connection",
            disabled: !online,
          },
          {
            key: "me",
            title: "Add to my plans",
            subtitle: "A copy for your own Fuel plan",
          },
          { key: "delete", title: "Delete", danger: true },
        ]}
        onAction={(key) => {
          const id = menuId;
          setMenuId(null);
          if (key === "send") setSendId(id);
          else if (key === "me") {
            // "Me": the coach's own copy. Plans made for clients stay out of
            // the coach's own Fuel plans (staging, Dec 2026); a copy goes in.
            const plan = byId(id);
            if (plan)
              void plans.duplicate(plan).then((copy) => {
                if (copy) setToast("Added to your plans");
              });
          } else setDeleteId(id);
        }}
        onClose={() => setMenuId(null)}
      />
      <ConfirmSheetPresenter
        visible={!!deletePlan}
        title={deletePlan ? `Delete ${deletePlan.name}?` : ""}
        body="It leaves your library, and clients you sent it to stop seeing it. Food they have already logged stays in their diary."
        confirmLabel="Delete"
        busy={false}
        onConfirm={() => {
          const id = deleteId;
          setDeleteId(null);
          if (id) void plans.remove(id);
        }}
        onClose={() => setDeleteId(null)}
      />
      {sendPlan ? (
        <CoachPlanSendContainer
          mode="send"
          plan={sendPlan}
          client={null}
          clients={clients.data ?? []}
          onDone={(m) => {
            setSendId(null);
            setToast(m);
            // The send changed this plan's "With N clients".
            void plans.refresh();
          }}
          onClose={() => setSendId(null)}
        />
      ) : null}
      {sharing ? (
        <CoachRecipeShareContainer
          recipe={sharing}
          client={null}
          clients={clients.data ?? []}
          onDone={(m) => {
            setShareId(null);
            setToast(m);
          }}
          onClose={() => setShareId(null)}
        />
      ) : null}
    </>
  );
}

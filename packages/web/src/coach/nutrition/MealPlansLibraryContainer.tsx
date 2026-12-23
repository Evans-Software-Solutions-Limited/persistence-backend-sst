import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
  refreshMealPlans,
  useRoster,
} from "../hooks/coachQueries";
import { clockTime } from "../lib/people";
import { Toast } from "../ui/parts";
import { MealPlansLibrary, type LibraryNutritionTab } from "./MealPlansLibrary";
import { RecipeBuilderContainer } from "./RecipeBuilder";
import { SavedMealBuilderContainer } from "./SavedMealBuilder";
import { SendPlanContainer } from "./SendPlanContainer";
import { ShareRecipeContainer } from "./ShareRecipeContainer";

/**
 * Library → Meal plans (`/coach/library/meal-plans`, PER-210 canvas C5a):
 * plans with their client counts (PER-197), recipes and saved meals, a
 * search, and the picked row in a side panel.
 */
export function MealPlansLibraryContainer() {
  const t = useT();
  const api = useCoachApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const roster = useRoster();
  const [tab, setTab] = useState<LibraryNutritionTab>("plans");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<
    Record<LibraryNutritionTab, string | null>
  >({ plans: null, recipes: null, meals: null });
  const [sendId, setSendId] = useState<string | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  // A recipe or saved meal being made ("new") or edited (its id).
  const [recipeEdit, setRecipeEdit] = useState<string | null>(null);
  const [mealEdit, setMealEdit] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Hide the toast after 2.5 s. The timer is cleared when the toast changes or
  // the page unmounts, so it never sets state on an unmounted page.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // One read for the plans and their client counts. The key sits under
  // `libraryPlans`, so every meal-plan refresh refetches it too; the plans it
  // brings back also seed the editor's cache.
  const list = useQuery({
    queryKey: [...coachKeys.libraryPlans, "with-counts"],
    queryFn: async () => {
      const data = await api.libraryPlanList();
      queryClient.setQueryData(coachKeys.libraryPlans, data.plans);
      return data;
    },
    networkMode: COACH_NETWORK_MODE,
  });
  const planList = list.data?.plans ?? null;
  const recipes = useQuery({
    queryKey: coachKeys.recipes,
    queryFn: () => api.recipes(),
    networkMode: COACH_NETWORK_MODE,
  });
  const meals = useQuery({
    queryKey: coachKeys.savedMeals,
    queryFn: () => api.savedMeals(),
    networkMode: COACH_NETWORK_MODE,
  });
  const active = (roster.data?.data ?? []).filter((c) => c.status === "active");
  const byId = (id: string | null) =>
    planList?.find((p) => p.id === id) ?? null;
  const sendPlan = byId(sendId);
  const sharing = recipes.data?.find((r) => r.id === shareId) ?? null;
  const editingRecipe = recipes.data?.find((r) => r.id === recipeEdit) ?? null;
  const editingMeal = meals.data?.find((m) => m.id === mealEdit) ?? null;

  const loadError =
    list.isError && !planList
      ? online
        ? t("webCoachTools:foodLibrary.loadFailed")
        : t("webCoachTools:foodLibrary.loadOffline")
      : null;

  function done(message: string) {
    setSendId(null);
    setShareId(null);
    // A send changes who has the plan: refetch the list's client counts.
    void queryClient.invalidateQueries({ queryKey: coachKeys.libraryPlans });
    setToast(message);
  }

  return (
    <>
      <MealPlansLibrary
        tab={tab}
        plans={planList}
        clientCounts={list.data?.clientCounts ?? null}
        query={query}
        selectedId={picked[tab]}
        loadError={loadError}
        recipes={recipes.data ?? (recipes.isError ? [] : null)}
        meals={meals.data ?? (meals.isError ? [] : null)}
        offlineAsOf={
          online
            ? null
            : list.dataUpdatedAt
              ? clockTime(list.dataUpdatedAt)
              : null
        }
        notice={null}
        error={error}
        confirmDelete={byId(deleteId)}
        deleting={deleting}
        onTab={setTab}
        onQuery={setQuery}
        onSelect={(id) => setPicked({ ...picked, [tab]: id })}
        onRetry={() => void list.refetch()}
        onNew={() => void navigate("/coach/library/meal-plans/new")}
        onEdit={(id) => void navigate(`/coach/library/meal-plans/${id}/edit`)}
        onSend={setSendId}
        onAskDelete={setDeleteId}
        onCancelDelete={() => setDeleteId(null)}
        onConfirmDelete={async () => {
          if (!deleteId) return;
          setDeleting(true);
          setError(null);
          try {
            await api.archivePlan(deleteId);
            await refreshMealPlans(queryClient);
            setDeleteId(null);
          } catch (e) {
            setDeleteId(null);
            setError(
              isCoachApiError(e) && e.offline
                ? t("webCoachTools:foodLibrary.deleteOffline")
                : t("webCoachTools:foodLibrary.deleteFailed"),
            );
          } finally {
            setDeleting(false);
          }
        }}
        onShareRecipe={setShareId}
        onNewRecipe={() => setRecipeEdit("new")}
        onEditRecipe={setRecipeEdit}
        onNewMeal={() => setMealEdit("new")}
        onEditMeal={setMealEdit}
      />
      {(recipeEdit === "new" || editingRecipe) && (
        <RecipeBuilderContainer
          recipe={editingRecipe}
          onClose={() => setRecipeEdit(null)}
          onSaved={(r) => {
            setRecipeEdit(null);
            setPicked({ ...picked, recipes: r.id });
            setToast(
              editingRecipe
                ? t("webCoachTools:foodLibrary.recipeSaved")
                : t("webCoachTools:foodLibrary.recipeAdded", { name: r.name }),
            );
          }}
        />
      )}
      {(mealEdit === "new" || editingMeal) && (
        <SavedMealBuilderContainer
          meal={editingMeal}
          onClose={() => setMealEdit(null)}
          onSaved={(m) => {
            setMealEdit(null);
            setPicked({ ...picked, meals: m.id });
            setToast(
              editingMeal
                ? t("webCoachTools:foodLibrary.mealSaved")
                : t("webCoachTools:foodLibrary.mealAdded", { name: m.name }),
            );
          }}
        />
      )}
      {sendPlan && (
        <SendPlanContainer
          mode="send"
          plan={sendPlan}
          client={null}
          clients={active}
          onDone={done}
          onClose={() => setSendId(null)}
        />
      )}
      {sharing && (
        <ShareRecipeContainer
          recipe={sharing}
          client={null}
          clients={active}
          onDone={done}
          onClose={() => setShareId(null)}
        />
      )}
      {toast && <Toast text={toast} />}
    </>
  );
}

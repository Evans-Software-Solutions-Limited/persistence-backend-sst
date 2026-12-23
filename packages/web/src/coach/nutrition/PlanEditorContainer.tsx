import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { useRewriteNumbers } from "@/lib/useRewriteNumbers";
import { useT } from "@/lib/useT";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import type { LibraryPlan } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
  refreshMealPlans,
  useRoster,
} from "../hooks/coachQueries";
import {
  editedElsewhere,
  editorValues,
  emptyPlanValues,
  foodItem,
  itemMacros,
  kcalText,
  macroLine,
  newMeal,
  rowKey,
  planTotals,
  planVsTarget,
  recipeItem,
  recipePortion,
  samePlan,
  savedMealItem,
  stepPortion,
  toPlanInput,
  type EditorItem,
  type PlanEditorValues,
} from "../lib/mealPlans";
import {
  planEditorResolver,
  planServerErrors,
  planServerFields,
} from "../lib/planForm";
import {
  amountResolver,
  amountText,
  foodName,
  parseAmount,
  servingSize,
  type AmountValues,
} from "../lib/foodPicking";
import type { FoodResult } from "../api/types";
import { LoadError, Loading } from "../ui/parts";
import {
  AddToMealDialog,
  type AddRow,
  type AddTab,
  type AmountPanel,
} from "./AddToMealDialog";
import { PlanEditor } from "./PlanEditor";
import { RecipeBuilderContainer } from "./RecipeBuilder";
import { SavedMealBuilderContainer } from "./SavedMealBuilder";
import { useFoodSearch } from "./useFoodSearch";

/**
 * C3 Edit a plan (`/coach/library/meal-plans/new`, `/:planId/edit`). With
 * `?client=` the plan is measured against that client's own target and Save
 * returns to their Nutrition tab; a new plan built there opens Send next.
 * Saves are a full replace with `expectedRevision` (409 → the server's copy,
 * "changed somewhere else"). Offline, the edits stay on screen and Save waits.
 */
export function PlanEditorContainer() {
  const t = useT();
  const api = useCoachApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const { planId } = useParams();
  const [search] = useSearchParams();
  const clientId = search.get("client");
  const isNew = !planId;

  const plans = useQuery({
    queryKey: coachKeys.libraryPlans,
    queryFn: () => api.libraryPlans(),
    networkMode: COACH_NETWORK_MODE,
    enabled: !isNew,
  });
  const roster = useRoster();
  const clientPlans = useQuery({
    queryKey: coachKeys.clientMealPlans(clientId ?? ""),
    queryFn: () => api.clientMealPlans(clientId!),
    networkMode: COACH_NETWORK_MODE,
    enabled: !!clientId,
  });
  const client =
    roster.data?.data.find((c) => c.id === clientId && c.status === "active") ??
    null;
  const target = clientPlans.data?.target ?? null;
  const assignment =
    clientPlans.data?.assignments.find((a) => a.planId === planId) ?? null;

  const saved = plans.data?.find((p) => p.id === planId) ?? null;
  const [base, setBase] = useState<LibraryPlan | null>(null);
  if (!isNew && saved && base === null) setBase(saved);
  const baseValues = useMemo(() => (base ? editorValues(base) : null), [base]);

  const form = useForm<PlanEditorValues>({
    resolver: planEditorResolver,
    mode: "onChange",
    defaultValues: emptyPlanValues(),
    values: baseValues ?? undefined,
  });
  const values = form.watch();
  useEffect(() => {
    if (baseValues) void form.trigger();
  }, [baseValues, form]);

  const [openMeal, setOpenMeal] = useState(0);
  const [discardAsk, setDiscardAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newIdempotencyKey());

  // C4 Add to a meal.
  const [addTo, setAddTo] = useState<number | null>(null);
  const [addTab, setAddTab] = useState<AddTab>("foods");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Foods ticked from search results, kept when the search changes (the
  // phone's #554): the results they came from may be gone by Add.
  const [pickedFoods, setPickedFoods] = useState<Map<string, FoodResult>>(
    new Map(),
  );
  // N31: one row's amount before it's added.
  const [amountKey, setAmountKey] = useState<string | null>(null);
  const amountForm = useForm<AmountValues>({
    resolver: amountResolver,
    mode: "onChange",
    defaultValues: { amount: "1" },
  });
  const amountValue = amountForm.watch("amount");
  useRewriteNumbers((inNewLanguage) =>
    amountForm.setValue(
      "amount",
      inNewLanguage(amountForm.getValues("amount")),
    ),
  );
  // Make a recipe or a saved meal without leaving Add to a meal.
  const [creating, setCreating] = useState<"recipe" | "meal" | null>(null);
  const foods = useFoodSearch(query, addTo !== null && addTab === "foods");
  const recipes = useQuery({
    queryKey: coachKeys.recipes,
    queryFn: () => api.recipes(),
    enabled: addTo !== null,
    networkMode: COACH_NETWORK_MODE,
  });
  const meals = useQuery({
    queryKey: coachKeys.savedMeals,
    queryFn: () => api.savedMeals(),
    enabled: addTo !== null,
    networkMode: COACH_NETWORK_MODE,
  });

  if (!isNew) {
    if (plans.isPending) return <Loading />;
    if (!saved && !base) {
      return (
        <LoadError
          message={
            plans.data
              ? t("webCoachTools:planEditor.notInLibrary")
              : online
                ? t("webCoachTools:planEditor.loadFailed")
                : t("webCoachTools:planEditor.loadOffline")
          }
          onRetry={() => void plans.refetch()}
        />
      );
    }
  }

  const backTo = clientId
    ? `/coach/clients/${clientId}/nutrition`
    : "/coach/library/meal-plans";
  const backLabel = client ? client.name : t("webCoachTools:say.mealPlans");
  const totals = planTotals(values);
  const view = planVsTarget(totals, target);
  const dirty = isNew
    ? values.name.trim().length > 0 ||
      values.meals.some((m) => m.items.length > 0)
    : !!baseValues && !samePlan(values, baseValues);

  const errors = form.formState.errors;
  const mealErrors: Record<number, string> = {};
  values.meals.forEach((_, i) => {
    const m = messageAt(errors, `meals.${i}.name`);
    if (m) mealErrors[i] = m;
  });
  const itemErrors: Record<string, string> = {};
  values.meals.forEach((m, i) =>
    m.items.forEach((_, j) => {
      const e = messageAt(errors, `meals.${i}.items.${j}.servings`);
      if (e) itemErrors[`${i}.${j}`] = e;
    }),
  );
  const formError =
    messageAt(errors, "meals") ??
    values.meals
      .map((_, i) => messageAt(errors, `meals.${i}.items`))
      .find(Boolean) ??
    Object.values(itemErrors)[0] ??
    null;

  function setMeals(next: PlanEditorValues["meals"]) {
    form.setValue("meals", next, { shouldDirty: true, shouldValidate: true });
  }

  async function save(valid: PlanEditorValues) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const input = toPlanInput(valid);
    try {
      if (isNew) {
        const created = await api.createPlan(input, key.current);
        await refreshMealPlans(queryClient);
        void navigate(
          clientId
            ? `/coach/clients/${clientId}/nutrition?send=${created.id}`
            : "/coach/library/meal-plans",
        );
        return;
      }
      const updated = await api.replacePlan(planId!, input, base!.revision);
      queryClient.setQueryData<LibraryPlan[]>(coachKeys.libraryPlans, (old) =>
        (old ?? []).map((p) => (p.id === updated.id ? updated : p)),
      );
      await refreshMealPlans(queryClient);
      setBase(updated);
      void navigate(backTo);
    } catch (e) {
      if (isCoachApiError(e) && e.code === "revision_conflict") {
        const current = e.body?.current as LibraryPlan | undefined;
        if (current) {
          queryClient.setQueryData<LibraryPlan[]>(
            coachKeys.libraryPlans,
            (old) =>
              (old ?? []).map((p) => (p.id === current.id ? current : p)),
          );
          setBase(current);
        } else {
          setBase(null);
          void plans.refetch();
        }
        setNotice(editedElsewhere());
        return;
      }
      const mapped =
        isCoachApiError(e) && e.code ? planServerErrors()[e.code] : undefined;
      if (mapped) {
        form.setError(mapped.field, {
          type: "server",
          message: mapped.message,
        });
        return;
      }
      if (applyServerErrors(e, form.setError, planServerFields())) return;
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:planEditor.saveOffline")
          : isCoachApiError(e) && e.code === "manual_meal_plans"
            ? t("webCoachTools:planEditor.cannotCreate")
            : isCoachApiError(e) && e.status === 404
              ? t("webCoachTools:planEditor.gone")
              : isCoachApiError(e)
                ? e.message
                : t("webCoachTools:planEditor.saveFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  // C4 rows for the open tab, filtered by the search text.
  const q = query.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);
  let rows: AddRow[] | null;
  let empty: string;
  let addError: string | null = null;
  if (addTab === "foods") {
    rows =
      foods.rows?.map((f) => ({
        id: f.id,
        name: foodName(f),
        sub: t("webCoachTools:planEditor.per", { size: servingSize(f) }),
        kcal: kcalText(f.kcal),
      })) ?? null;
    empty = foods.short
      ? t("webCoachTools:planEditor.searchShort")
      : t("webCoachTools:planEditor.noFoods");
    if (foods.failed && online) {
      addError = t("webCoachTools:planEditor.searchFailed");
    }
  } else if (addTab === "recipes") {
    rows = recipes.data
      ? recipes.data
          .filter((r) => match(r.name))
          .map((r) => ({
            id: r.id,
            name: r.name,
            sub: t("webCoachTools:planEditor.yourRecipe"),
            kcal: kcalText(recipePortion(r).kcal),
          }))
      : recipes.isError
        ? []
        : null;
    empty = q
      ? t("webCoachTools:planEditor.noRecipesMatch")
      : t("webCoachTools:planEditor.noRecipes");
  } else {
    rows = meals.data
      ? meals.data
          .filter((m) => match(m.name))
          .map((m) => ({
            id: m.id,
            name: m.name,
            sub: t("webCoachTools:planEditor.savedMeal"),
            kcal: kcalText(m.totalKcal),
          }))
      : meals.isError
        ? []
        : null;
    empty = q
      ? t("webCoachTools:planEditor.noMealsMatch")
      : t("webCoachTools:planEditor.noSavedMeals");
  }

  const searchedFood = (key: string) =>
    key.startsWith("foods:")
      ? (pickedFoods.get(key) ??
        foods.rows?.find((f) => rowKey("foods", f.id) === key))
      : undefined;

  /** A picker row → an editor item at `servings`. */
  function itemFor(key: string, servings = 1): EditorItem | null {
    const [tab, id] = key.split(":") as [AddTab, string];
    let item: EditorItem | null = null;
    if (tab === "foods") {
      const f = searchedFood(key);
      if (f) item = foodItem(f);
    } else if (tab === "recipes") {
      const r = recipes.data?.find((x) => x.id === id);
      if (r) item = recipeItem(r);
    } else {
      const m = meals.data?.find((x) => x.id === id);
      if (m) item = savedMealItem(m);
    }
    return item && { ...item, servings };
  }

  /** Keep a searched food once it's ticked or opened. */
  function keepFood(key: string) {
    const f = searchedFood(key);
    if (f && !pickedFoods.has(key)) {
      setPickedFoods(new Map(pickedFoods).set(key, f));
    }
  }

  function closeAdd() {
    setAddTo(null);
    setPicked(new Set());
    setPickedFoods(new Map());
    setAmountKey(null);
    setCreating(null);
    setQuery("");
  }

  function addItems(items: EditorItem[]) {
    if (addTo === null) return;
    setMeals(
      values.meals.map((m, i) =>
        i === addTo ? { ...m, items: [...m.items, ...items] } : m,
      ),
    );
    setOpenMeal(addTo);
    closeAdd();
  }

  function addPicked() {
    addItems(
      [...picked]
        .map((k) => itemFor(k))
        .filter((x): x is EditorItem => x !== null),
    );
  }

  // N31: the amount panel for one row, with what it holds as typed.
  let amount: AmountPanel | null = null;
  const amountBase = amountKey ? itemFor(amountKey) : null;
  if (amountKey && amountBase) {
    const n = parseAmount(amountValue);
    const ok = n !== null && n > 0;
    const m = itemMacros({ ...amountBase, servings: ok ? n : 0 });
    const food = searchedFood(amountKey);
    const portion = amountKey.startsWith("recipes:");
    const one = portion
      ? t("webCoachTools:mealPlans.onePortion")
      : t("webCoachTools:mealPlans.oneServing");
    amount = {
      name: amountBase.name,
      serving: !food
        ? one
        : portion
          ? t("webCoachTools:planEditor.onePortionIs", {
              size: servingSize(food),
            })
          : t("webCoachTools:planEditor.oneServingIs", {
              size: servingSize(food),
            }),
      amount: amountValue,
      chip: n,
      error: messageAt(amountForm.formState.errors, "amount") ?? null,
      kcal: kcalText(m.kcal),
      macros: macroLine(m),
      total:
        food && ok
          ? `${amountText(food.servingSize * n)} ${food.servingUnit}`
          : null,
      onAmount: (text) =>
        amountForm.setValue("amount", text, { shouldValidate: true }),
      onChip: (v) =>
        amountForm.setValue("amount", amountText(v), {
          shouldValidate: true,
        }),
      onBack: () => setAmountKey(null),
      onAdd: () =>
        void amountForm.handleSubmit((v) => {
          const item = itemFor(amountKey, parseAmount(v.amount)!);
          if (item) addItems([item]);
        })(),
    };
  }

  return (
    <>
      <PlanEditor
        isNew={isNew}
        backTo={backTo}
        backLabel={backLabel}
        clientName={client?.name ?? null}
        assigned={!!assignment}
        values={values}
        view={view}
        targetKcal={target ? kcalText(target.dailyKcal) : null}
        plannedKcal={kcalText(totals.kcal)}
        openMeal={openMeal}
        nameError={messageAt(errors, "name") ?? null}
        mealErrors={mealErrors}
        itemErrors={itemErrors}
        formError={formError}
        dirty={dirty}
        busy={busy}
        offline={!online}
        notice={notice}
        error={error}
        onName={(name) =>
          form.setValue("name", name, {
            shouldDirty: true,
            shouldValidate: true,
          })
        }
        onMealName={(mi, name) =>
          setMeals(values.meals.map((m, i) => (i === mi ? { ...m, name } : m)))
        }
        onToggleMeal={(mi) => setOpenMeal(openMeal === mi ? -1 : mi)}
        onPortion={(mi, ii, by) =>
          setMeals(
            values.meals.map((m, i) =>
              i !== mi
                ? m
                : {
                    ...m,
                    items: m.items.map((it, j) =>
                      j === ii
                        ? { ...it, servings: stepPortion(it.servings, by) }
                        : it,
                    ),
                  },
            ),
          )
        }
        onRemoveItem={(mi, ii) =>
          setMeals(
            values.meals.map((m, i) =>
              i === mi
                ? { ...m, items: m.items.filter((_, j) => j !== ii) }
                : m,
            ),
          )
        }
        onRemoveMeal={(mi) => {
          setMeals(values.meals.filter((_, i) => i !== mi));
          setOpenMeal(-1);
        }}
        onAddMeal={() => {
          setMeals([...values.meals, newMeal(values.meals)]);
          setOpenMeal(values.meals.length);
        }}
        onAddTo={(mi) => {
          setAddTo(mi);
          setPicked(new Set());
          setPickedFoods(new Map());
        }}
        onSave={() => void form.handleSubmit(save)()}
        onCancel={() => {
          if (dirty) setDiscardAsk(true);
          else void navigate(backTo);
        }}
        discardAsk={discardAsk}
        onKeepEditing={() => setDiscardAsk(false)}
        onDiscard={() => {
          setDiscardAsk(false);
          void navigate(backTo);
        }}
      />
      {addTo !== null && values.meals[addTo] && creating === "recipe" && (
        <RecipeBuilderContainer
          recipe={null}
          onClose={() => setCreating(null)}
          onSaved={(r) => {
            setCreating(null);
            setAddTab("recipes");
            setQuery("");
            setPicked(new Set([...picked, rowKey("recipes", r.id)]));
          }}
        />
      )}
      {addTo !== null && values.meals[addTo] && creating === "meal" && (
        <SavedMealBuilderContainer
          meal={null}
          onClose={() => setCreating(null)}
          onSaved={(m) => {
            setCreating(null);
            setAddTab("meals");
            setQuery("");
            setPicked(new Set([...picked, rowKey("meals", m.id)]));
          }}
        />
      )}
      {addTo !== null && values.meals[addTo] && creating === null && (
        <AddToMealDialog
          planName={values.name.trim() || t("webCoachTools:planEditor.newPlan")}
          mealName={
            values.meals[addTo]!.name ||
            t("webCoachTools:planEditor.mealNumber", { number: addTo + 1 })
          }
          tab={addTab}
          query={query}
          rows={rows}
          empty={empty}
          selected={picked}
          offline={!online}
          error={addError}
          amount={amount}
          createLabel={
            addTab === "recipes"
              ? t("webCoachTools:planEditor.createRecipe")
              : addTab === "meals"
                ? t("webCoachTools:planEditor.createSavedMeal")
                : null
          }
          onTab={setAddTab}
          onQuery={setQuery}
          onToggle={(k) => {
            const next = new Set(picked);
            if (next.has(k)) next.delete(k);
            else {
              next.add(k);
              keepFood(k);
            }
            setPicked(next);
          }}
          onOpenAmount={(k) => {
            keepFood(k);
            amountForm.reset({ amount: "1" });
            setAmountKey(k);
          }}
          onCreate={() => setCreating(addTab === "meals" ? "meal" : "recipe")}
          onAdd={addPicked}
          onClose={closeAdd}
        />
      )}
    </>
  );
}

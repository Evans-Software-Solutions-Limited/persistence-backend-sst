import { useId, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { useRewriteNumbers } from "@/lib/useRewriteNumbers";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { CoachSavedMeal } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import { foodName, servingSize } from "../lib/foodPicking";
import {
  listErrorCodes,
  mealServerFields,
  mealItemFromDetail,
  mealItemFromFood,
  mealItemFromRecipe,
  newSavedMealResolver,
  pickedMacros,
  pickedName,
  pickedTotals,
  pickedUnit,
  toSavedMealInput,
  type SavedMealFormValues,
  rewriteAmount,
} from "../lib/libraryNutritionForm";
import { kcalText, macroLine, recipePortion } from "../lib/mealPlans";
import { matchesQuery } from "./mealPlansLibrary";
import { Dialog, Notice } from "../ui/parts";
import {
  PickSearch,
  PickedList,
  type PickRow,
  type PickedRow,
} from "./LibraryBuilderParts";
import { useFoodSearch } from "./useFoodSearch";

type From = "foods" | "recipes";

export interface SavedMealBuilderDialogProps {
  editing: boolean;
  name: string;
  items: PickedRow[];
  nameError: string | null;
  itemsError: string | null;
  from: From;
  query: string;
  results: PickRow[] | null;
  empty: string;
  /** "520 kcal · 40P 60C 12F" */
  total: string;
  busy: boolean;
  offline: boolean;
  /** Edit mode: the meal's foods are still loading. */
  loading: boolean;
  error: string | null;
  onName: (v: string) => void;
  onFrom: (from: From) => void;
  onQuery: (q: string) => void;
  onPick: (id: string) => void;
  onAmount: (key: string, text: string) => void;
  onRemove: (key: string) => void;
  onSave: () => void;
  onClose: () => void;
}

/** New saved meal / Edit a saved meal, in the coach's own library. */
export function SavedMealBuilderDialog(p: SavedMealBuilderDialogProps) {
  const t = useT();
  const id = useId();
  return (
    <Dialog
      title={
        p.editing
          ? t("webCoachTools:savedMeal.editTitle")
          : t("webCoachTools:savedMeal.newTitle")
      }
      onClose={p.onClose}
    >
      <form
        noValidate
        style={{ display: "grid", gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          p.onSave();
        }}
      >
        {p.loading && <p className="sub">{t("common:loadingEllipsis")}</p>}
        {p.offline && (
          <Notice tone="info">{t("webCoachTools:savedMeal.offline")}</Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div>
          <label className="fl" htmlFor={`${id}-name`}>
            {t("webCoachTools:savedMeal.name")}
          </label>
          <input
            id={`${id}-name`}
            className="fld"
            value={p.name}
            placeholder={t("webCoachTools:savedMeal.namePlaceholder")}
            aria-invalid={p.nameError ? "true" : undefined}
            onChange={(e) => p.onName(e.target.value)}
          />
          {p.nameError && (
            <span className="err" role="alert">
              {p.nameError}
            </span>
          )}
        </div>
        <PickedList
          title={t("webCoachTools:savedMeal.foods")}
          rows={p.items}
          amountLabel={t("webCoachTools:savedMeal.servings")}
          empty={t("webCoachTools:savedMeal.foodsEmpty")}
          error={p.itemsError}
          onAmount={p.onAmount}
          onRemove={p.onRemove}
        />
        <PickSearch
          label={
            p.from === "foods"
              ? t("webCoachTools:foodLibrary.searchToAdd")
              : t("webCoachTools:savedMeal.searchRecipes")
          }
          query={p.query}
          rows={p.results}
          empty={p.empty}
          tabs={{
            value: p.from,
            options: [
              ["foods", t("webCoachTools:savedMeal.tabFoods")],
              ["recipes", t("webCoachTools:foodLibrary.yourRecipes")],
            ],
            onChange: (v) => p.onFrom(v as From),
          }}
          onQuery={p.onQuery}
          onPick={p.onPick}
        />
        <div className="kv">
          <span>{t("webCoachTools:foodLibrary.total")}</span>
          <b className="mono">{p.total}</b>
        </div>
        <div className="footer-bar">
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            {t("common:cancel")}
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={p.busy || p.offline || p.loading}
          >
            {p.busy
              ? t("webCoachTools:say.saving")
              : p.editing
                ? t("webCoachTools:savedMeal.save")
                : t("webCoachTools:savedMeal.create")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Create a saved meal from foods and the coach's recipes (`POST /meals`), or
 * edit one with the same form (`PUT /meals/:id` replaces its name and foods
 * and re-totals). A react-hook-form; the API has the final say and its
 * refusals land on the field they name.
 */
export function SavedMealBuilderContainer({
  meal,
  onSaved,
  onClose,
}: {
  /** null: a new saved meal. */
  meal: CoachSavedMeal | null;
  onSaved: (meal: CoachSavedMeal) => void;
  onClose: () => void;
}) {
  const t = useT();
  const api = useCoachApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const editing = meal !== null;
  const detail = useQuery({
    queryKey: ["coach", "saved-meal", meal?.id ?? ""],
    queryFn: () => api.savedMeal(meal!.id),
    enabled: editing,
    networkMode: COACH_NETWORK_MODE,
  });
  const recipes = useQuery({
    queryKey: coachKeys.recipes,
    queryFn: () => api.recipes(),
    networkMode: COACH_NETWORK_MODE,
  });
  const values0 = useMemo<SavedMealFormValues>(
    () => ({
      name: meal?.name ?? "",
      items: (detail.data?.items ?? [])
        .map(mealItemFromDetail)
        .filter((i) => i !== null),
    }),
    [meal, detail.data],
  );
  const form = useForm<SavedMealFormValues>({
    resolver: newSavedMealResolver,
    values: values0,
    resetOptions: { keepDirtyValues: true },
  });
  const values = form.watch();
  const errors = form.formState.errors;
  const submitted = form.formState.isSubmitted;
  useRewriteNumbers((inNewLanguage) =>
    form.setValue(
      "items",
      form.getValues("items").map((i) => rewriteAmount(i, inNewLanguage)),
    ),
  );
  const [from, setFrom] = useState<From>("foods");
  const [query, setQuery] = useState("");
  const search = useFoodSearch(query, from === "foods");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof SavedMealFormValues>(
    k: K,
    v: SavedMealFormValues[K],
  ) =>
    form.setValue(k as never, v as never, {
      shouldDirty: true,
      shouldValidate: submitted,
    });

  async function save(v: SavedMealFormValues) {
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await api.updateSavedMeal(meal.id, toSavedMealInput(v))
        : await api.createSavedMeal(toSavedMealInput(v));
      queryClient.setQueryData<CoachSavedMeal[]>(coachKeys.savedMeals, (old) =>
        editing
          ? (old ?? []).map((m) => (m.id === saved.id ? saved : m))
          : [...(old ?? []), saved],
      );
      void queryClient.invalidateQueries({ queryKey: coachKeys.savedMeals });
      if (editing) {
        void queryClient.invalidateQueries({
          queryKey: ["coach", "saved-meal", meal.id],
        });
      }
      onSaved(saved);
    } catch (e) {
      const code = isCoachApiError(e) ? e.code : null;
      const listError = code ? listErrorCodes()[code] : undefined;
      if (listError) {
        form.setError("items", {
          type: "server",
          message: listError,
        });
        return;
      }
      if (applyServerErrors(e, form.setError, mealServerFields())) return;
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:savedMeal.saveOffline")
          : isCoachApiError(e) && e.status === 404
            ? t("webCoachTools:savedMeal.gone")
            : t("webCoachTools:savedMeal.saveFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  let results: PickRow[] | null;
  let empty: string;
  if (from === "foods") {
    results =
      search.rows?.map((f) => ({
        id: f.id,
        name: foodName(f),
        sub: t("webCoachTools:foodLibrary.per", { size: servingSize(f) }),
        kcal: kcalText(f.kcal),
      })) ?? null;
    empty = search.short
      ? t("webCoachTools:foodLibrary.typeMore")
      : search.failed
        ? online
          ? t("webCoachTools:foodLibrary.searchFailed")
          : t("webCoachTools:foodLibrary.searchOffline")
        : t("webCoachTools:foodLibrary.noFoods");
  } else {
    results = recipes.data
      ? recipes.data
          .filter((r) => matchesQuery(r.name, query))
          .map((r) => ({
            id: r.id,
            name: r.name,
            sub: t("webCoachTools:savedMeal.recipeSub"),
            kcal: kcalText(recipePortion(r).kcal),
          }))
      : recipes.isError
        ? []
        : null;
    empty = query.trim()
      ? t("webCoachTools:savedMeal.noRecipeMatch")
      : t("webCoachTools:savedMeal.noRecipes");
  }

  const totals = pickedTotals(values.items);

  return (
    <SavedMealBuilderDialog
      editing={editing}
      name={values.name}
      items={values.items.map((i, n) => ({
        key: i.key,
        name: pickedName(i),
        amount: i.amount,
        unit: pickedUnit(i),
        kcal: kcalText(pickedMacros(i).kcal),
        error: messageAt(errors, `items.${n}.amount`) ?? null,
      }))}
      nameError={messageAt(errors, "name") ?? null}
      itemsError={messageAt(errors, "items") ?? null}
      from={from}
      query={query}
      results={results}
      empty={empty}
      total={`${kcalText(totals.kcal)} kcal · ${macroLine(totals)}`}
      busy={busy}
      offline={!online}
      loading={editing && detail.isPending}
      error={error}
      onName={(v) => set("name", v)}
      onFrom={setFrom}
      onQuery={setQuery}
      onPick={(id) => {
        const item =
          from === "foods"
            ? (() => {
                const f = search.rows?.find((x) => x.id === id);
                return f ? mealItemFromFood(f) : null;
              })()
            : (() => {
                const r = recipes.data?.find((x) => x.id === id);
                return r ? mealItemFromRecipe(r) : null;
              })();
        if (!item) return;
        set("items", [...values.items, item]);
        setQuery("");
      }}
      onAmount={(key, text) =>
        set(
          "items",
          values.items.map((i) => (i.key === key ? { ...i, amount: text } : i)),
        )
      }
      onRemove={(key) =>
        set(
          "items",
          values.items.filter((i) => i.key !== key),
        )
      }
      onSave={() => void form.handleSubmit(save)()}
      onClose={onClose}
    />
  );
}

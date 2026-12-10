import { useId, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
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
  LIST_ERROR_CODES,
  MEAL_SERVER_FIELDS,
  mealItemFromFood,
  mealItemFromRecipe,
  newSavedMealResolver,
  pickedMacros,
  pickedTotals,
  renameSavedMealResolver,
  toSavedMealInput,
  type SavedMealFormValues,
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
  /** Edit mode: the foods in it, read-only (the API keeps them). */
  contents: string[] | null;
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

/** New saved meal / Rename a saved meal, in the coach's own library. */
export function SavedMealBuilderDialog(p: SavedMealBuilderDialogProps) {
  const id = useId();
  return (
    <Dialog
      title={p.editing ? "Edit saved meal" : "New saved meal"}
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
        {p.offline && (
          <Notice tone="info">
            You’re offline. Saving a meal needs a connection.
          </Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div>
          <label className="fl" htmlFor={`${id}-name`}>
            Meal name
          </label>
          <input
            id={`${id}-name`}
            className="fld"
            value={p.name}
            placeholder="e.g. Chicken wrap and fruit"
            aria-invalid={p.nameError ? "true" : undefined}
            onChange={(e) => p.onName(e.target.value)}
          />
          {p.nameError && (
            <span className="err" role="alert">
              {p.nameError}
            </span>
          )}
        </div>
        {p.editing ? (
          <div style={{ display: "grid", gap: 4 }}>
            <span className="fl">In this meal</span>
            {p.contents === null ? (
              <p className="sub">Loading…</p>
            ) : (
              <p className="hint" style={{ margin: 0 }}>
                {p.contents.length > 0
                  ? p.contents.join(" · ")
                  : "Nothing listed."}
              </p>
            )}
            <p className="hint" style={{ margin: 0 }}>
              Its foods stay as they are; to change them, make a new meal.
            </p>
          </div>
        ) : (
          <>
            <PickedList
              title="Foods"
              rows={p.items}
              amountLabel="Servings"
              empty="Search for a food, or pick one of your recipes."
              error={p.itemsError}
              onAmount={p.onAmount}
              onRemove={p.onRemove}
            />
            <PickSearch
              label={
                p.from === "foods"
                  ? "Search foods to add"
                  : "Search your recipes"
              }
              query={p.query}
              rows={p.results}
              empty={p.empty}
              tabs={{
                value: p.from,
                options: [
                  ["foods", "Foods"],
                  ["recipes", "Your recipes"],
                ],
                onChange: (v) => p.onFrom(v as From),
              }}
              onQuery={p.onQuery}
              onPick={p.onPick}
            />
            <div className="kv">
              <span>Total</span>
              <b className="mono">{p.total}</b>
            </div>
          </>
        )}
        <div className="footer-bar">
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={p.busy || p.offline}
          >
            {p.busy ? "Saving…" : p.editing ? "Save meal" : "Create meal"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Create a saved meal from foods and the coach's recipes (`POST /meals`), or
 * rename one (`PUT /meals/:id` changes only the name). A react-hook-form; the
 * API has the final say and its refusals land on the field they name.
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
    enabled: !editing,
    networkMode: COACH_NETWORK_MODE,
  });
  const values0 = useMemo<SavedMealFormValues>(
    () => ({ name: meal?.name ?? "", items: [] }),
    [meal],
  );
  const form = useForm<SavedMealFormValues>({
    resolver: editing ? renameSavedMealResolver : newSavedMealResolver,
    defaultValues: values0,
  });
  const values = form.watch();
  const errors = form.formState.errors;
  const submitted = form.formState.isSubmitted;
  const [from, setFrom] = useState<From>("foods");
  const [query, setQuery] = useState("");
  const search = useFoodSearch(query, !editing && from === "foods");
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
        ? await api.renameSavedMeal(meal.id, v.name.trim())
        : await api.createSavedMeal(toSavedMealInput(v));
      queryClient.setQueryData<CoachSavedMeal[]>(coachKeys.savedMeals, (old) =>
        editing
          ? (old ?? []).map((m) => (m.id === saved.id ? saved : m))
          : [...(old ?? []), saved],
      );
      void queryClient.invalidateQueries({ queryKey: coachKeys.savedMeals });
      onSaved(saved);
    } catch (e) {
      const code = isCoachApiError(e) ? e.code : null;
      if (code && LIST_ERROR_CODES[code]) {
        form.setError("items", {
          type: "server",
          message: LIST_ERROR_CODES[code],
        });
        return;
      }
      if (applyServerErrors(e, form.setError, MEAL_SERVER_FIELDS)) return;
      setError(
        isCoachApiError(e) && e.offline
          ? "You’re offline. Your meal is still here; save when you’re back online."
          : isCoachApiError(e) && e.status === 404
            ? "This meal isn’t in your library any more."
            : "We couldn’t save this meal. Try again.",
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
        sub: `Per ${servingSize(f)}`,
        kcal: kcalText(f.kcal),
      })) ?? null;
    empty = search.short
      ? "Type at least 2 letters to search foods."
      : search.failed
        ? online
          ? "We couldn’t search foods. Try again."
          : "You’re offline. Food search needs a connection."
        : "No foods match.";
  } else {
    results = recipes.data
      ? recipes.data
          .filter((r) => matchesQuery(r.name, query))
          .map((r) => ({
            id: r.id,
            name: r.name,
            sub: "Your recipe · per portion",
            kcal: kcalText(recipePortion(r).kcal),
          }))
      : recipes.isError
        ? []
        : null;
    empty = query.trim() ? "No recipes match." : "No recipes yet.";
  }

  const t = pickedTotals(values.items);
  const contents = detail.data
    ? detail.data.items.map(
        (i) =>
          (i.food ? foodName(i.food) : i.recipe?.name) ??
          "Food no longer available",
      )
    : null;

  return (
    <SavedMealBuilderDialog
      editing={editing}
      contents={contents}
      name={values.name}
      items={values.items.map((i, n) => ({
        key: i.key,
        name: i.name,
        amount: i.amount,
        unit: i.unit,
        kcal: kcalText(pickedMacros(i).kcal),
        error: messageAt(errors, `items.${n}.amount`) ?? null,
      }))}
      nameError={messageAt(errors, "name") ?? null}
      itemsError={messageAt(errors, "items") ?? null}
      from={from}
      query={query}
      results={results}
      empty={empty}
      total={`${kcalText(t.kcal)} kcal · ${macroLine(t)}`}
      busy={busy}
      offline={!online}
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

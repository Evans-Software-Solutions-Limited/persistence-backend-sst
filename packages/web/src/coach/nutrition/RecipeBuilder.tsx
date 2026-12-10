import { useId, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { isCoachApiError } from "../api/coachApi";
import type { CoachRecipe } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import { foodName, servingSize } from "../lib/foodPicking";
import {
  LIST_ERROR_CODES,
  RECIPE_SERVER_FIELDS,
  editRecipeResolver,
  ingredientFromFood,
  newRecipeResolver,
  perPortion,
  pickedMacros,
  pickedTotals,
  toRecipeInput,
  type RecipeFormValues,
} from "../lib/libraryNutritionForm";
import { kcalText, macroLine } from "../lib/mealPlans";
import { Dialog, Notice } from "../ui/parts";
import {
  PickSearch,
  PickedList,
  type PickRow,
  type PickedRow,
} from "./LibraryBuilderParts";
import { useFoodSearch } from "./useFoodSearch";

export interface RecipeBuilderDialogProps {
  editing: boolean;
  /** Edit mode: "4 ingredients" (the API keeps them as they are). */
  ingredientCount: number | null;
  name: string;
  portions: string;
  instructions: string;
  ingredients: PickedRow[];
  nameError: string | null;
  portionsError: string | null;
  ingredientsError: string | null;
  query: string;
  results: PickRow[] | null;
  empty: string;
  /** "2,448 kcal · 160P 240C 48F" for the whole recipe. */
  total: string;
  /** "612 kcal · 40P 60C 12F" for one portion. */
  portion: string;
  busy: boolean;
  offline: boolean;
  loading: boolean;
  error: string | null;
  onName: (v: string) => void;
  onPortions: (v: string) => void;
  onInstructions: (v: string) => void;
  onQuery: (q: string) => void;
  onPick: (foodId: string) => void;
  onAmount: (key: string, text: string) => void;
  onRemove: (key: string) => void;
  onSave: () => void;
  onClose: () => void;
}

/** New recipe / Edit recipe, in the coach's own library. */
export function RecipeBuilderDialog(p: RecipeBuilderDialogProps) {
  const id = useId();
  return (
    <Dialog
      title={p.editing ? "Edit recipe" : "New recipe"}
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
        {p.loading && <p className="sub">Loading…</p>}
        {p.offline && (
          <Notice tone="info">
            You’re offline. Saving a recipe needs a connection.
          </Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div>
          <label className="fl" htmlFor={`${id}-name`}>
            Recipe name
          </label>
          <input
            id={`${id}-name`}
            className="fld"
            value={p.name}
            placeholder="e.g. Overnight oats"
            aria-invalid={p.nameError ? "true" : undefined}
            onChange={(e) => p.onName(e.target.value)}
          />
          {p.nameError && (
            <span className="err" role="alert">
              {p.nameError}
            </span>
          )}
        </div>
        <div>
          <label className="fl" htmlFor={`${id}-portions`}>
            Portions it makes
          </label>
          <input
            id={`${id}-portions`}
            className="fld mono"
            style={{ width: 96 }}
            inputMode="decimal"
            value={p.portions}
            aria-invalid={p.portionsError ? "true" : undefined}
            onChange={(e) => p.onPortions(e.target.value)}
          />
          {p.portionsError && (
            <span className="err" role="alert">
              {p.portionsError}
            </span>
          )}
        </div>
        {p.editing ? (
          <p className="hint" style={{ margin: 0 }}>
            {p.ingredientCount === null
              ? "Its ingredients stay as they are."
              : `${p.ingredientCount} ${p.ingredientCount === 1 ? "ingredient" : "ingredients"}. They stay as they are; to change them, make a new recipe.`}
          </p>
        ) : (
          <>
            <PickedList
              title="Ingredients"
              rows={p.ingredients}
              amountLabel="Amount"
              empty="Search for a food to add it."
              error={p.ingredientsError}
              onAmount={p.onAmount}
              onRemove={p.onRemove}
            />
            <PickSearch
              label="Search foods to add"
              query={p.query}
              rows={p.results}
              empty={p.empty}
              onQuery={p.onQuery}
              onPick={p.onPick}
            />
          </>
        )}
        <div>
          <label className="fl" htmlFor={`${id}-method`}>
            Method (optional)
          </label>
          <textarea
            id={`${id}-method`}
            className="fld"
            rows={3}
            value={p.instructions}
            onChange={(e) => p.onInstructions(e.target.value)}
          />
        </div>
        {!p.editing && (
          <div>
            <div className="kv">
              <span>A portion</span>
              <b className="mono">{p.portion}</b>
            </div>
            <div className="kv">
              <span>Whole recipe</span>
              <b className="mono">{p.total}</b>
            </div>
          </div>
        )}
        <div className="footer-bar">
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={p.busy || p.offline || p.loading}
          >
            {p.busy ? "Saving…" : p.editing ? "Save recipe" : "Create recipe"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const macrosText = (m: Parameters<typeof macroLine>[0]) =>
  `${kcalText(m.kcal)} kcal · ${macroLine(m)}`;

/**
 * Create a recipe from food search, or edit one's name, portions and method
 * (`PUT /recipes/:id` changes only those). A react-hook-form; the API has the
 * final say and its refusals land on the field they name.
 */
export function RecipeBuilderContainer({
  recipe,
  onSaved,
  onClose,
}: {
  /** null: a new recipe. */
  recipe: CoachRecipe | null;
  onSaved: (recipe: CoachRecipe) => void;
  onClose: () => void;
}) {
  const api = useCoachApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const editing = recipe !== null;
  const detail = useQuery({
    queryKey: ["coach", "recipe", recipe?.id ?? ""],
    queryFn: () => api.recipe(recipe!.id),
    enabled: editing,
    networkMode: COACH_NETWORK_MODE,
  });
  const values0 = useMemo<RecipeFormValues>(
    () => ({
      name: recipe?.name ?? "",
      portions: String(recipe?.servings ?? 1),
      instructions: detail.data?.instructions ?? "",
      ingredients: [],
    }),
    [recipe, detail.data],
  );
  const form = useForm<RecipeFormValues>({
    resolver: editing ? editRecipeResolver : newRecipeResolver,
    mode: "onTouched",
    values: values0,
    resetOptions: { keepDirtyValues: true },
  });
  const values = form.watch();
  const errors = form.formState.errors;
  const submitted = form.formState.isSubmitted;
  const [query, setQuery] = useState("");
  const search = useFoodSearch(query, !editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof RecipeFormValues>(
    k: K,
    v: RecipeFormValues[K],
  ) =>
    form.setValue(k as never, v as never, {
      shouldDirty: true,
      shouldValidate: submitted,
    });

  async function save(v: RecipeFormValues) {
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await api.updateRecipe(recipe.id, {
            name: v.name.trim(),
            servings: toRecipeInput(v).servings,
            instructions: v.instructions.trim(),
          })
        : await api.createRecipe(toRecipeInput(v));
      queryClient.setQueryData<CoachRecipe[]>(coachKeys.recipes, (old) =>
        editing
          ? (old ?? []).map((r) => (r.id === saved.id ? saved : r))
          : [...(old ?? []), saved],
      );
      void queryClient.invalidateQueries({ queryKey: coachKeys.recipes });
      onSaved(saved);
    } catch (e) {
      const code = isCoachApiError(e) ? e.code : null;
      if (code && LIST_ERROR_CODES[code]) {
        form.setError("ingredients", {
          type: "server",
          message: LIST_ERROR_CODES[code],
        });
        return;
      }
      if (applyServerErrors(e, form.setError, RECIPE_SERVER_FIELDS)) return;
      setError(
        isCoachApiError(e) && e.offline
          ? "You’re offline. Your recipe is still here; save when you’re back online."
          : isCoachApiError(e) && e.status === 404
            ? "This recipe isn’t in your library any more."
            : "We couldn’t save this recipe. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const rowError = (i: number) =>
    messageAt(errors, `ingredients.${i}.amount`) ?? null;
  const results: PickRow[] | null =
    search.rows?.map((f) => ({
      id: f.id,
      name: foodName(f),
      sub: `Per ${servingSize(f)}`,
      kcal: kcalText(f.kcal),
    })) ?? null;

  return (
    <RecipeBuilderDialog
      editing={editing}
      ingredientCount={detail.data ? detail.data.ingredients.length : null}
      name={values.name}
      portions={values.portions}
      instructions={values.instructions}
      ingredients={values.ingredients.map((i, n) => ({
        key: i.key,
        name: i.name,
        amount: i.amount,
        unit: i.unit,
        kcal: kcalText(pickedMacros(i).kcal),
        error: rowError(n),
      }))}
      nameError={messageAt(errors, "name") ?? null}
      portionsError={messageAt(errors, "portions") ?? null}
      ingredientsError={messageAt(errors, "ingredients") ?? null}
      query={query}
      results={results}
      empty={
        search.short
          ? "Type at least 2 letters to search foods."
          : search.failed
            ? online
              ? "We couldn’t search foods. Try again."
              : "You’re offline. Food search needs a connection."
            : "No foods match."
      }
      total={macrosText(pickedTotals(values.ingredients))}
      portion={macrosText(perPortion(values))}
      busy={busy}
      offline={!online}
      loading={editing && detail.isPending}
      error={error}
      onName={(v) => set("name", v)}
      onPortions={(v) => set("portions", v)}
      onInstructions={(v) => set("instructions", v)}
      onQuery={setQuery}
      onPick={(foodId) => {
        const f = search.rows?.find((x) => x.id === foodId);
        if (!f) return;
        set("ingredients", [...values.ingredients, ingredientFromFood(f)]);
        setQuery("");
      }}
      onAmount={(key, text) =>
        set(
          "ingredients",
          values.ingredients.map((i) =>
            i.key === key ? { ...i, amount: text } : i,
          ),
        )
      }
      onRemove={(key) =>
        set(
          "ingredients",
          values.ingredients.filter((i) => i.key !== key),
        )
      }
      onSave={() => void form.handleSubmit(save)()}
      onClose={onClose}
    />
  );
}

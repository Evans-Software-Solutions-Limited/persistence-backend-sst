import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router } from "expo-router";
import { useRecipeDraft } from "@/state/recipe-draft";
import {
  computeRecipeDraftMacros,
  perServingDivisor,
  type MacroSum,
} from "@/domain/services";
import { toGrams } from "@/domain/services/units";
import type {
  CreateRecipeInput,
  Food,
  Recipe,
  RecipeIngredientInput,
} from "@/domain/models/nutrition";
import { sameRecipeIngredients } from "@/domain/services/libraryEdit";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCreateRecipe } from "@/ui/hooks/useCreateRecipe";
import { useUpdateRecipe } from "@/ui/hooks/useUpdateRecipe";
import { useSearchFoods } from "@/ui/hooks/useSearchFoods";
import { useResolveIngredient } from "@/ui/hooks/useResolveIngredient";
import { useEstimateRecipe } from "@/ui/hooks/useEstimateRecipe";
import { useNutritionAiGate } from "@/ui/hooks/useNutritionAiGate";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  RecipeCreatePresenter,
  type IngredientRowVM,
} from "@/ui/presenters/RecipeCreatePresenter";
import { useT } from "@/ui/hooks/useT";

/**
 * <RecipeCreateContainer> — the manual create-recipe form's data layer
 * (recipes.jsx `CreateRecipeManual`; Recipes AI PR3 § D). Every creation path
 * lands here: a direct "Create a recipe" tap starts blank; Import-from-URL /
 * Snap-a-recipe pre-fill via `useRecipeDraft` — this container reads the seed
 * ONCE (via lazy `useState` initializers, so it applies before first paint)
 * then clears the store so a later blank visit doesn't inherit stale state.
 *
 * Owns: row CRUD, per-row inline food search (`useSearchFoods`, one active
 * row at a time), AI ingredient resolve on a search miss (`useResolveIngredient`,
 * gated by `useNutritionAiGate`), the live client-side macro total
 * (`computeRecipeDraftMacros`), and the save (`useCreateRecipe`).
 *
 * Edit mode (`editing`, from `RecipeEditContainer`): the same form, seeded
 * from the stored recipe and its ingredients; Save sends the whole recipe to
 * `PUT /recipes/:id` through the offline queue (`useUpdateRecipe`) — the same
 * body the coach web sends. While the ingredient list is unchanged the
 * stored totals show (an imported / AI total survives a rename), as the
 * server keeps them.
 *
 * Implements: specs/milestones (Recipes AI PR3 brief) § D. Create-recipe form
 */

type RowState = {
  id: string;
  name: string;
  quantity: number | null;
  unit: string;
  foodId: string | null;
  foodName: string | null;
};

function emptyRow(id: string): RowState {
  return {
    id,
    name: "",
    quantity: null,
    unit: "",
    foodId: null,
    foodName: null,
  };
}

/**
 * Link a row to a food (manual search pick or AI resolve). Linking identifies
 * the food; it does not change the recipe's amount (PER-78). The row keeps its
 * quantity, its text and any unit it has — previously a row with no amount took the food's
 * reference serving (usually 100 g), so an imported "400g chicken" line, read
 * with no quantity, silently became 100 g. A row still without an amount stays
 * that way: the empty amount field is the prompt, and Save waits for it.
 */
function linkRowToFood(row: RowState, food: Food): RowState {
  // A mass amount (an imported "400g") can't be converted to a food measured
  // by count ("1 piece"): the serving maths would fall back to 400 pieces.
  // Clear it and take the food's unit, so Save waits for an amount the
  // nutrition can use.
  const massRow = row.quantity !== null && toGrams(1, row.unit) !== null;
  const massFood = toGrams(1, food.servingUnit) !== null;
  const mismatch = massRow && !massFood;
  return {
    ...row,
    foodId: food.id,
    foodName: food.name,
    name: row.name.trim() ? row.name : food.name,
    quantity: mismatch ? null : row.quantity,
    // A blank unit only names what the amount field is measured in; it
    // leaves the amount itself alone.
    unit: mismatch || !row.unit ? food.servingUnit : row.unit,
  };
}

/** A linked row needs a positive amount before its nutrition can count. */
function linkedRowMissingAmount(row: RowState): boolean {
  return row.foodId !== null && !(row.quantity !== null && row.quantity > 0);
}

/** Held in state as keys, so a shown message follows the language. */
const RESOLVE_LIMIT_MESSAGE = "fuel:recipe.form.aiLimit";
const RESOLVE_GENERIC_MESSAGE = "fuel:recipe.form.aiFailed";
type ResolveMessageKey =
  | typeof RESOLVE_LIMIT_MESSAGE
  | typeof RESOLVE_GENERIC_MESSAGE;

/** The form's rows as the API's ingredient list (blank rows dropped). */
function toIngredientInputs(
  rows: readonly RowState[],
): RecipeIngredientInput[] {
  return rows
    .filter((r) => r.foodId !== null || r.name.trim().length > 0)
    .map((r, i) =>
      r.foodId
        ? {
            foodId: r.foodId,
            quantity: r.quantity ?? 1,
            unit: r.unit || "",
            sortOrder: i,
          }
        : {
            customName: r.name.trim(),
            quantity: r.quantity ?? 1,
            unit: r.unit || "",
            sortOrder: i,
          },
    );
}

export function RecipeCreateContainer({
  editing = null,
}: {
  /** The stored recipe (with its ingredients) to edit; null creates one. */
  editing?: Recipe | null;
} = {}) {
  const t = useT();
  const { storage } = useAdapters();
  const createRecipe = useCreateRecipe();
  const updateRecipe = useUpdateRecipe();
  const resolveIngredient = useResolveIngredient();
  const estimateRecipe = useEstimateRecipe();
  const aiGate = useNutritionAiGate();

  const nextRowIdRef = useRef(0);
  const nextRowId = useCallback(() => {
    const id = `row-${nextRowIdRef.current}`;
    nextRowIdRef.current += 1;
    return id;
  }, []);

  const [name, setName] = useState(() =>
    editing ? editing.name : (useRecipeDraft.getState().seed?.title ?? ""),
  );
  const [servings, setServings] = useState<number | null>(() =>
    editing
      ? editing.servings
      : (useRecipeDraft.getState().seed?.servings ?? null),
  );
  const [instructions, setInstructions] = useState(() =>
    editing
      ? (editing.instructions ?? "")
      : (useRecipeDraft.getState().seed?.instructions ?? ""),
  );
  const [rows, setRows] = useState<RowState[]>(() => {
    if (editing) {
      return editing.ingredients
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((ing) => {
          const food = ing.foodId
            ? (ing.food ?? storage.getCachedFoodById(ing.foodId))
            : null;
          return {
            id: nextRowId(),
            name: ing.customName ?? food?.name ?? "",
            quantity: ing.quantity,
            unit: ing.unit,
            foodId: ing.foodId,
            foodName: ing.foodId ? (food?.name ?? null) : null,
          };
        });
    }
    const seed = useRecipeDraft.getState().seed;
    if (seed && seed.ingredients.length > 0) {
      return seed.ingredients.map((ing) => ({
        id: nextRowId(),
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit ?? "",
        foodId: null,
        foodName: null,
      }));
    }
    return [emptyRow(nextRowId())];
  });

  // Recipe-import macros fix — consume the import seed's scraped nutrition
  // (per-serving) as a WHOLE-recipe `providedTotals`, and carry the seed's
  // source/sourceUrl through to the save payload. Only an "import" seed
  // (RecipeImportContainer) sets `source`/`sourceUrl`/`nutrition` at all — a
  // direct "Create a recipe" visit or a Snap-a-recipe seed stays "manual".
  const [providedTotals, setProvidedTotals] = useState<MacroSum | null>(() => {
    if (editing) return null;
    const seed = useRecipeDraft.getState().seed;
    if (!seed || seed.source !== "import" || !seed.nutrition) return null;
    const multiplier = seed.servings ?? 1;
    const n = seed.nutrition;
    return {
      kcal: (n.kcal ?? 0) * multiplier,
      proteinG: (n.proteinG ?? 0) * multiplier,
      carbsG: (n.carbsG ?? 0) * multiplier,
      fatG: (n.fatG ?? 0) * multiplier,
    };
  });
  const [source] = useState<NonNullable<CreateRecipeInput["source"]>>(() => {
    if (editing) return "manual";
    const seedSource = useRecipeDraft.getState().seed?.source;
    if (seedSource === "import")
      return useRecipeDraft.getState().seed?.extractionMethod === "ai"
        ? "ai_extracted"
        : "url_import";
    if (seedSource === "snap") return "ai_extracted";
    return "manual";
  });
  const [extractionMethod] = useState(() =>
    editing ? undefined : useRecipeDraft.getState().seed?.extractionMethod,
  );
  const [sourceUrl] = useState<string | undefined>(() =>
    editing
      ? undefined
      : (useRecipeDraft.getState().seed?.sourceUrl ?? undefined),
  );

  // Read once — clear immediately after the initial render so a later blank
  // visit to this same route never inherits a stale seed.
  useEffect(() => {
    useRecipeDraft.getState().clear();
  }, []);

  const [activeSearchRowId, setActiveSearchRowId] = useState<string | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const search = useSearchFoods(activeSearchRowId ? searchQuery : "");

  const [resolvingRowId, setResolvingRowId] = useState<string | null>(null);
  const [rowMessages, setRowMessages] = useState<
    Record<string, ResolveMessageKey>
  >({});
  const pendingResolveRowIdRef = useRef<string | null>(null);

  const [saving, setSaving] = useState(false);

  const onAddRow = useCallback(() => {
    setRows((prev) => [...prev, emptyRow(nextRowId())]);
  }, [nextRowId]);

  const onRemoveRow = useCallback((id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    setActiveSearchRowId((current) => (current === id ? null : current));
  }, []);

  const onChangeRowName = useCallback((id: string, newName: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        // Editing the name after a link diverges from the linked food —
        // unlink rather than leave a stale foodId pointing at mismatched text.
        if (r.foodId !== null) {
          return { ...r, name: newName, foodId: null, foodName: null };
        }
        return { ...r, name: newName };
      }),
    );
  }, []);

  const onChangeRowQuantity = useCallback(
    (id: string, quantity: number | null) => {
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, quantity } : r)),
      );
    },
    [],
  );

  const onChangeRowUnit = useCallback((id: string, unit: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, unit } : r)));
  }, []);

  const onOpenRowSearch = useCallback(
    (id: string) => {
      const row = rows.find((r) => r.id === id);
      setActiveSearchRowId(id);
      setSearchQuery(row?.name ?? "");
    },
    [rows],
  );

  const onCloseRowSearch = useCallback(() => {
    setActiveSearchRowId(null);
    setSearchQuery("");
  }, []);

  const onLinkFood = useCallback((id: string, food: Food) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? linkRowToFood(r, food) : r)),
    );
    // Linking a food switches the recipe back into ingredient-derived mode —
    // any AI/import whole-recipe total no longer reflects the current rows.
    setProvidedTotals(null);
    setActiveSearchRowId(null);
    setSearchQuery("");
  }, []);

  const onCreateWithAi = useCallback(
    async (id: string) => {
      const row = rows.find((r) => r.id === id);
      if (!row) return;
      if (!aiGate.allowed) {
        aiGate.gateProps.onUpgrade();
        return;
      }
      const ingredientName = (row.name || searchQuery).trim();
      if (!ingredientName) return;
      setRowMessages((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      pendingResolveRowIdRef.current = id;
      setResolvingRowId(id);
      const food = await resolveIngredient.mutate(ingredientName);
      setResolvingRowId(null);
      if (food) {
        pendingResolveRowIdRef.current = null;
        // The AI-resolved food is brand new server-side — cache it locally so
        // the live macro total (and a later `useCreateRecipe` optimistic
        // total) can resolve it, exactly like `useSearchFoods` already does
        // for a manually-picked search result.
        storage.cacheFoods([food]);
        // A late AI answer must not land on a row the user has since renamed
        // or linked by hand (PER-78); a deleted row simply isn't matched.
        setRows((prev) =>
          prev.map((r) =>
            r.id === id && r.foodId === null && r.name === row.name
              ? linkRowToFood(r, food)
              : r,
          ),
        );
        setProvidedTotals(null);
        setActiveSearchRowId(null);
        setSearchQuery("");
      }
      // On failure `pendingResolveRowIdRef` stays set — the effect below
      // attributes the message once the hook's `error` state lands (avoids
      // reading the stale `resolveIngredient` closure captured at call time).
    },
    [rows, aiGate, searchQuery, resolveIngredient, storage],
  );

  useEffect(() => {
    const err: ApiError | null = resolveIngredient.error;
    const rowId = pendingResolveRowIdRef.current;
    if (!err || !rowId) return;
    setRowMessages((prev) => ({
      ...prev,
      [rowId]:
        err.status === 429 ? RESOLVE_LIMIT_MESSAGE : RESOLVE_GENERIC_MESSAGE,
    }));
    pendingResolveRowIdRef.current = null;
  }, [resolveIngredient.error]);

  const derivedMacroTotal = useMemo(
    () =>
      computeRecipeDraftMacros(
        rows.map((r) => ({
          foodId: r.foodId,
          quantity: r.quantity,
          unit: r.unit,
        })),
        (foodId) => storage.getCachedFoodById(foodId),
      ),
    [rows, storage],
  );
  // Editing with the stored list unchanged: the stored totals stand (the
  // server keeps them), so an imported / AI total doesn't drop to the sum of
  // the linked foods just because the name changed.
  const storedTotal: MacroSum | null = useMemo(() => {
    if (!editing) return null;
    if (!sameRecipeIngredients(editing.ingredients, toIngredientInputs(rows)))
      return null;
    return {
      kcal: editing.totalKcal ?? 0,
      proteinG: editing.totalProteinG ?? 0,
      carbsG: editing.totalCarbsG ?? 0,
      fatG: editing.totalFatG ?? 0,
    };
  }, [editing, rows]);
  // A whole-recipe total (import scrape or AI estimate) takes precedence over
  // the ingredient-derived sum — see `providedTotals` / `onEstimateWholeRecipe`.
  const wholeRecipeMacroTotal =
    providedTotals ?? storedTotal ?? derivedMacroTotal;
  // DISPLAY only: the pills show PER-SERVING macros (whole-recipe total ÷
  // servings, guarded) so they read consistently with the recipe detail/
  // library per-serving fix — the value actually POSTed on save
  // (`providedTotals`, whole-recipe) is untouched.
  const perServingDiv = perServingDivisor(servings);
  const macroTotal: MacroSum = {
    kcal: Math.round(wholeRecipeMacroTotal.kcal / perServingDiv),
    proteinG: Math.round(wholeRecipeMacroTotal.proteinG / perServingDiv),
    carbsG: Math.round(wholeRecipeMacroTotal.carbsG / perServingDiv),
    fatG: Math.round(wholeRecipeMacroTotal.fatG / perServingDiv),
  };

  const [estimateMessage, setEstimateMessage] =
    useState<ResolveMessageKey | null>(null);
  const pendingEstimateRef = useRef(false);

  const onEstimateWholeRecipe = useCallback(async () => {
    if (!aiGate.allowed) {
      aiGate.gateProps.onUpgrade();
      return;
    }
    setEstimateMessage(null);
    // Feed the AI the structured quantity/unit when the user set them (import
    // seeds embed the amount in the free-text name; manually-added rows keep it
    // in quantity/unit) so a whole-recipe estimate isn't left guessing amounts.
    const ingredients = rows
      .map((r) => {
        const label = (r.foodName || r.name).trim();
        if (!label) return "";
        const amount =
          r.quantity !== null
            ? `${r.quantity}${r.unit ? ` ${r.unit}` : ""} `
            : "";
        return `${amount}${label}`;
      })
      .filter((s) => s.length > 0);
    pendingEstimateRef.current = true;
    const result = await estimateRecipe.mutate({
      name: name.trim(),
      ingredients,
      servings: servings ?? undefined,
    });
    if (result) {
      pendingEstimateRef.current = false;
      setProvidedTotals({
        kcal: result.kcal,
        proteinG: result.proteinG,
        carbsG: result.carbsG,
        fatG: result.fatG,
      });
    }
    // On failure `pendingEstimateRef` stays set — the effect below attributes
    // the message once the hook's `error` state lands (avoids reading the
    // stale `estimateRecipe` closure captured at call time — same reasoning
    // as `onCreateWithAi`'s `pendingResolveRowIdRef`).
  }, [aiGate, rows, name, servings, estimateRecipe]);

  useEffect(() => {
    const err: ApiError | null = estimateRecipe.error;
    if (!err || !pendingEstimateRef.current) return;
    setEstimateMessage(
      err.status === 429 ? RESOLVE_LIMIT_MESSAGE : RESOLVE_GENERIC_MESSAGE,
    );
    pendingEstimateRef.current = false;
  }, [estimateRecipe.error]);

  const validRows = useMemo(
    () => rows.filter((r) => r.foodId !== null || r.name.trim().length > 0),
    [rows],
  );
  // A linked ingredient without an amount would save as "1" of nothing in
  // particular (PER-78), so Save waits until each one has an amount.
  const canSave =
    name.trim().length > 0 &&
    validRows.length > 0 &&
    !validRows.some(linkedRowMissingAmount) &&
    !saving;

  const onBack = useCallback(() => router.back(), []);

  const leaveAfterSave = useLeaveAfterSave();
  const onSave = useCallback(async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const ingredients = toIngredientInputs(validRows);
      const trimmedInstructions = instructions.trim();
      if (editing) {
        // The whole recipe, as the coach web sends it: the server replaces
        // the list and re-totals (`PUT /recipes/:id`).
        const saved = await updateRecipe.mutate(editing, {
          name: name.trim(),
          servings: servings ?? 1,
          instructions: trimmedInstructions,
          ingredients,
          ...(providedTotals !== null ? { providedTotals } : {}),
        });
        if (saved) leaveAfterSave(() => router.back());
        return;
      }
      const recipe = await createRecipe.mutate({
        name: name.trim(),
        servings: servings ?? 1,
        instructions:
          trimmedInstructions.length > 0 ? trimmedInstructions : undefined,
        ingredients,
        source,
        ...(sourceUrl !== undefined ? { sourceUrl } : {}),
        ...(providedTotals !== null ? { providedTotals } : {}),
      });
      if (recipe) {
        leaveAfterSave(() =>
          router.replace(`/(app)/fuel/recipe/${recipe.id}` as never),
        );
      }
    } finally {
      setSaving(false);
    }
  }, [
    canSave,
    validRows,
    name,
    servings,
    instructions,
    editing,
    updateRecipe,
    createRecipe,
    source,
    sourceUrl,
    providedTotals,
    leaveAfterSave,
  ]);

  const rowVMs: IngredientRowVM[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    quantity: r.quantity,
    unit: r.unit,
    foodId: r.foodId,
    foodName: r.foodName,
  }));

  return (
    <RecipeCreatePresenter
      mode={editing ? "edit" : "create"}
      extractionMethod={extractionMethod}
      name={name}
      onNameChange={setName}
      servings={servings}
      onServingsChange={setServings}
      instructions={instructions}
      onInstructionsChange={setInstructions}
      rows={rowVMs}
      onAddRow={onAddRow}
      onRemoveRow={onRemoveRow}
      onChangeRowName={onChangeRowName}
      onChangeRowQuantity={onChangeRowQuantity}
      onChangeRowUnit={onChangeRowUnit}
      activeSearchRowId={activeSearchRowId}
      searchQuery={searchQuery}
      searchResults={search.results}
      isSearching={search.isSearching}
      onOpenRowSearch={onOpenRowSearch}
      onCloseRowSearch={onCloseRowSearch}
      onSearchQueryChange={setSearchQuery}
      onLinkFood={onLinkFood}
      onCreateWithAi={(id) => void onCreateWithAi(id)}
      resolvingRowId={resolvingRowId}
      rowMessages={Object.fromEntries(
        Object.entries(rowMessages).map(([id, key]) => [id, t(key)]),
      )}
      macroTotal={macroTotal}
      macrosProvided={providedTotals !== null}
      onEstimateWholeRecipe={() => void onEstimateWholeRecipe()}
      isEstimatingRecipe={estimateRecipe.isEstimating}
      estimateRecipeMessage={
        estimateMessage === null ? null : t(estimateMessage)
      }
      canSave={canSave}
      isSaving={saving}
      onSave={() => void onSave()}
      onBack={onBack}
    />
  );
}

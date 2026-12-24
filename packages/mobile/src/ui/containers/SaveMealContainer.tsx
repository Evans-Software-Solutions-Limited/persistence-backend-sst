import { useCallback, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCreateMeal } from "@/ui/hooks/useCreateMeal";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { localDayISO, plainNumber } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import {
  displayDefaultName,
  nameToStore,
} from "@/domain/services/userMeals.service";
import {
  MEAL_SLOTS,
  entryShownLabel,
  type EntryNameLookups,
} from "@/domain/services";
import type { MealItemInput, NutritionEntry } from "@/domain/models/nutrition";
import {
  SaveMealPresenter,
  type SaveMealRowVM,
} from "@/ui/presenters/SaveMealPresenter";

/**
 * <SaveMealContainer> — "Save a meal" quick-save (recipes.jsx
 * `CreateMealManual`). Reads today + yesterday's cached day aggregate (same
 * cache `QuickAddSheetContainer`'s "from yesterday" affordance reads —
 * `storage.getCachedFuelToday`), presents every logged entry across both
 * days as a selectable row, and creates a meal from the ticked ones via
 * `useCreateMeal`.
 *
 * Implements: specs/milestones (Fuel → Recipes PR1 brief) § <SaveMealContainer>
 */

/** YYYY-MM-DD for the day before `dayIso` (UTC-anchored — mirrors
 * QuickAddSheetContainer's `previousDayISO`). */
function previousDayISO(dayIso: string): string {
  const d = new Date(`${dayIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

type CandidateRow = { entry: NutritionEntry; label: string };

export function SaveMealContainer() {
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const { mutate: createMeal } = useCreateMeal();

  // PER-132: a meal's ⋯ → "Save as a meal" opens this with that meal's
  // entries ticked and its name filled in.
  const params = useLocalSearchParams<{ entryIds?: string; name?: string }>();
  // Null until edited: a default name is shown translated, saved as stored.
  const [typedName, setName] = useState<string | null>(null);
  const prefill = typeof params.name === "string" ? params.name : "";
  const name = typedName ?? displayDefaultName(prefill);
  const savedName = nameToStore(typedName, prefill);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        typeof params.entryIds === "string" && params.entryIds.length > 0
          ? params.entryIds.split(",")
          : [],
      ),
  );
  const [isSaving, setIsSaving] = useState(false);

  const lookups: EntryNameLookups = useMemo(
    () => ({
      food: (fid) => storage.getCachedFoodById(fid)?.name,
      recipe: (rid) =>
        userId
          ? (storage.getCachedRecipe(userId, rid)?.name ?? undefined)
          : undefined,
      // Meal-referenced entries are filtered out of `candidates` below (a
      // MealItemInput can only ref a food/recipe), so `entryShownLabel`
      // never reaches the `mealId` branch and this resolver is never called.
      // Kept only because `EntryNameLookups` requires the field.
      meal: () => undefined,
    }),
    [storage, userId],
  );

  const candidates: CandidateRow[] = useMemo(() => {
    if (!userId) return [];
    const todayIso = localDayISO();
    const yesterdayIso = previousDayISO(todayIso);
    const days: { iso: string; label: string }[] = [
      { iso: todayIso, label: t("fuel:mealsDay.today") },
      { iso: yesterdayIso, label: t("fuel:mealsDay.yesterday") },
    ];
    const rows: CandidateRow[] = [];
    for (const day of days) {
      const aggregate = storage.getCachedFuelToday(userId, day.iso);
      if (!aggregate) continue;
      for (const slot of MEAL_SLOTS) {
        for (const entry of aggregate.entriesBySlot[slot.slot]) {
          // A meal item can only reference a food or a recipe (MealItemInput
          // carries no mealId, and macros materialise from those refs). Skip
          // entries with neither — a saved-meal log (mealId-only) or an
          // AI/custom macro entry — so we never build a ref-less item that the
          // backend would persist as a junk row contributing 0 macros.
          if (!entry.foodId && !entry.recipeId) continue;
          const itemName = entryShownLabel(entry, lookups);
          rows.push({
            entry,
            label: t("fuel:mealsSave.row", {
              day: day.label,
              slot: t(`fuel:slot.${slot.slot}`),
              name: itemName,
              kcal: plainNumber(entry.kcal),
            }),
          });
        }
      }
    }
    return rows;
  }, [storage, userId, lookups, t]);

  const rows: SaveMealRowVM[] = useMemo(
    () =>
      candidates.map((c) => ({
        entryId: c.entry.id,
        label: c.label,
        selected: selectedIds.has(c.entry.id),
      })),
    [candidates, selectedIds],
  );

  const onToggleRow = useCallback((entryId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  }, []);

  // Only ticks on rows shown count: ids passed in from a meal's ⋯ menu may
  // name entries that can't be saved (Inspector Brad, #550).
  const canSave =
    name.trim().length > 0 &&
    candidates.some((c) => selectedIds.has(c.entry.id));

  const onBack = useCallback(() => router.back(), []);

  const leaveAfterSave = useLeaveAfterSave();
  const onSave = useCallback(async () => {
    if (!canSave) return;
    const selected = candidates.filter((c) => selectedIds.has(c.entry.id));
    const items: MealItemInput[] = selected.map((c, i) => ({
      foodId: c.entry.foodId ?? undefined,
      recipeId: c.entry.recipeId ?? undefined,
      servings: c.entry.servings,
      sortOrder: i,
    }));
    setIsSaving(true);
    try {
      const meal = await createMeal({ name: savedName.trim(), items });
      if (meal !== null) leaveAfterSave(() => router.back());
    } finally {
      setIsSaving(false);
    }
  }, [canSave, candidates, selectedIds, savedName, createMeal, leaveAfterSave]);

  return (
    <SaveMealPresenter
      name={name}
      onNameChange={setName}
      rows={rows}
      onToggleRow={onToggleRow}
      canSave={canSave}
      isSaving={isSaving}
      onSave={() => void onSave()}
      onBack={onBack}
    />
  );
}

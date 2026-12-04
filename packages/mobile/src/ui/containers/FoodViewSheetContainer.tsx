import { useCallback, useEffect, useMemo, useState } from "react";
import * as Haptics from "expo-haptics";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useEditEntry } from "@/ui/hooks/useEditEntry";
import { useDeleteEntry } from "@/ui/hooks/useDeleteEntry";
import { foodViewFields, useFoodPortion } from "@/ui/hooks/useFoodPortion";
import { flattenFuelEntries, MEAL_SLOTS } from "@/domain/services";
import {
  entryBasis,
  foodBasis,
  foodSourceLine,
  initialPortion,
  type FoodPortion,
} from "@/domain/services/foodView.service";
import { userMealIdForEntry } from "@/domain/services/userMeals.service";
import type { NutritionEntry } from "@/domain/models/nutrition";
import { FoodViewSheetPresenter } from "@/ui/presenters/fuel/FoodViewPresenter";

/**
 * <FoodViewSheetContainer> — root-mounted N3 food view for a logged entry
 * (PER-173). Tapping a row on the Fuel Log opens it with the entry's serving
 * and amount; ✓ saves a changed amount (optimistic, queued `PUT`), and
 * "Remove from <meal>" deletes the entry (optimistic, queued `DELETE`).
 *
 * The meal is shown but not changed here: `PUT /nutrition/entries/:id` can't
 * move an entry to another of Your meals (it takes no `userMealId`).
 */

/** Servings saved to 4 places, so 1/3 of a pack doesn't read as a change. */
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export function FoodViewSheetContainer() {
  const sheet = useFuelSheets((s) => s.sheet);
  const entryId = useFuelSheets((s) => s.foodEntryId);
  const title = useFuelSheets((s) => s.foodTitle);
  const date = useFuelSheets((s) => s.date);
  const close = useFuelSheets((s) => s.close);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const visible = sheet === "food";

  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const { meals } = useUserMeals(visible);
  const editEntry = useEditEntry();
  const deleteEntry = useDeleteEntry();

  // The entry as it was when the view opened. Held, so a refresh behind the
  // sheet can't swap it out mid-edit.
  const [entry, setEntry] = useState<NutritionEntry | null>(null);
  useEffect(() => {
    if (!visible || !entryId || !userId) return;
    const day = storage.getCachedFuelToday(userId, date);
    setEntry(
      (day ? flattenFuelEntries(day) : []).find((e) => e.id === entryId) ??
        null,
    );
  }, [visible, entryId, userId, date, storage]);

  const food = useMemo(
    () => (entry?.foodId ? storage.getCachedFoodById(entry.foodId) : null),
    [entry, storage],
  );
  const basis = useMemo(
    () => (entry ? (food ? foodBasis(food) : entryBasis(entry)) : null),
    [entry, food],
  );
  const portion = useFoodPortion(basis);
  const { reset } = portion;

  useEffect(() => {
    if (!visible || !entry || !basis) return;
    const start = initialPortion(basis, entry.servings);
    reset(start.key, start.amount);
    // Only when a new entry opens: a later re-render must not wipe typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, entry]);

  const mealId = entry ? userMealIdForEntry(entry, meals) : null;
  const mealLabel =
    meals.find((m) => m.id === mealId)?.name ??
    MEAL_SLOTS.find((s) => s.slot === entry?.mealSlot)?.label ??
    "";

  const onClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);

  const save = useCallback(
    (p: FoodPortion) => {
      if (!entry) return;
      const servings = round4(p.servings);
      if (servings === round4(entry.servings)) {
        close();
        return;
      }
      void Haptics.selectionAsync();
      void editEntry
        .mutate({
          id: entry.id,
          date,
          input: {
            servings,
            kcal: p.macros.kcal,
            proteinG: p.macros.proteinG,
            carbsG: p.macros.carbsG,
            fatG: p.macros.fatG,
          },
        })
        .then(notifyMutated);
      notifyMutated();
      close();
    },
    [entry, date, editEntry, notifyMutated, close],
  );

  const onRemove = useCallback(() => {
    if (!entry) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    void deleteEntry.mutate({ id: entry.id, date }).then(notifyMutated);
    notifyMutated();
    close();
  }, [entry, date, deleteEntry, notifyMutated, close]);

  if (!basis || !entry) {
    // Nothing to show until the entry loads; keep the sheet mounted so the
    // slide-out still animates.
    return null;
  }

  return (
    <FoodViewSheetPresenter
      visible={visible}
      onClose={onClose}
      onRemove={onRemove}
      title={title}
      source={foodSourceLine({ scanned: false, food, entry })}
      {...foodViewFields(basis, portion)}
      meals={mealId ? [{ key: mealId, label: mealLabel }] : []}
      mealKey={mealId ?? ""}
      mealLabel={mealLabel}
      confirmLabel="Save"
      onConfirm={() => portion.submit(save)}
      canConfirm={portion.valid}
    />
  );
}

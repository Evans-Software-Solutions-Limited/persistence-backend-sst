import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "@persistence/i18n";
import * as Haptics from "expo-haptics";
import { useFuelSheets } from "@/state/fuel-sheets";
import { showPopUp } from "@/ui/components/foundation";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useEditEntry } from "@/ui/hooks/useEditEntry";
import { useDeleteEntry } from "@/ui/hooks/useDeleteEntry";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { useT } from "@/ui/hooks/useT";
import { foodViewFields, useFoodPortion } from "@/ui/hooks/useFoodPortion";
import { flattenFuelEntries, MEAL_SLOTS } from "@/domain/services";
import {
  entryBasis,
  foodBasis,
  foodSourceLine,
  initialPortion,
  resolveLoggedEntry,
  type FoodPortion,
} from "@/domain/services/foodView.service";
import {
  displayDefaultName,
  shownEntryName,
  userMealIdForEntry,
} from "@/domain/services/userMeals.service";
import type { NutritionEntry } from "@/domain/models/nutrition";
import { FoodViewSheetPresenter } from "@/ui/presenters/fuel/FoodViewPresenter";

/**
 * <FoodViewSheetContainer> — root-mounted N3 food view for a logged entry
 * (PER-173). Tapping a row on the Fuel Log opens it with the entry's serving
 * and amount; ✓ saves a changed amount (optimistic, queued `PUT`), and
 * "Remove from <meal>" deletes the entry (optimistic, queued `DELETE`).
 *
 * The view keeps a copy of the entry from when it opened, but Save and Remove
 * aim at the id the entry has in the cache when they're tapped: the create
 * may have synced meanwhile and swapped its `local-…` id for the server's
 * (`resolveLoggedEntry`). Opening finds the tapped row the same way. If the
 * entry has gone, the view closes and says so.
 *
 * The meal is shown but not changed here: `PUT /nutrition/entries/:id` can't
 * move an entry to another of Your meals (it takes no `userMealId`).
 */

/** Servings saved to 4 places, so 1/3 of a pack doesn't read as a change. */
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** The view's entry has gone from the day: close, and say so. */
function entryGone(close: () => void) {
  close();
  showPopUp(t("fuel:food.notFoundTitle"), t("fuel:food.notFoundBody"));
}

export function FoodViewSheetContainer() {
  const sheet = useFuelSheets((s) => s.sheet);
  const entryId = useFuelSheets((s) => s.foodEntryId);
  const tapped = useFuelSheets((s) => s.foodTapped);
  const date = useFuelSheets((s) => s.date);
  const close = useFuelSheets((s) => s.close);
  const visible = sheet === "food";

  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  // The entry as it was when the view opened. Held, so a refresh behind the
  // sheet can't swap it out mid-edit, and kept after close so the sheet
  // still slides out. Found the way Save and Remove find it: the tapped row
  // may have synced to its server id before the view opened.
  const [entry, setEntry] = useState<NutritionEntry | null>(null);
  useEffect(() => {
    if (!visible || !entryId || !userId) return;
    const day = storage.getCachedFuelToday(userId, date);
    const live = day ? flattenFuelEntries(day) : [];
    const found = tapped
      ? resolveLoggedEntry(tapped, live)
      : (live.find((e) => e.id === entryId) ?? null);
    if (!found) {
      setEntry(null);
      entryGone(close);
      return;
    }
    // A copy: the cache may re-key its own rows in place on a sync.
    setEntry({ ...found });
  }, [visible, entryId, tapped, userId, date, storage, close]);

  if (!entry) return null;
  return (
    <LoggedFoodView
      entry={entry}
      visible={visible}
      date={date}
      userId={userId}
    />
  );
}

function LoggedFoodView({
  entry,
  visible,
  date,
  userId,
}: {
  entry: NutritionEntry;
  visible: boolean;
  date: string;
  userId: string | null;
}) {
  const translate = useT();
  const title = shownEntryName(
    entry,
    useFuelSheets((s) => s.foodTitle),
  );
  const close = useFuelSheets((s) => s.close);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const { storage } = useAdapters();
  const { meals } = useUserMeals(visible);
  const editEntry = useEditEntry();
  const deleteEntry = useDeleteEntry();

  const food = useMemo(
    () => (entry.foodId ? storage.getCachedFoodById(entry.foodId) : null),
    [entry, storage],
  );
  const basis = useMemo(
    () => (food ? foodBasis(food) : entryBasis(entry)),
    // `translate` changes with the language, and the serving labels are
    // written in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entry, food, translate],
  );
  const portion = useFoodPortion(basis);
  const { reset } = portion;
  useRewriteNumbers((again) =>
    portion.setAmountText(again(portion.amountText)),
  );

  useEffect(() => {
    if (!visible) return;
    const start = initialPortion(basis, entry.servings);
    reset(start.key, start.amount);
    // Only when a new entry opens: a later re-render must not wipe typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, entry]);

  // Its meal in Your meals, else its slot's name (MEAL_SLOTS has all four).
  const mealId = userMealIdForEntry(entry, meals);
  const mealLabel = displayDefaultName(
    meals.find((m) => m.id === mealId)?.name ??
      MEAL_SLOTS.find((s) => s.slot === entry.mealSlot)!.label,
  );

  const onClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);

  // The entry as the cache holds it now; closes with a message when it's gone.
  const current = useCallback((): NutritionEntry | null => {
    const day = userId ? storage.getCachedFuelToday(userId, date) : null;
    const live = resolveLoggedEntry(entry, day ? flattenFuelEntries(day) : []);
    if (!live) entryGone(close);
    return live;
  }, [entry, userId, storage, date, close]);

  const save = useCallback(
    (p: FoodPortion) => {
      const servings = round4(p.servings);
      if (servings === round4(entry.servings)) {
        close();
        return;
      }
      const live = current();
      if (!live) return;
      void Haptics.selectionAsync();
      void editEntry
        .mutate({
          id: live.id,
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
    [entry, current, date, editEntry, notifyMutated, close],
  );

  const onRemove = useCallback(() => {
    const live = current();
    if (!live) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    void deleteEntry.mutate({ id: live.id, date }).then(notifyMutated);
    notifyMutated();
    close();
  }, [current, date, deleteEntry, notifyMutated, close]);

  return (
    <FoodViewSheetPresenter
      visible={visible}
      onClose={onClose}
      onRemove={onRemove}
      title={title}
      source={foodSourceLine({ scanned: false, food, entry })}
      {...foodViewFields(basis, portion)}
      // Shown, not changed: no picker (see the docstring).
      meals={[]}
      mealKey={mealId ?? ""}
      mealLabel={mealLabel}
      confirmLabel={translate("fuel:food.save")}
      onConfirm={() => portion.submit(save)}
      canConfirm={portion.valid}
    />
  );
}

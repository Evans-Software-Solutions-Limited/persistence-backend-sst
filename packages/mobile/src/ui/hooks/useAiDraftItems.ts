import { useCallback, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import {
  foodOwnServing,
  isPer100Unit,
  rescaleAiFoodItem,
  scaleFoodMacros,
  sumKeptAiItemsKcal,
} from "@/domain/services";
import { loggedAtNoonUtc } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import type { AiEstimate, Food, MealSlot } from "@/domain/models/nutrition";
import type { AiDraftItem } from "@/ui/presenters/AiDraftConfirmPresenter";
import { useLogEntry } from "./useLogEntry";

/**
 * Shared draft-item state + confirm logic for the M9.5 Tier B AI estimate
 * confirm stage — used by BOTH the Snap (photo) sheet container and the
 * Quick-add free-text ("Or describe it…") container so the toggle/edit/log
 * logic isn't duplicated (mirrors the presenter-level extraction in
 * <AiDraftConfirmPresenter>).
 *
 * Confirm logs ONE entry per KEPT item via the SAME `useLogEntry` command
 * path QuickAdd uses for manual/custom foods (a one-off entry — no
 * `foodId`/`recipeId`/`mealId` reference — carrying the item's own
 * kcal/macros PLUS `customName` = the AI's item name, so the logged row
 * renders the food name rather than the generic "Quick entry" fallback).
 * Each entry is flagged `aiEstimated: true` with the item's own
 * `aiConfidence`, so AI-estimated rows stay distinguishable from manual ones.
 *
 * PER-175 (canvas N2b): every food the AI found starts in the draft, "check
 * this" ones too (the button reads "Log 3 · 498 kcal"). There is no checkbox:
 * a portion typed down to 0 drops the food from the log. "Add missing" appends
 * a food picked from search (`addFood`); it logs as that food (`foodId`), not
 * as an AI estimate.
 *
 * Implements: specs/13-nutrition-tracking/design.md § Revised 2026-07-03
 *             › Mobile flow (SnapAISheet)
 */

export function draftItemsFromEstimate(estimate: AiEstimate): AiDraftItem[] {
  return estimate.foods.map((f) => ({ ...f, on: f.estimatedGrams > 0 }));
}

/**
 * A food picked through "Add missing", as a draft row at the food's own
 * serving (PER-100: the serving the search row showed). The portion is in the
 * food's own unit ("g", "ml", or e.g. "slice"), and `quantity` is the number of
 * the food's macro bases that portion holds — the `servings` the log stores —
 * so typing a new portion rescales both through `rescaleAiFoodItem`.
 */
export function draftItemFromFood(food: Food): AiDraftItem {
  const hasSize = food.servingSize > 0;
  const size = hasSize ? food.servingSize : 100;
  const multiplier = foodOwnServing(food).multiplier;
  const massOrVolume = isPer100Unit(food.servingUnit);
  const unit = massOrVolume
    ? food.servingUnit.trim().toLowerCase()
    : hasSize
      ? food.servingUnit.trim()
      : "g";
  return {
    name: food.name,
    quantity: multiplier,
    unit,
    estimatedGrams: +(size * multiplier).toFixed(2),
    ...scaleFoodMacros(food, multiplier),
    confidence: 1,
    on: true,
    foodId: food.id,
    portionUnit: unit,
  };
}

export type UseAiDraftItems = {
  items: AiDraftItem[];
  setItems: (items: AiDraftItem[]) => void;
  totalKcal: number;
  /** Type a portion; 0 drops the item from the log. */
  onEditGrams: (index: number, grams: number) => void;
  /** "Add missing": append a food picked from search. */
  addFood: (food: Food) => void;
  /** True while a confirm is in flight — thread into the Add button's
   * `disabled` so a double-tap can't log the draft twice. */
  confirming: boolean;
  /** Logs one entry per kept item into `slot`, then resolves. Returns the
   * number of entries created (0 when nothing is kept, or when a confirm
   * is already in flight — both no-ops for the caller). */
  confirm: (slot: MealSlot) => Promise<number>;
};

export function useAiDraftItems(): UseAiDraftItems {
  const logEntry = useLogEntry();
  // The day this draft confirms into (QA-20) — kept in sync with the Fuel
  // screen's viewed day by <FuelContainer>, so confirming an AI draft from
  // a past-day view (via Quick-add's "Or describe it…" or the Snap sheet)
  // lands on that day, not always today.
  const activeDate = useFuelSheets((s) => s.date);
  const [items, setItemsState] = useState<AiDraftItem[]>([]);
  // Original AI-estimated items as set by the container. Grams edits always
  // rescale from THIS basis, not the current (already-rescaled) item — so
  // clearing the grams field to 0 (which zeroes the macros) is recoverable
  // on the next edit, and repeated edits don't accumulate rounding drift.
  const originalsRef = useRef<AiDraftItem[]>([]);
  // Ref (not state) so a second tap during the same in-flight confirm is
  // rejected synchronously — state updates are async and would leave a
  // window where both taps pass the guard.
  const confirmingRef = useRef(false);
  const [confirming, setConfirming] = useState(false);

  const setItems = useCallback((next: AiDraftItem[]) => {
    originalsRef.current = next;
    setItemsState(next);
  }, []);

  const addFood = useCallback((food: Food) => {
    const item = draftItemFromFood(food);
    originalsRef.current = [...originalsRef.current, item];
    setItemsState((prev) => [...prev, item]);
  }, []);

  const onEditGrams = useCallback((index: number, grams: number) => {
    setItemsState((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it;
        const basis = originalsRef.current[index] ?? it;
        const next = rescaleAiFoodItem(basis, grams);
        return { ...next, on: next.estimatedGrams > 0 };
      }),
    );
  }, []);

  const confirm = useCallback(
    async (slot: MealSlot) => {
      if (confirmingRef.current) return 0;
      const kept = items.filter((i) => i.on);
      if (kept.length === 0) return 0;
      confirmingRef.current = true;
      setConfirming(true);
      try {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        const loggedAt = loggedAtNoonUtc(activeDate);
        for (const item of kept) {
          if (item.foodId) {
            // Picked from search: log the food itself; the server derives
            // the macros from it, as for any searched food.
            await logEntry.mutate({
              foodId: item.foodId,
              mealSlot: slot,
              servings: item.quantity,
              loggedAt,
            });
            continue;
          }
          await logEntry.mutate({
            mealSlot: slot,
            servings: 1,
            kcal: item.kcal,
            proteinG: item.proteinG,
            carbsG: item.carbsG,
            fatG: item.fatG,
            // Persist the AI's item name so the logged row shows e.g. "Banana"
            // instead of the generic "Quick entry" fallback (custom_name column).
            customName: item.name,
            aiEstimated: true,
            aiConfidence: item.confidence,
            loggedAt,
          });
        }
        return kept.length;
      } finally {
        confirmingRef.current = false;
        setConfirming(false);
      }
    },
    [items, logEntry, activeDate],
  );

  return {
    items,
    setItems,
    totalKcal: sumKeptAiItemsKcal(items),
    onEditGrams,
    addFood,
    confirming,
    confirm,
  };
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useResolveBarcode } from "@/ui/hooks/useResolveBarcode";
import { useLogEntry } from "@/ui/hooks/useLogEntry";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { foodViewFields, useFoodPortion } from "@/ui/hooks/useFoodPortion";
import { dayLabel, loggedAtNoonUtc, localDayISO } from "@/shared/utils";
import { MEAL_SLOTS } from "@/domain/services";
import {
  foodBasis,
  foodSourceLine,
  type FoodPortion,
} from "@/domain/services/foodView.service";
import {
  findUserMeal,
  isSyntheticUserMealId,
  logTargetForUserMeal,
} from "@/domain/services/userMeals.service";
import type { Food } from "@/domain/models/nutrition";
import {
  ScanBarcodeSheetPresenter,
  type ScanStage,
} from "@/ui/presenters/ScanBarcodeSheetPresenter";

/**
 * <ScanBarcodeSheetContainer> — root-mounted barcode scanner. Owns the camera
 * permission, debounces duplicate reads, resolves the code (cache-first,
 * offline fallback), and logs the found food optimistically into the chosen
 * meal. PER-173: the found food shows in the N3 food view (canvas N2c) with
 * a serving choice and any typed amount; "Numbers wrong?" hands over to Quick
 * log for the same meal.
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <ScanBarcodeSheet>
 */

/** Ignore repeat reads of the same code within this window (debounce). */
const DUPLICATE_MS = 2000;

export function ScanBarcodeSheetContainer() {
  const sheet = useFuelSheets((s) => s.sheet);
  const slotFromStore = useFuelSheets((s) => s.slot);
  const userMealIdFromStore = useFuelSheets((s) => s.userMealId);
  // The day this scan flow logs into (QA-20) — kept in sync with the Fuel
  // screen's viewed day by <FuelContainer>.
  const activeDate = useFuelSheets((s) => s.date);
  const close = useFuelSheets((s) => s.close);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const visible = sheet === "scan";
  // Day-context line (QA-20) — only surfaced on a past day.
  const dayContext =
    activeDate === localDayISO() ? undefined : dayLabel(activeDate);

  // gorhom fires onClose on any close (incl. a controlled handoff). Only a
  // genuine dismiss of THIS sheet should clear the shared store — mirrors the
  // Quick-add guard so the two root-mounted sheets can't clobber each other.
  const onSheetClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);

  const [permission, requestPermission] = useCameraPermissions();
  const { resolve, isResolving } = useResolveBarcode();
  const logEntry = useLogEntry();
  const { meals } = useUserMeals(visible);
  const openQuickLog = useFuelSheets((s) => s.openQuickLog);

  const [stage, setStage] = useState<ScanStage>("scanning");
  const [food, setFood] = useState<Food | null>(null);
  const [mealKey, setMealKey] = useState("");

  const basis = useMemo(() => (food ? foodBasis(food) : null), [food]);
  const portion = useFoodPortion(basis);
  const { reset } = portion;

  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  useEffect(() => {
    if (visible) {
      setStage("scanning");
      setFood(null);
      setMealKey(
        userMealIdFromStore ??
          meals.find((m) => m.logSlot === slotFromStore)?.id ??
          meals[0]?.id ??
          "",
      );
      lastScanRef.current = null;
    }
    // Only on open: a later meals refresh must not reset the scan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, slotFromStore, userMealIdFromStore]);

  const onBarcodeScanned = useCallback(
    (code: string) => {
      const now = Date.now();
      const last = lastScanRef.current;
      if (last && last.code === code && now - last.at < DUPLICATE_MS) return;
      lastScanRef.current = { code, at: now };

      void resolve(code).then((result) => {
        switch (result.status) {
          case "found":
            void Haptics.selectionAsync();
            setFood(result.food);
            reset("own", 1);
            setStage("found");
            break;
          case "not-found":
            setStage("not-found");
            break;
          case "cache-miss-offline":
            setStage("offline");
            break;
          default:
            setStage("unavailable");
        }
      });
    },
    [resolve, reset],
  );

  const onRescan = useCallback(() => {
    setFood(null);
    setStage("scanning");
    lastScanRef.current = null;
  }, []);

  // The meal the food logs into: one of Your meals, or (before the list has
  // loaded) the slot the sheet opened for.
  const meal =
    findUserMeal(meals, mealKey) ??
    meals.find((m) => m.logSlot === slotFromStore) ??
    meals[0];
  const mealLabel =
    meal?.name ??
    MEAL_SLOTS.find((m) => m.slot === slotFromStore)?.label ??
    "";

  const log = useCallback(
    async (p: FoodPortion) => {
      if (!food) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await logEntry.mutate({
        foodId: food.id,
        ...(meal ? logTargetForUserMeal(meal) : { mealSlot: slotFromStore }),
        servings: p.servings,
        // Noon-UTC of the ACTIVE day (QA-20 — not always today) keeps the
        // optimistic entry in that day's cache bucket for every timezone (the
        // command slices this for the day-key).
        loggedAt: loggedAtNoonUtc(activeDate),
      });
      notifyMutated();
      close();
    },
    [food, meal, slotFromStore, logEntry, activeDate, notifyMutated, close],
  );

  // "Numbers wrong? Quick log from the label": the typed Quick log, into the
  // same meal. Reading the label from a photo (N2d) isn't built yet.
  const onQuickLog = useCallback(() => {
    if (meal) {
      openQuickLog(
        meal.logSlot,
        isSyntheticUserMealId(meal.id) ? null : meal.id,
      );
    } else {
      openQuickLog(slotFromStore);
    }
  }, [meal, slotFromStore, openQuickLog]);

  const kcal = Math.round(portion.portion.macros.kcal).toLocaleString("en-GB");

  return (
    <ScanBarcodeSheetPresenter
      visible={visible}
      onClose={onSheetClose}
      dayContext={dayContext}
      stage={stage}
      hasPermission={permission?.granted ?? false}
      onRequestPermission={() => void requestPermission()}
      onBarcodeScanned={onBarcodeScanned}
      isResolving={isResolving}
      view={
        food && basis
          ? {
              title: food.name,
              source: foodSourceLine({ scanned: true, food }),
              ...foodViewFields(basis, portion),
              meals: meals.map((m) => ({ key: m.id, label: m.name })),
              mealKey: meal?.id ?? "",
              mealLabel,
              onSelectMeal: setMealKey,
              confirmLabel: "Log it",
              onConfirm: () => portion.submit((p) => void log(p)),
              canConfirm: portion.valid,
            }
          : null
      }
      logLabel={`Log ${kcal} kcal to ${mealLabel}`}
      canLog={portion.valid}
      onLog={() => portion.submit((p) => void log(p))}
      onQuickLog={onQuickLog}
      onRescan={onRescan}
    />
  );
}

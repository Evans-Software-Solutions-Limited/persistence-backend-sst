import { useEffect, useMemo, useState } from "react";
import type { LogEntryInput } from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import {
  findUserMeal,
  logTargetForUserMeal,
} from "@/domain/services/userMeals.service";
import { useFuelSheets } from "@/state/fuel-sheets";
import type { MealChoice } from "@/ui/presenters/MealPickerPresenter";
import { useUserMeals } from "./useUserMeals";

export type MealChoiceState = {
  /** Your meals, as the "Meal" picker lists them. */
  meals: MealChoice[];
  /** The meal the drawer logs into. */
  meal: UserMeal;
  /** Pick another of Your meals by its key. */
  setMealKey: (key: string) => void;
  /** Where a log goes: the meal's slot, plus its id once it's a real meal. */
  target: Pick<LogEntryInput, "mealSlot" | "userMealId">;
};

/**
 * PER-174 (canvas N2b / N30): the meal a logging drawer (Snap, Search) logs
 * into, picked from Your meals. Each open starts on the meal the drawer was
 * opened for (the store's `userMealId`, else its slot's default meal — a
 * `slot:<slot>` key resolves to it). `useUserMeals` is never empty (it shows
 * the four default meals until the list loads), and a key that no longer
 * resolves falls back to the slot's meal. Same rule the Scan drawer uses.
 */
export function useMealChoice(visible: boolean): MealChoiceState {
  const slot = useFuelSheets((s) => s.slot);
  const userMealId = useFuelSheets((s) => s.userMealId);
  const { meals } = useUserMeals(visible);
  const [mealKey, setMealKey] = useState("");

  useEffect(() => {
    if (visible) setMealKey(userMealId ?? `slot:${slot}`);
  }, [visible, slot, userMealId]);

  const meal =
    findUserMeal(meals, mealKey) ??
    meals.find((m) => m.logSlot === slot) ??
    meals[0]!;
  const target = useMemo(() => logTargetForUserMeal(meal), [meal]);
  const choices = useMemo(
    () => meals.map((m) => ({ key: m.id, label: m.name })),
    [meals],
  );

  return { meals: choices, meal, setMealKey, target };
}

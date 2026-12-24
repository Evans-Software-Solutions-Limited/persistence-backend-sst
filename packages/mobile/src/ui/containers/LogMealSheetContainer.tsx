import { useCallback, useEffect, useMemo, useState } from "react";
import * as Haptics from "expo-haptics";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLogEntries } from "@/ui/hooks/useLogEntries";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useFuelSheets } from "@/state/fuel-sheets";
import { currentLanguage, t as translate } from "@persistence/i18n";
import {
  addDaysISO,
  displayLocale,
  localDayISO,
  loggedAtNoonUtc,
  plainNumber,
} from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import {
  activeUserMeals,
  displayDefaultName,
  logTargetForUserMeal,
} from "@/domain/services/userMeals.service";
import type { LogEntryInput } from "@/domain/models/nutrition";
import {
  LogMealSheetPresenter,
  type LogMealField,
} from "@/ui/presenters/fuel/LogMealSheetPresenter";
import { mealForNow } from "./MealsTabContainer";

/**
 * <LogMealSheetContainer> — canvas N14 (PER-133): logs a saved meal or a
 * recipe to a day (today or the six before it), into one of Your meals, at a
 * portion. It is one entry, as every other saved-meal/recipe log.
 */

export type LogMealItem = {
  kind: "meal" | "recipe";
  id: string;
  name: string;
  /** Kcal of one portion (a whole saved meal, or one recipe serving). */
  kcal: number;
};

export type LogMealSheetContainerProps = {
  visible: boolean;
  item: LogMealItem | null;
  onClose: () => void;
  /**
   * Called after the entry is written (the detail page goes back), unless the
   * sheet was closed or its page left while the entry was saving.
   */
  onLogged: () => void;
};

/** How many days the Day field offers, today included. */
export const LOG_DAYS = 7;
export const PORTIONS = [0.5, 1, 1.5, 2, 3] as const;

const fmt = (n: number) => Math.round(n).toLocaleString(displayLocale("en-GB"));

/** "Today", "Yesterday", "Wed 21". */
export function logDayLabel(iso: string, today: string): string {
  if (iso === today) return translate("fuel:mealsDay.today");
  if (iso === addDaysISO(today, -1)) {
    return translate("fuel:mealsDay.yesterday");
  }
  const short = new Intl.DateTimeFormat(displayLocale("en-GB"), {
    weekday: "short",
    day: "numeric",
  }).format(new Date(`${iso}T12:00:00`));
  // German writes "Mi., 16." with its comma.
  return currentLanguage() === "en" ? short.replace(",", "") : short;
}

export function LogMealSheetContainer({
  visible,
  item,
  onClose,
  onLogged,
}: LogMealSheetContainerProps) {
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const viewedDate = useFuelSheets((s) => s.date);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const userMeals = useUserMeals();
  const logEntries = useLogEntries();

  const today = localDayISO();
  const meals = useMemo(
    () => activeUserMeals(userMeals.meals),
    [userMeals.meals],
  );

  const [dayIso, setDayIso] = useState(viewedDate);
  const [mealId, setMealId] = useState<string | null>(null);
  const [portion, setPortion] = useState(1);
  const [openField, setOpenField] = useState<LogMealField | null>(null);
  const [logging, setLogging] = useState(false);
  const startSave = useCloseAfterSave(visible, onClose);

  // Every open starts on the day Fuel is showing, the meal for the time of
  // day and one portion.
  useEffect(() => {
    if (!visible) return;
    // Only a day the sheet offers (Inspector Brad, #554).
    const oldest = addDaysISO(today, -(LOG_DAYS - 1));
    setDayIso(
      viewedDate > today ? today : viewedDate < oldest ? today : viewedDate,
    );
    setMealId(null);
    setPortion(1);
    setOpenField(null);
  }, [visible, viewedDate, today]);

  const meal =
    meals.find((m) => m.id === mealId) ?? mealForNow(meals, new Date());

  const dayOptions = useMemo(
    () =>
      Array.from({ length: LOG_DAYS }, (_, i) => {
        const iso = addDaysISO(today, -i);
        return { key: iso, label: logDayLabel(iso, today) };
      }),
    // `t` changes with the language, and the day labels with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [today, t],
  );

  const kcal = (item?.kcal ?? 0) * portion;

  const note = useMemo(() => {
    const amount = { kcal: fmt(kcal) };
    const base = t("fuel:mealsLog.note", amount);
    if (!userId) return base;
    const day = storage.getCachedFuelToday(userId, dayIso);
    const target =
      day?.targets?.dailyKcal ??
      storage.getCachedNutritionTarget(userId)?.dailyKcal ??
      null;
    if (!day || target === null) return base;
    const when =
      dayIso === today
        ? "Today"
        : dayIso === addDaysISO(today, -1)
          ? "Yesterday"
          : "Day";
    const values = { ...amount, day: logDayLabel(dayIso, today) };
    const left = target - day.consumed.kcal - kcal;
    return left >= 0
      ? t(`fuel:mealsLog.leaves${when}`, { ...values, left: fmt(left) })
      : t(`fuel:mealsLog.over${when}`, { ...values, over: fmt(-left) });
  }, [kcal, userId, storage, dayIso, today, t]);

  const onToggleField = useCallback((field: LogMealField) => {
    setOpenField((cur) => (cur === field ? null : field));
  }, []);

  const onPick = useCallback((field: LogMealField, key: string) => {
    if (field === "day") setDayIso(key);
    else if (field === "meal") setMealId(key);
    else setPortion(Number(key));
    setOpenField(null);
  }, []);

  const onLog = useCallback(async () => {
    if (!item || !meal || logging) return;
    setLogging(true);
    const save = startSave();
    const input: LogEntryInput = {
      ...logTargetForUserMeal(meal),
      ...(item.kind === "meal" ? { mealId: item.id } : { recipeId: item.id }),
      servings: portion,
      loggedAt: loggedAtNoonUtc(dayIso),
    };
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      await logEntries.mutate([input]);
      notifyMutated();
      if (save.isOpen()) onLogged();
    } finally {
      setLogging(false);
    }
  }, [
    item,
    meal,
    logging,
    portion,
    dayIso,
    logEntries,
    notifyMutated,
    startSave,
    onLogged,
  ]);

  return (
    <LogMealSheetPresenter
      visible={visible}
      onClose={onClose}
      name={
        // A recipe's name is never translated.
        item?.kind === "meal"
          ? displayDefaultName(item.name)
          : (item?.name ?? "")
      }
      day={{ options: dayOptions, selectedKey: dayIso }}
      meal={{
        options: meals.map((m) => ({
          key: m.id,
          label: displayDefaultName(m.name),
        })),
        selectedKey: meal?.id ?? "",
      }}
      portion={{
        options: PORTIONS.map((p) => ({
          key: String(p),
          label: `${plainNumber(p)}×`,
        })),
        selectedKey: String(portion),
      }}
      openField={openField}
      onToggleField={onToggleField}
      onPick={onPick}
      note={note}
      kcalLabel={fmt(kcal)}
      canLog={item !== null && meal !== null}
      logging={logging}
      onLog={() => void onLog()}
    />
  );
}

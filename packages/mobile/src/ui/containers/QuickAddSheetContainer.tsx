import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { currentLanguage } from "@persistence/i18n";
import * as Haptics from "expo-haptics";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useAuth } from "@/ui/hooks/useAuth";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useGetMeals } from "@/ui/hooks/useGetMeals";
import { useGetRecipes } from "@/ui/hooks/useGetRecipes";
import { useSearchFoods } from "@/ui/hooks/useSearchFoods";
import { useLogEntry } from "@/ui/hooks/useLogEntry";
import { useLogEntries } from "@/ui/hooks/useLogEntries";
import { useMealChoice } from "@/ui/hooks/useMealChoice";
import { useNutritionAiGate } from "@/ui/hooks/useNutritionAiGate";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useSnapPhotoCapture } from "@/ui/hooks/useSnapPhotoCapture";
import { useT } from "@/ui/hooks/useT";
import { showLoggedFood } from "@/ui/navigation/showLogged";
import {
  useAiDraftItems,
  draftItemsFromEstimate,
} from "@/ui/hooks/useAiDraftItems";
import {
  addDaysISO,
  displayLocale,
  loggedAtNoonUtc,
  localDayISO,
} from "@/shared/utils";
import {
  entryDisplayLabel,
  flattenFuelEntries,
  foodOwnServing,
  perServingDivisor,
  type EntryNameLookups,
} from "@/domain/services";
import {
  displayDefaultName,
  shownEntryName,
  entryPortionLabel,
  recentEntries,
  relogInput,
} from "@/domain/services/userMeals.service";
import type {
  Food,
  LogEntryInput,
  NutritionEntry,
} from "@/domain/models/nutrition";
import {
  QuickAddSheetPresenter,
  type QuickAddRowVM,
  type QuickAddStage,
  type QuickAddTab,
} from "@/ui/presenters/QuickAddSheetPresenter";

/** How many days back (the viewed day included) History looks. */
export const HISTORY_DAYS = 14;

/** "Tuesday 21 Jul" for the past-day note (QA-20). */
export function pastDayLabel(iso: string): string {
  const note = new Intl.DateTimeFormat(displayLocale("en-GB"), {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(`${iso}T12:00:00`));
  // Only English drops the comma after the weekday.
  return currentLanguage() === "en" ? note.replace(",", "") : note;
}

const fmt = (n: number) => Math.round(n).toLocaleString(displayLocale("en-GB"));

/** One pickable thing on the menu, with how to log it. */
type MenuPick = {
  row: Omit<QuickAddRowVM, "selected">;
  kcal: number;
  input: (
    target: Pick<LogEntryInput, "mealSlot" | "userMealId">,
    loggedAt: string,
  ) => LogEntryInput;
};

/**
 * <QuickAddSheetContainer> — the Search drawer. PER-174 (canvas N30): it logs
 * into one of Your meals (the title picks it, `useMealChoice`). The menu lists
 * History (distinct things logged in the last two weeks, from the offline day
 * cache), My Meals (saved meals) and Recipes; ticked rows are logged together
 * as one offline batch. The tiles hand over to Scan, Snap (gate-checked here;
 * this sheet closes and the one-tap camera/library choice runs, then the Snap
 * sheet opens with the photo, PER-165) and Quick log, aimed at the same meal.
 * The search field opens a food-search stage; "Or describe it…" is the M9.5
 * STORY-012 free-text AI flow, sharing `useAiDraftItems` and
 * <AiDraftConfirmPresenter> with the Snap sheet.
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <QuickAddSheet>
 *             specs/13-nutrition-tracking/design.md § Revised 2026-07-03 › Mobile flow
 *             specs/13-nutrition-tracking/tasks.md T-13.11.2
 */
export function QuickAddSheetContainer() {
  const t = useT();
  const { storage, api } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const sheet = useFuelSheets((s) => s.sheet);
  // The day this flow logs into (QA-20) — kept in sync with the Fuel screen's
  // viewed day by <FuelContainer>.
  const activeDate = useFuelSheets((s) => s.date);
  const close = useFuelSheets((s) => s.close);
  const openScan = useFuelSheets((s) => s.openScan);
  const openQuickLog = useFuelSheets((s) => s.openQuickLog);
  const { start: startSnap } = useSnapPhotoCapture();
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const visible = sheet === "quickAdd";

  // gorhom fires `onClose` on ANY close — including the CONTROLLED close when
  // this sheet hands off to another (Scan/Quick log flip the shared store, so
  // `visible` drops and gorhom animates it shut). Only a genuine dismiss
  // (still visible) clears the store; a handoff is a no-op.
  const onSheetClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);
  const startSave = useCloseAfterSave(visible, close);

  // Root-mounted, so gate the reads on `visible` (launch fan-out reduction).
  const savedMeals = useGetMeals(visible);
  const recipes = useGetRecipes(visible);
  const choice = useMealChoice(visible);
  const logEntry = useLogEntry();
  const logEntries = useLogEntries();
  const aiGate = useNutritionAiGate(visible);
  const online = useOnlineStatus();
  const describeDraft = useAiDraftItems();

  const [stage, setStage] = useState<QuickAddStage>("menu");
  const [tab, setTab] = useState<QuickAddTab>("all");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  // Read synchronously, so a second tap before the re-render can't log twice.
  const addingRef = useRef(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Food | null>(null);
  const [servings, setServings] = useState(1);
  const [describeText, setDescribeText] = useState("");
  const [isEstimatingText, setIsEstimatingText] = useState(false);
  const [describeError, setDescribeError] = useState<
    "describeLimit" | "describeFailed" | null
  >(null);
  const [describeAdded, setDescribeAdded] = useState(false);

  const search = useSearchFoods(query);

  const { setItems: setDescribeItems } = describeDraft;
  useEffect(() => {
    if (visible) {
      setStage("menu");
      setTab("all");
      setPicked(new Set());
      setAdding(false);
      setQuery("");
      setSelected(null);
      setServings(1);
      setDescribeText("");
      setIsEstimatingText(false);
      setDescribeError(null);
      setDescribeAdded(false);
      setDescribeItems([]);
    }
  }, [visible, setDescribeItems]);

  const { meal, target } = choice;
  // Day-context note (QA-20) — only on a past day.
  const dayContext =
    activeDate === localDayISO() ? undefined : pastDayLabel(activeDate);
  // Noon-UTC of the ACTIVE day (QA-20 — not always today) keeps the
  // optimistic entry in the viewed day's cache bucket for every timezone.
  const loggedAt = loggedAtNoonUtc(activeDate);

  const mealMap = useMemo(
    () => new Map((savedMeals.data ?? []).map((m) => [m.id, m])),
    [savedMeals.data],
  );
  const recipeMap = useMemo(
    () => new Map((recipes.data ?? []).map((r) => [r.id, r])),
    [recipes.data],
  );
  const lookups: EntryNameLookups = useMemo(
    () => ({
      food: (id) => storage.getCachedFoodById(id)?.name,
      recipe: (id) => recipeMap.get(id)?.name,
      meal: (id) => mealMap.get(id)?.name,
    }),
    [storage, recipeMap, mealMap],
  );

  // History: distinct things logged on the viewed day and the days before
  // it, newest first, from the offline day cache (no network).
  const history: NutritionEntry[] = useMemo(() => {
    if (!userId || !visible) return [];
    const entries: NutritionEntry[] = [];
    for (let i = 0; i < HISTORY_DAYS; i++) {
      const day = storage.getCachedFuelToday(
        userId,
        addDaysISO(activeDate, -i),
      );
      if (day) entries.push(...flattenFuelEntries(day));
    }
    return recentEntries(entries).map((r) => r.entry);
  }, [userId, visible, storage, activeDate]);

  const picks: Map<string, MenuPick> = useMemo(() => {
    const m = new Map<string, MenuPick>();
    for (const e of history) {
      const food = e.foodId ? storage.getCachedFoodById(e.foodId) : null;
      m.set(`e:${e.id}`, {
        row: {
          key: `e:${e.id}`,
          name: shownEntryName(e, entryDisplayLabel(e, lookups)),
          sub: t("fuel:quickAdd.rowSub", {
            portion: entryPortionLabel(e, food),
            number: fmt(e.kcal),
          }),
        },
        kcal: e.kcal,
        input: (into, at) => relogInput(e, into, at),
      });
    }
    for (const sm of savedMeals.data ?? []) {
      m.set(`m:${sm.id}`, {
        row: {
          key: `m:${sm.id}`,
          name: displayDefaultName(sm.name),
          sub: t("fuel:quickAdd.rowMeal", { number: fmt(sm.totalKcal) }),
        },
        kcal: sm.totalKcal,
        input: (into, at) => ({
          ...into,
          mealId: sm.id,
          servings: 1,
          loggedAt: at,
        }),
      });
    }
    for (const r of recipes.data ?? []) {
      // Recipe totals are whole-recipe; a row is one serving.
      const kcal = (r.totalKcal ?? 0) / perServingDivisor(r.servings);
      m.set(`r:${r.id}`, {
        row: {
          key: `r:${r.id}`,
          name: r.name,
          sub: t("fuel:quickAdd.rowRecipe", { number: fmt(kcal) }),
        },
        kcal,
        input: (into, at) => ({
          ...into,
          recipeId: r.id,
          servings: 1,
          loggedAt: at,
        }),
      });
    }
    return m;
  }, [history, savedMeals.data, recipes.data, storage, lookups, t]);

  const prefix = tab === "all" ? "e:" : tab === "meals" ? "m:" : "r:";
  const rows: QuickAddRowVM[] = [...picks.values()]
    .filter((p) => p.row.key.startsWith(prefix))
    .map((p) => ({ ...p.row, selected: picked.has(p.row.key) }));

  const pickedNow = [...picked].filter((k) => picks.has(k));
  const pickedKcal = pickedNow.reduce((a, k) => a + picks.get(k)!.kcal, 0);
  const addLabel =
    pickedNow.length === 0
      ? t("fuel:quickAdd.pick")
      : t("fuel:quickAdd.addPicked", {
          count: pickedNow.length,
          number: fmt(pickedKcal),
        });

  const onToggleRow = useCallback((key: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const onAddPicked = useCallback(async () => {
    const keys = [...picked].filter((k) => picks.has(k));
    if (keys.length === 0 || addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    const save = startSave();
    const fromQuickActions = useFuelSheets.getState().fromQuickActions;
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const entries = await logEntries.mutate(
        keys.map((k) => picks.get(k)!.input(target, loggedAt)),
      );
      notifyMutated();
      if (fromQuickActions && entries.length > 0 && save.isOpen()) {
        showLoggedFood(target, activeDate);
      }
      save.close();
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }, [
    picked,
    picks,
    logEntries,
    target,
    loggedAt,
    activeDate,
    notifyMutated,
    startSave,
  ]);

  const onAdd = useCallback(async () => {
    if (!selected) return;
    const save = startSave();
    const fromQuickActions = useFuelSheets.getState().fromQuickActions;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const entry = await logEntry.mutate({
      foodId: selected.id,
      ...target,
      // The stepper counts the food's own servings (PER-100); the entry stores
      // multiples of the food's macro basis (per 100 g for Open Food Facts).
      servings: servings * foodOwnServing(selected).multiplier,
      loggedAt,
    });
    notifyMutated();
    if (fromQuickActions && entry && save.isOpen()) {
      showLoggedFood(target, activeDate);
    }
    save.close();
  }, [
    selected,
    target,
    servings,
    logEntry,
    notifyMutated,
    startSave,
    loggedAt,
    activeDate,
  ]);

  const onSubmitDescribe = useCallback(async () => {
    const description = describeText.trim();
    if (description.length === 0 || description.length > 1000) return;
    setIsEstimatingText(true);
    setDescribeError(null);
    const result = await api.estimateFromText({ description });
    setIsEstimatingText(false);
    if (!result.ok) {
      setDescribeError(
        result.error.status === 429 ? "describeLimit" : "describeFailed",
      );
      return;
    }
    setDescribeItems(draftItemsFromEstimate(result.value));
    setStage("describeConfirm");
  }, [api, describeText, setDescribeItems]);

  const { confirm: confirmDescribeDraft } = describeDraft;
  const onConfirmDescribe = useCallback(async () => {
    const save = startSave();
    const fromQuickActions = useFuelSheets.getState().fromQuickActions;
    const count = await confirmDescribeDraft(target);
    if (count === 0) return;
    notifyMutated();
    if (!save.isOpen()) return;
    if (fromQuickActions) showLoggedFood(target, activeDate);
    setDescribeAdded(true);
    save.close(900);
  }, [confirmDescribeDraft, target, activeDate, notifyMutated, startSave]);

  return (
    <QuickAddSheetPresenter
      visible={visible}
      onClose={onSheetClose}
      mealLabel={displayDefaultName(meal.name)}
      meals={choice.meals}
      mealKey={meal.id}
      onMealChange={choice.setMealKey}
      dayContext={dayContext}
      stage={stage}
      aiLocked={!aiGate.allowed}
      aiOffline={!online}
      tab={tab}
      onTab={setTab}
      rows={rows}
      onToggleRow={onToggleRow}
      addLabel={addLabel}
      canAddPicked={pickedNow.length > 0 && !adding}
      onAddPicked={() => void onAddPicked()}
      onScan={() => {
        // No explicit close() — `openScan` flips the shared store to "scan",
        // which drops this sheet's `visible` (the guarded onSheetClose then
        // no-ops). Calling close() first would race the handoff.
        openScan(target.mealSlot, target.userMealId ?? null);
      }}
      onQuickLog={() =>
        openQuickLog(target.mealSlot, target.userMealId ?? null)
      }
      onSnap={() => {
        if (!online) return;
        if (aiGate.allowed) {
          // PER-165: one tap → Take photo / Choose from photo library. This
          // sheet closes first, so cancelling leaves nothing open; the Snap
          // sheet opens once there is a photo, aimed at the picked meal.
          const { fromQuickActions } = useFuelSheets.getState();
          close();
          void startSnap(
            target.mealSlot,
            target.userMealId ?? null,
            fromQuickActions,
          );
          return;
        }
        aiGate.gateProps.onUpgrade();
      }}
      onSearch={() => setStage("search")}
      onDescribe={() => setStage("describe")}
      query={query}
      onQueryChange={setQuery}
      results={search.results}
      isSearching={search.isSearching}
      selected={selected}
      onSelect={setSelected}
      onClearSelection={() => setSelected(null)}
      servings={servings}
      onServingsChange={setServings}
      onAdd={() => void onAdd()}
      onBackToMenu={() => {
        setStage("menu");
        setSelected(null);
        setQuery("");
      }}
      describeText={describeText}
      onDescribeTextChange={setDescribeText}
      isEstimatingText={isEstimatingText}
      describeError={describeError ? t(`fuel:quickAdd.${describeError}`) : null}
      onSubmitDescribe={() => void onSubmitDescribe()}
      describeItems={describeDraft.items}
      onEditDescribeGrams={describeDraft.onEditGrams}
      describeTotalKcal={describeDraft.totalKcal}
      describeAdded={describeAdded}
      describeConfirming={describeDraft.confirming}
      onConfirmDescribe={() => void onConfirmDescribe()}
    />
  );
}

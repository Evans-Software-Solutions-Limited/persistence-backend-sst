import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import * as Haptics from "expo-haptics";
import { useScrollToTopOnTabPress } from "@/ui/hooks/useScrollToTopOnTabPress";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useGetFuelToday } from "@/ui/hooks/useGetFuelToday";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import { useGetRecipes } from "@/ui/hooks/useGetRecipes";
import { useGetMeals } from "@/ui/hooks/useGetMeals";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useDeleteEntry } from "@/ui/hooks/useDeleteEntry";
import { useMealQuickActions } from "@/ui/hooks/useMealQuickActions";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useFuelSheets } from "@/state/fuel-sheets";
import { usePlanSheets, type FuelMealRef } from "@/state/plan-sheets";
import { addDaysISO, displayLocale, localDayISO } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import {
  defaultMealSlot,
  detectDailyGoalHit,
  entryDisplayLabel,
  flattenFuelEntries,
  type EntryNameLookups,
} from "@/domain/services";
import {
  copyYesterdayLabel,
  defaultUserMealIdForSlot,
  displayDefaultName,
  shownEntryName,
  entryPortionLabel,
  firstDayNote,
  groupEntriesByUserMeal,
  isNewAccount,
  mealIdsWithEntries,
  mealMacroLine,
  sumEntryMacros,
  weekDayState,
  weekDaysFor,
} from "@/domain/services/userMeals.service";
import type { MealSlot } from "@/domain/models/nutrition";
import { FuelPresenter } from "@/ui/presenters/FuelPresenter";
import type { MealSlotVM } from "@/ui/presenters/MealLogPresenter";
import type {
  FuelSection,
  WeekDayVM,
} from "@/ui/presenters/fuel/FuelLogHeaderPresenter";
import {
  useNutritionPlans,
  usePlansShoppingList,
} from "@/ui/hooks/useNutritionPlans";
import { shoppingProgress } from "@/domain/services/nutritionPlans.service";
import type { ShoppingListEntryVM } from "@/ui/presenters/fuel/ShoppingListEntryPresenter";
import { useAddRecipeMenu } from "@/state/add-recipe-menu";
import { PlanTabContainer } from "./PlanTabContainer";
import { MealsTabContainer } from "./MealsTabContainer";
import { type MacroColumnVM } from "@/ui/presenters/fuel/FuelLogSummaryPresenter";

/**
 * <FuelContainer> — wires the cache-first day aggregate + AI gate + the root
 * sheet store into the pure <FuelPresenter>. Resolves each logged entry's
 * display name and portion ("36 g", "Saved meal") from the local caches (the
 * backend aggregate carries neither), decides the empty-meal Copy chips from
 * yesterday's cached day and the first-day note from the account's creation
 * time (PER-172), and fires the immediate goal-hit reward (haptic + ring
 * glow) the moment the day enters the target band.
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <FuelContainer>
 */

/** "Fri 23 Oct" (canvas N1); German keeps its comma, "Fr., 23. Okt.". */
export function fuelDayLabel(iso: string): string {
  const locale = displayLocale("en-GB");
  const label = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${iso}T12:00:00`));
  return locale === "en-GB" ? label.replace(",", "") : label;
}

function macroColumn(
  label: MacroColumnVM["label"],
  eatenG: number,
  targetG: number,
): MacroColumnVM {
  return { label, eatenG, targetG };
}

export function FuelContainer() {
  const t = useT();
  const locale = displayLocale("en-GB");
  const router = useRouter();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTopOnTabPress(scrollRef);

  // The viewed day (QA-19). Starts on today; prev/next chevrons + the
  // calendar picker step it, clamped to <= today (Tier A is past+today only —
  // FRONTEND_BRIEF § day-picker post-M9, revised for BRIEF-7). Everything
  // downstream (useGetFuelToday, water/delete mutations, the sheet store) is
  // already date-parameterised, so re-pointing this one piece of state is
  // the whole day-nav wiring.
  const [date, setDate] = useState(localDayISO());
  const todayIso = localDayISO();

  const [calendarOpen, setCalendarOpen] = useState(false);

  // PER-133: whether Fuel is the screen on top. The Plan tab only opens a
  // coach plan's sheet by itself while it is (not over New plan, say).
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const fuel = useGetFuelToday(date);
  // Kept-alive tab — re-pull the day's fuel on re-entry so totals/water/macros
  // reflect logs made elsewhere (skips the mount focus). `fuel.refresh` is a
  // stable callback from useGetFuelToday.
  const refreshFuel = fuel.refresh;
  const onFocusRefreshFuel = useCallback(() => {
    void refreshFuel({ silent: true });
  }, [refreshFuel]);
  useRefreshOnFocus(onFocusRefreshFuel);
  const recipes = useGetRecipes();
  const meals = useGetMeals();
  const deleteEntry = useDeleteEntry();
  const userMeals = useUserMeals();
  const openYourMeals = useFuelSheets((s) => s.openYourMeals);
  const openMealOptions = useFuelSheets((s) => s.openMealOptions);
  const openFood = useFuelSheets((s) => s.openFood);
  const sheetRev = useFuelSheets((s) => s.rev);
  const openAddRecipeMenu = useAddRecipeMenu((s) => s.openMenu);
  const setActiveDate = useFuelSheets((s) => s.setDate);

  // Keep the shared sheet store's active day in sync with the day being
  // viewed (QA-20) — Scan/Quick-add/Snap AND the pushed Recipe/Meal-detail
  // routes all read `useFuelSheets().date` for `loggedAt`, so this is the
  // single point where "which day am I logging to" gets threaded out of the
  // Fuel screen's own state.
  useEffect(() => {
    setActiveDate(date);
  }, [date, setActiveDate]);

  const onSelectDay = useCallback((iso: string) => {
    setDate(iso > localDayISO() ? localDayISO() : iso);
  }, []);
  const onOpenCalendar = useCallback(() => setCalendarOpen(true), []);
  const onCloseCalendar = useCallback(() => setCalendarOpen(false), []);
  const onSelectDate = useCallback((iso: string) => {
    const today = localDayISO();
    setDate(iso > today ? today : iso);
    setCalendarOpen(false);
  }, []);

  const data = fuel.data;
  const target = data?.targets ?? null;

  // Name lookups for the meal log — recipes/meals from their cached lists, foods
  // by id from the offline food cache (entries reference ids, not names).
  const recipeMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of recipes.data ?? []) m.set(r.id, r.name);
    return m;
  }, [recipes.data]);
  const mealMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const meal of meals.data ?? []) m.set(meal.id, meal.name);
    return m;
  }, [meals.data]);

  const lookups: EntryNameLookups = useMemo(
    () => ({
      food: (id) => storage.getCachedFoodById(id)?.name,
      recipe: (id) => recipeMap.get(id),
      meal: (id) => mealMap.get(id),
    }),
    [storage, recipeMap, mealMap],
  );

  // PER-132: entries grouped under Your meals. Entries logged by 1.2.0 (no
  // `userMealId`) sit under the default meal for their slot.
  // PER-172: yesterday's cached day drives the empty-meal Copy chip.
  const yesterdayFuel = useMemo(() => {
    if (!userId) return null;
    return storage.getCachedFuelToday(userId, addDaysISO(date, -1));
    // `sheetRev` re-reads the cache after a log from a sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, storage, date, sheetRev]);
  // PER-172: the first-day note (N5) keys off the account's creation time.
  // The day cache can't tell "no history" from "not on this phone". Cache
  // only: AuthGate keeps the profile fresh, so no fetch from here.
  const accountCreatedAt = useProfilePage(false).payload?.profile.createdAt;

  const slots: MealSlotVM[] = useMemo(() => {
    const entries = data ? flattenFuelEntries(data) : [];
    const isToday = date === todayIso;
    const yesterdayMeals = isToday
      ? mealIdsWithEntries(yesterdayFuel, userMeals.meals)
      : new Set<string>();
    const firstDay =
      isToday &&
      data !== null &&
      entries.length === 0 &&
      // The 24 hours can run past midnight: food yesterday means it isn't
      // the first day (and the Copy chip offers it instead).
      yesterdayMeals.size === 0 &&
      isNewAccount(accountCreatedAt, new Date());
    return groupEntriesByUserMeal(entries, userMeals.meals).map(
      ({ meal, entries: inMeal }, index) => {
        const totals = sumEntryMacros(inMeal);
        return {
          key: meal.id,
          slot: meal.logSlot,
          label: displayDefaultName(meal.name),
          kcal: totals.kcal,
          macroLine: mealMacroLine(totals),
          rows: inMeal.map((e) => ({
            id: e.id,
            name: shownEntryName(e, entryDisplayLabel(e, lookups)),
            sub: entryPortionLabel(
              e,
              e.foodId ? storage.getCachedFoodById(e.foodId) : null,
            ),
            kcal: e.kcal,
          })),
          copyLabel: yesterdayMeals.has(meal.id)
            ? copyYesterdayLabel(meal.name)
            : undefined,
          note: firstDay && index === 0 ? firstDayNote() : undefined,
        };
      },
    );
    // `t`: the names and lines above are in the language on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data,
    lookups,
    userMeals.meals,
    storage,
    date,
    todayIso,
    yesterdayFuel,
    accountCreatedAt,
    t,
  ]);

  // The week strip: each day's dot from the offline day cache.
  const week: WeekDayVM[] = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    return weekDaysFor(date).map((iso) => ({
      iso,
      dayName: weekday.format(new Date(`${iso}T12:00:00`)),
      dayNum: String(Number(iso.slice(8, 10))),
      state: weekDayState(
        iso,
        todayIso,
        userId
          ? iso === date && data
            ? data
            : storage.getCachedFuelToday(userId, iso)
          : null,
      ),
      selected: iso === date,
    }));
    // `sheetRev` re-reads the cache after a log from a sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, todayIso, userId, storage, data, sheetRev, locale]);

  // The quick buttons on Log aim at the meal for the time of day.
  const quickMeal = useMemo(() => {
    const slot = defaultMealSlot(new Date());
    const id = defaultUserMealIdForSlot(userMeals.meals, slot);
    return (
      userMeals.meals.find((m) => m.id === id) ?? userMeals.meals[0] ?? null
    );
  }, [userMeals.meals]);
  const quickActions = useMealQuickActions(quickMeal);

  const consumed = useMemo(
    () =>
      data?.consumed ?? {
        kcal: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        waterCups: 0,
      },
    [data],
  );

  const macros: MacroColumnVM[] = useMemo(
    () => [
      macroColumn("Protein", consumed.proteinG, target?.proteinG ?? 0),
      macroColumn("Carbs", consumed.carbsG, target?.carbsG ?? 0),
      macroColumn("Fat", consumed.fatG, target?.fatG ?? 0),
    ],
    [consumed.proteinG, consumed.carbsG, consumed.fatG, target],
  );

  const goalHit = useMemo(
    () => detectDailyGoalHit(consumed, target),
    [consumed, target],
  );

  // Immediate goal-hit reward: fire a success haptic on the false→true edge of
  // the all-macros-in-band verdict (FRONTEND_BRIEF § Immediate reward). The glow
  // (celebrate) is the live in-band state — it clears if later logging pushes
  // the day back out. Not a persistent streak (that's the cron's job).
  const prevHitRef = useRef(false);
  const hitBaselineRef = useRef(false);
  useEffect(() => {
    // Establish the baseline on the first render where the day aggregate is
    // actually LOADED — `data` is null on cold start until async auth resolves,
    // so banking the verdict at mount would treat the later null→in-band
    // hydration as a transition and fire a spurious success haptic on app open.
    if (!hitBaselineRef.current) {
      if (data !== null) {
        hitBaselineRef.current = true;
        prevHitRef.current = goalHit.all;
      }
      return;
    }
    if (goalHit.all && !prevHitRef.current) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    prevHitRef.current = goalHit.all;
  }, [goalHit.all, data]);

  // A sheet OR a pushed fuel route (Scan/QuickAdd/Snap sheets, the Targets
  // editor, recipe/meal logging) mutated fuel data → re-read the optimistic
  // cache + reconcile online. All those sites bump `sheetRev` via
  // `useFuelSheets().notifyMutated()`, so this single watcher covers them.
  const seenRevRef = useRef(sheetRev);
  useEffect(() => {
    if (seenRevRef.current === sheetRev) return;
    seenRevRef.current = sheetRev;
    fuel.reload();
    void fuel.refresh();
  }, [sheetRev, fuel]);

  // Swipe a logged entry left → tap the revealed Delete → optimistic remove.
  // The swipe+tap is the deliberate action (iOS-standard), so there's no extra
  // confirm dialog; the ring + slot totals reflect immediately off the cache and
  // the DELETE drains behind it.
  const onDeleteEntry = useCallback(
    (id: string, _slot: MealSlot) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      void deleteEntry.mutate({ id, date }).then(() => fuel.reload());
      // Optimistic reflect immediately (offline-safe); reconcile online.
      fuel.reload();
    },
    [deleteEntry, date, fuel],
  );

  // PER-173: tap a logged food → the N3 food view, under its row's name.
  const onPressRow = useCallback(
    (id: string) => {
      const row = slots.flatMap((m) => m.rows).find((r) => r.id === id);
      // The entry too, so the view can find it after a sync re-keys it.
      const tapped = data
        ? flattenFuelEntries(data).find((e) => e.id === id)
        : undefined;
      // The stored name: the view shows it in the language on screen.
      const title = tapped ? entryDisplayLabel(tapped, lookups) : row?.name;
      openFood(id, title ?? "", tapped);
    },
    [slots, data, lookups, openFood],
  );

  // Log · Plan · Meals (canvas N1). PER-133: Plan is the meal plans tab
  // (N6–N10) and Meals the saved meals and recipes library (N11–N12).
  const [section, setSection] = useState<FuelSection>("log");
  // PER-134: Mealprint's View in Plan / View in Log pick the section.
  // Logging from the Plan tab also names the day it logged to, so the Log
  // opens on it (Brad, 15 Dec), clamped like every other day pick.
  const requestedSection = usePlanSheets((s) => s.fuelSection);
  const requestedDate = usePlanSheets((s) => s.fuelDate);
  // PER-266: the meal a quick log went into, until it's been scrolled to.
  const requestedMeal = usePlanSheets((s) => s.fuelMeal);
  const [reveal, setReveal] = useState<FuelMealRef | null>(null);
  useEffect(() => {
    if (requestedSection === null) return;
    setSection(requestedSection);
    setReveal(requestedMeal);
    if (requestedDate !== null) {
      const today = localDayISO();
      setDate(requestedDate > today ? today : requestedDate);
    }
    usePlanSheets.getState().showFuelSection(null);
  }, [requestedSection, requestedDate, requestedMeal]);
  const onMealRevealed = useCallback(() => setReveal(null), []);
  // The meal on screen it shows under: the one named, else the slot's.
  const revealMealKey = useMemo(() => {
    if (!reveal) return null;
    const fallback = defaultUserMealIdForSlot(userMeals.meals, reveal.mealSlot);
    const meal =
      slots.find((m) => m.key === reveal.userMealId) ??
      slots.find((m) => m.key === fallback) ??
      slots.find((m) => m.slot === reveal.mealSlot);
    return meal?.key ?? null;
  }, [reveal, slots, userMeals.meals]);
  const plans = useNutritionPlans(section === "plan");
  // The shopping list row on Log and Meals (staging review, 13 Dec). The Plan
  // tab reads the list itself, so only these two sections fetch it here; the
  // row follows local changes (a clear, a tick) off the cache either way.
  const shopping = usePlansShoppingList(section !== "plan");
  const shoppingList: ShoppingListEntryVM = useMemo(() => {
    const { list, ticked } = shopping.value;
    const { done, total } = shoppingProgress(list, ticked);
    return { plans: list?.plans.length ?? 0, items: total, done };
  }, [shopping.value]);
  const onOpenShoppingList = useCallback(() => {
    router.push("/(app)/fuel/plans-shopping" as Href);
  }, [router]);
  const onSection = useCallback((next: FuelSection) => setSection(next), []);

  const isLoading =
    (fuel.isRefreshing || (fuel.isStale && fuel.error === null)) &&
    data === null;

  return (
    <FuelPresenter
      scrollRef={scrollRef}
      revealMealKey={revealMealKey}
      onMealRevealed={onMealRevealed}
      dateLabel={fuelDayLabel(date)}
      selectedDate={date}
      hasData={data !== null}
      isLoading={isLoading}
      isRefreshing={fuel.isRefreshing}
      error={fuel.error}
      onRefresh={() => {
        void fuel.refresh();
        userMeals.reload();
        if (section === "plan") void plans.refresh();
        else void shopping.refresh();
      }}
      section={section}
      onSection={onSection}
      sectionContent={
        section === "plan" ? (
          <PlanTabContainer active autoOpen={focused} />
        ) : section === "meals" ? (
          <MealsTabContainer />
        ) : null
      }
      onNew={openAddRecipeMenu}
      week={week}
      onSelectDay={onSelectDay}
      calendarOpen={calendarOpen}
      onOpenCalendar={onOpenCalendar}
      onCloseCalendar={onCloseCalendar}
      onSelectDate={onSelectDate}
      consumedKcal={consumed.kcal}
      targetKcal={target?.dailyKcal ?? 0}
      consumedProteinG={consumed.proteinG}
      consumedCarbsG={consumed.carbsG}
      consumedFatG={consumed.fatG}
      macros={macros}
      noTarget={target === null}
      quickActions={quickActions}
      slots={slots}
      onAddToMeal={(key) =>
        router.push(
          `/(app)/fuel/add-to-meal?meal=${encodeURIComponent(key)}` as Href,
        )
      }
      onMealOptions={openMealOptions}
      onEditMeals={openYourMeals}
      onCopyYesterday={(key) =>
        router.push(
          `/(app)/fuel/add-to-meal?meal=${encodeURIComponent(key)}&tab=recent` as Href,
        )
      }
      onOpenTargets={() => router.push("/(app)/fuel/targets")}
      onPressRow={onPressRow}
      onDeleteEntry={onDeleteEntry}
      shoppingList={shoppingList}
      onOpenShoppingList={onOpenShoppingList}
    />
  );
}

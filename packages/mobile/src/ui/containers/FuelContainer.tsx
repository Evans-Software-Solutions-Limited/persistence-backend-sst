import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, type ScrollView } from "react-native";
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
import { useMealprintEntry } from "@/ui/hooks/useMealprintEntry";
import { useMealQuickActions } from "@/ui/hooks/useMealQuickActions";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useMealprintGate } from "@/ui/hooks/useMealprintGate";
import { useGetActiveMealPlan } from "@/ui/hooks/useGetActiveMealPlan";
import { useLogPlanMeal } from "@/ui/hooks/useLogPlanMeal";
import { useFuelSheets } from "@/state/fuel-sheets";
import { usePlanSheets } from "@/state/plan-sheets";
import { addDaysISO, localDayISO } from "@/shared/utils";
import {
  defaultMealSlot,
  detectDailyGoalHit,
  entryDisplayLabel,
  flattenFuelEntries,
  type EntryNameLookups,
} from "@/domain/services";
import {
  FIRST_DAY_NOTE,
  copyYesterdayLabel,
  defaultUserMealIdForSlot,
  entryPortionLabel,
  groupEntriesByUserMeal,
  isNewAccount,
  mealIdsWithEntries,
  mealMacroLine,
  sumEntryMacros,
  weekDayState,
  weekDaysFor,
} from "@/domain/services/userMeals.service";
import { plannedMealsForSlot } from "@/domain/models/mealprint";
import type { MealSlot } from "@/domain/models/nutrition";
import { FuelPresenter } from "@/ui/presenters/FuelPresenter";
import type {
  MealGhostRowVM,
  MealSlotVM,
} from "@/ui/presenters/MealLogPresenter";
import type {
  FuelSection,
  WeekDayVM,
} from "@/ui/presenters/fuel/FuelLogHeaderPresenter";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useAddRecipeMenu } from "@/state/add-recipe-menu";
import { PlanTabContainer } from "./PlanTabContainer";
import { MealsTabContainer } from "./MealsTabContainer";
import {
  MACRO_HEX,
  type MacroColumnVM,
} from "@/ui/presenters/fuel/FuelLogSummaryPresenter";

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

const DAY_LABEL = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const DAY_NAME = new Intl.DateTimeFormat("en-GB", { weekday: "short" });

/** "Fri 23 Oct" (canvas N1). */
export function fuelDayLabel(iso: string): string {
  return DAY_LABEL.format(new Date(`${iso}T12:00:00`)).replace(",", "");
}

export function FuelContainer() {
  const router = useRouter();
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const scrollRef = useRef<ScrollView>(null);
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
  const mealprintGate = useMealprintGate();
  const userMeals = useUserMeals();
  // spec-26 Phase 2 — the active plan for the VIEWED day (AC 5.1/5.3). Enabled
  // whenever Mealprint is entitled (unlike the sheets' `visible`-gated reads):
  // Fuel is the tab this feeds directly, but entitlement loss must suppress
  // both the network read and any cached plan rows immediately.
  const activePlan = useGetActiveMealPlan(date, mealprintGate.allowed);
  const visiblePlan = mealprintGate.allowed ? activePlan.data : null;
  const logPlanMeal = useLogPlanMeal();
  // spec-26 T-0.6/Phase 2 — the Mealprint card's four-state gate, first-run
  // decision, stalled retry AND (Phase 2) the active-plan progress/Today-view
  // routing. Preferences are cache-only (see the hook's docstring on launch
  // fan-out); `activePlan.data` is this container's own already-fetched read,
  // not a second subscription.
  const mealprint = useMealprintEntry(visiblePlan);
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
  // `userMealId`) sit under the default meal for their slot; Mealprint plan
  // ghost rows go to that same default meal.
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
      !visiblePlan &&
      // The 24 hours can run past midnight: food yesterday means it isn't
      // the first day (and the Copy chip offers it instead).
      yesterdayMeals.size === 0 &&
      isNewAccount(accountCreatedAt, new Date());
    return groupEntriesByUserMeal(entries, userMeals.meals).map(
      ({ meal, entries: inMeal }, index) => {
        const totals = sumEntryMacros(inMeal);
        const isSlotDefault =
          defaultUserMealIdForSlot(userMeals.meals, meal.logSlot) === meal.id ||
          meal.id === `slot:${meal.logSlot}`;
        const ghostRows: MealGhostRowVM[] =
          visiblePlan && isSlotDefault
            ? plannedMealsForSlot(visiblePlan, meal.logSlot).map((pm) => ({
                planId: visiblePlan.id,
                planMealId: pm.id,
                label: pm.label,
                kcal: pm.kcal,
              }))
            : [];
        return {
          key: meal.id,
          slot: meal.logSlot,
          label: meal.name,
          kcal: totals.kcal,
          macroLine: mealMacroLine(totals),
          rows: inMeal.map((e) => ({
            id: e.id,
            name: entryDisplayLabel(e, lookups),
            sub: entryPortionLabel(
              e,
              e.foodId ? storage.getCachedFoodById(e.foodId) : null,
            ),
            kcal: e.kcal,
          })),
          ghostRows,
          copyLabel: yesterdayMeals.has(meal.id)
            ? copyYesterdayLabel(meal.name)
            : undefined,
          note: firstDay && index === 0 ? FIRST_DAY_NOTE : undefined,
        };
      },
    );
  }, [
    data,
    lookups,
    visiblePlan,
    userMeals.meals,
    storage,
    date,
    todayIso,
    yesterdayFuel,
    accountCreatedAt,
  ]);

  // The week strip: each day's dot from the offline day cache.
  const week: WeekDayVM[] = useMemo(() => {
    return weekDaysFor(date).map((iso) => ({
      iso,
      dayName: DAY_NAME.format(new Date(`${iso}T12:00:00`)),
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
  }, [date, todayIso, userId, storage, data, sheetRev]);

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
      {
        label: "Protein",
        eatenG: consumed.proteinG,
        targetG: target?.proteinG ?? 0,
        color: MACRO_HEX.protein,
      },
      {
        label: "Carbs",
        eatenG: consumed.carbsG,
        targetG: target?.carbsG ?? 0,
        color: MACRO_HEX.carbs,
      },
      {
        label: "Fat",
        eatenG: consumed.fatG,
        targetG: target?.fatG ?? 0,
        color: MACRO_HEX.fat,
      },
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
      openFood(id, row?.name ?? "", tapped);
    },
    [slots, data, openFood],
  );

  // "Log it" on a ghost row (spec-26 AC 5.2) — offline-queueable, optimistic on
  // both the plan cache (flips the meal so the ghost row disappears) and the
  // day aggregate (the ring/slot total update with no round trip).
  const onLogGhost = useCallback(
    (planId: string, planMealId: string, _slot: MealSlot) => {
      const plan = visiblePlan;
      const meal = plan?.meals.find((m) => m.id === planMealId);
      if (!plan || plan.id !== planId || !meal) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void logPlanMeal.mutate({ plan, meal }).then(() => {
        activePlan.reload();
        fuel.reload();
      });
      activePlan.reload();
      fuel.reload();
    },
    [visiblePlan, activePlan, logPlanMeal, fuel],
  );

  // "Clear plan" (amendment 2026-08-fuel-plan-surfacing § B) — DELETE the
  // viewed day's active plan, confirmed already in the presenter's dialog.
  // Direct/online, matching `deletePlan`'s gated-but-unqueued posture (see
  // `api.port.ts`'s "Mealprint day plans" docstring) — the same shape as
  // `PlanTodayContainer.onDeletePlan`. Logged entries are untouched
  // (`loggedEntryId` is `ON DELETE SET NULL` server-side): only the plan and
  // its unlogged meals disappear, which `activePlan.reload()` reflects by
  // collapsing `mealprintPlanProgress` back to `null` — that in turn hides
  // this row, the ghost rows, and closes the confirm dialog (FuelPresenter's
  // own reset effect).
  const [clearingPlan, setClearingPlan] = useState(false);
  const onClearPlan = useCallback(() => {
    const plan = visiblePlan;
    if (!plan || clearingPlan) return;
    setClearingPlan(true);
    void api
      .deletePlan(plan.id)
      .then((res) => {
        // `deletePlan` resolves `Result.Err` (never rejects) on a 5xx/404/offline
        // attempt. Do NOT touch the cache on failure: the plan still exists
        // server-side, and faking success flashes the row + ghost rows away only
        // for the subscription to re-fetch them right back (online) or leaves them
        // wrongly gone until reconnect (offline). Surface it and leave the plan +
        // dialog in place so the user can retry.
        if (!res.ok) {
          Alert.alert(
            "Couldn't clear plan",
            "We couldn't clear your plan just now. Check your connection and try again.",
          );
          return;
        }
        if (userId) storage.removeCachedMealPlan(userId, plan.planDate);
        // Only the active-plan cache is invalidated: the ghost rows derive solely
        // from `activePlan`, and /nutrition/today carries no plan-derived data (the
        // prototyped `plannedMeals` field was reverted), so today needs no reload.
        activePlan.reload();
      })
      .finally(() => setClearingPlan(false));
  }, [visiblePlan, activePlan, api, storage, userId, clearingPlan]);

  // "Edit plan" — the same Today/plan-config route the ACTIVE entry-card
  // variant itself opens on tap (`useMealprintEntry`'s `onPress`); per-meal
  // swap ("replace-meal") lives there (amendment § B).
  const onEditPlan = useCallback(() => {
    if (!mealprintGate.allowed || visiblePlan === null) return;
    router.push("/(app)/fuel/plan-today");
  }, [router, mealprintGate.allowed, visiblePlan]);

  // Log · Plan · Meals (canvas N1). PER-133: Plan is the meal plans tab
  // (N6–N10) and Meals the saved meals and recipes library (N11–N12).
  const [section, setSection] = useState<FuelSection>("log");
  // PER-134: Mealprint's View in Plan / View in Log pick the section.
  const requestedSection = usePlanSheets((s) => s.fuelSection);
  useEffect(() => {
    if (requestedSection === null) return;
    setSection(requestedSection);
    usePlanSheets.getState().showFuelSection(null);
  }, [requestedSection]);
  const plans = useNutritionPlans(section === "plan");
  const onSection = useCallback((next: FuelSection) => setSection(next), []);

  const isLoading =
    (fuel.isRefreshing || (fuel.isStale && fuel.error === null)) &&
    data === null;

  return (
    <FuelPresenter
      scrollRef={scrollRef}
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
      mealprintPlanProgress={mealprint.planProgress}
      onEditPlan={onEditPlan}
      onClearPlan={onClearPlan}
      clearingPlan={clearingPlan}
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
      onLogGhost={onLogGhost}
    />
  );
}

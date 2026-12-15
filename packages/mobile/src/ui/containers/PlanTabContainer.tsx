import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import * as Haptics from "expo-haptics";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import {
  useNutritionPlans,
  usePlansShoppingList,
} from "@/ui/hooks/useNutritionPlans";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useMealprintGate } from "@/ui/hooks/useMealprintGate";
import {
  openMealprint,
  type MealprintMode,
  type MealprintTarget,
} from "@/ui/hooks/openMealprint";
import { useManualMealPlansGate } from "@/ui/hooks/useManualMealPlansGate";
import { useFuelSheets } from "@/state/fuel-sheets";
import { usePlanSheets } from "@/state/plan-sheets";
import { localDayISO, loggedAtNoonUtc } from "@/shared/utils";
import type { NutritionTarget } from "@/domain/models/nutrition";
import type {
  NutritionPlan,
  NutritionPlansCache,
  PlanMeal,
} from "@/domain/models/nutritionPlans";
import {
  compareWithTarget,
  defaultPlanId,
  findOwnPlan,
  findPlan,
  firstEmptyMeal,
  isPlanInShoppingList,
  macrosVsTarget,
  mealSlotLabel,
  newCoachPlans,
  resolvePlanId,
  type PlanRef,
} from "@/domain/services/nutritionPlans.service";
import {
  PlanTabPresenter,
  type PlanViewVM,
} from "@/ui/presenters/fuel/PlanTabPresenter";

const SHORT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

/** "2 Oct" — the coach's last edit (a past date, so allowed). */
export function updatedLabel(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : SHORT_DATE.format(d);
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "Your coach";
}

/** What's in a plan meal, as one line: "Oats, banana and nut butter". */
export function mealLine(names: readonly string[]): string {
  if (names.length === 0) return "Nothing yet";
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * A plan meal's card title: the name the coach (or the person) gave the meal
 * — "Post-workout shake" — falling back to what's in it when the meal has no
 * name of its own (blank, or just its slot's name, which the caption already
 * shows).
 */
export function planMealTitle(meal: PlanMeal): string {
  const name = meal.name.trim();
  if (name && name.toLowerCase() !== mealSlotLabel(meal.logSlot).toLowerCase())
    return name;
  return meal.items.length > 0
    ? mealLine(meal.items.map((i) => i.name))
    : name || mealSlotLabel(meal.logSlot);
}

/** The Plan tab's view of one plan, compared with the person's own target. */
export function planViewModel(
  ref: PlanRef,
  target: NutritionTarget | null,
  cache: NutritionPlansCache,
  inShoppingList: boolean,
  showUpdated: boolean,
): PlanViewVM {
  const plan = ref.plan;
  const comparison = compareWithTarget(plan.totals, target);
  const coach = ref.kind === "coach" ? ref.fromCoach : null;
  const coachFirst = coach ? firstName(coach.coach.name) : "";
  const updated = coach ? updatedLabel(plan.updatedAt) : "";
  return {
    id: plan.id,
    name: plan.name,
    kind: ref.kind,
    updated: showUpdated,
    ownerInitial: coach
      ? (coachFirst[0] ?? "C").toUpperCase()
      : (plan.name.trim()[0] ?? "P").toUpperCase(),
    ownerText: coach
      ? `Set by ${coachFirst}, your coach${updated ? ` · updated ${updated}` : ""}. You can log from it, not change it.`
      : "Your plan. Tap a meal to swap it or change the portion.",
    comparison,
    macroChips: macrosVsTarget(plan.totals, target).map((m) => ({
      letter: m.letter,
      text:
        m.targetG === null
          ? `${m.plannedG}g ${m.letter}`
          : `${m.plannedG} / ${m.targetG}g ${m.letter}`,
    })),
    meals: plan.meals
      .filter((m) => m.items.length > 0)
      .map((m) => ({
        id: m.id,
        slot: mealSlotLabel(m.logSlot),
        kcal: Math.round(m.totals.kcal).toLocaleString("en-GB"),
        name: planMealTitle(m),
        carbsG: Math.round(m.totals.carbsG),
        fatG: Math.round(m.totals.fatG),
        proteinG: Math.round(m.totals.proteinG),
      })),
    gapMeal: firstEmptyMeal(plan)?.name ?? null,
    inShoppingList,
    conflict: cache.conflictPlanIds.includes(plan.id),
  };
}

/**
 * <PlanTabContainer> — Fuel → Plan (PER-133). Picks the plan to show (the
 * one chosen in "Your plans", else the default), compares it with the
 * person's own target, and wires adding a meal or the whole plan to today
 * (offline, through PER-132's batch logging), Duplicate, Edit, the shopping
 * list and the Mealprint entry points. A coach plan waiting for an answer
 * opens the C6 sheet once.
 */
export function PlanTabContainer({
  active,
  autoOpen = active,
}: {
  /** The Plan section is showing: read and refresh its data. */
  active: boolean;
  /**
   * Fuel is the screen on top: a waiting coach plan may open its sheet.
   * Separate from `active` so focus changes don't re-fetch (Inspector Brad,
   * #554).
   */
  autoOpen?: boolean;
}) {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const plans = useNutritionPlans(active);
  const shopping = usePlansShoppingList(active);
  const userMeals = useUserMeals(active);
  const mealprintGate = useMealprintGate();
  const manualGate = useManualMealPlansGate();
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const selectedPlanId = usePlanSheets((s) => s.selectedPlanId);
  const select = usePlanSheets((s) => s.select);
  const openSwitch = usePlanSheets((s) => s.openSwitch);
  const openCoachPlan = usePlanSheets((s) => s.openCoachPlan);
  const openPlanMeal = usePlanSheets((s) => s.openPlanMeal);
  const openLogPlanMeal = usePlanSheets((s) => s.openLogPlanMeal);
  const logRequest = usePlanSheets((s) => s.logRequest);
  const clearLogRequest = usePlanSheets((s) => s.clearLogRequest);
  const showFuelSection = usePlanSheets((s) => s.showFuelSection);
  const autoShown = usePlanSheets((s) => s.autoShown);
  // A notice belongs to one plan and shows only while that plan is on screen,
  // followed through a synced local id (Inspector Brad, #554).
  const [notice, setNoticeFor] = useState<{
    planId: string;
    text: string;
  } | null>(null);

  const cache = plans.cache;
  const ref = useMemo(() => {
    // Only the person's own plans: never one a coach made for clients.
    const picked = selectedPlanId ? findOwnPlan(cache, selectedPlanId) : null;
    if (picked) return picked;
    const id = defaultPlanId(cache);
    return id ? findOwnPlan(cache, id) : null;
  }, [cache, selectedPlanId]);

  // A coach plan that's waiting for an answer opens C6 once per session, and
  // only when no other plan sheet is open: one at a time (Inspector Brad, #554).
  const sheetOpen = usePlanSheets((s) => s.sheet !== null);
  // Root Fuel sheets (Mealprint, Scan, Quick add…) don't blur Fuel, so wait
  // for those too (Inspector Brad, #554).
  const fuelSheetOpen = useFuelSheets((s) => s.sheet !== null);
  useEffect(() => {
    if (!autoOpen || sheetOpen || fuelSheetOpen) return;
    const waiting = newCoachPlans(cache).find(
      (c) => !autoShown.includes(c.plan.id),
    );
    if (waiting) openCoachPlan(waiting.plan.id, true);
  }, [autoOpen, sheetOpen, fuelSheetOpen, cache, autoShown, openCoachPlan]);

  // Opening a coach plan clears its "updated" marker on the server; the
  // marker stays on screen for this visit. PER-191: the first open also
  // tells the coach it was opened.
  const shownUpdated = useRef(new Set<string>());
  const coachRef = ref?.kind === "coach" ? ref : null;
  const isUpdated = coachRef?.fromCoach.updatedSinceSeen ?? false;
  const notOpened = coachRef?.fromCoach.openedAt === null;
  if (coachRef && isUpdated) shownUpdated.current.add(coachRef.plan.id);
  const markSeen = plans.markSeen;
  useEffect(() => {
    if (active && coachRef && (isUpdated || notOpened)) {
      void markSeen(coachRef.plan.id);
    }
  }, [active, coachRef, isUpdated, notOpened, markSeen]);

  // Once its plan leaves the screen a notice is done; coming back doesn't
  // show it again (Inspector Brad, #554).
  useEffect(() => {
    if (notice && (!ref || resolvePlanId(cache, notice.planId) !== ref.plan.id))
      setNoticeFor(null);
  }, [notice, ref, cache]);

  const target = userId ? storage.getCachedNutritionTarget(userId) : null;
  const vm = useMemo(
    () =>
      ref
        ? planViewModel(
            ref,
            target,
            cache,
            isPlanInShoppingList(shopping.value.list, ref.plan.id),
            shownUpdated.current.has(ref.plan.id),
          )
        : null,
    [ref, target, cache, shopping.value.list],
  );

  const addToToday = useCallback(
    async (
      plan: NutritionPlan,
      mealId: string | null,
      targetUserMealId?: string,
    ) => {
      const day = localDayISO();
      const entries = await plans.addToDay(
        plan,
        mealId,
        userMeals.meals,
        loggedAtNoonUtc(day),
        targetUserMealId,
      );
      // Entries come back once they're in the local log, online or queued.
      if (entries.length === 0) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notifyMutated();
      // Land on the Log for that day so the person sees what went in and can
      // change it (Brad, 15 Dec).
      showFuelSection("log", day);
      const meal = mealId ? plan.meals.find((m) => m.id === mealId) : null;
      setNoticeFor({
        planId: plan.id,
        text: meal
          ? `Added ${planMealTitle(meal)} to today's log.`
          : `Added ${plan.name} to today's log.`,
      });
    },
    [plans, userMeals.meals, notifyMutated, showFuelSection],
  );

  // "Add to today" picks which of Your meals a plan meal goes in on a
  // root-mounted sheet; the confirmed pick comes back here to be logged.
  useEffect(() => {
    if (!logRequest) return;
    clearLogRequest();
    const target = findPlan(cache, logRequest.planId);
    if (target)
      void addToToday(target.plan, logRequest.mealId, logRequest.userMealId);
  }, [logRequest, clearLogRequest, cache, addToToday]);

  // PER-134: one Mealprint page; it shows the locked page (N26) itself.
  const openMealprintFor = useCallback(
    (mode: MealprintMode, target?: MealprintTarget) => {
      if (!mealprintGate.isResolved) return;
      openMealprint(mode, target);
    },
    [mealprintGate],
  );

  const onBuildOwn = useCallback(
    (query = "") => {
      if (!manualGate.isResolved) return;
      if (!manualGate.allowed) {
        manualGate.onUpgrade();
        return;
      }
      router.push(`/(app)/fuel/plan-new${query}` as Href);
    },
    [manualGate],
  );

  const state = plans.isLoading ? "loading" : vm ? "plan" : "empty";

  return (
    <PlanTabPresenter
      state={state}
      plan={vm}
      notice={
        notice && ref && resolvePlanId(cache, notice.planId) === ref.plan.id
          ? notice.text
          : null
      }
      onOpenSwitch={openSwitch}
      onOwnerAction={() => {
        if (!ref) return;
        if (ref.kind === "mine") {
          router.push(
            `/(app)/fuel/plan-edit?id=${encodeURIComponent(ref.plan.id)}` as Href,
          );
          return;
        }
        void plans.duplicate(ref.plan).then((copy) => {
          if (!copy) return;
          select(copy.id);
          setNoticeFor({
            planId: copy.id,
            text: `Duplicated into your plans as ${copy.name}.`,
          });
        });
      }}
      onOpenMeal={(mealId) => {
        if (!ref) return;
        // A coach's plan can't be changed: show the meal read-only.
        if (ref.kind === "coach") {
          openPlanMeal({ planId: ref.plan.id, mealId });
          return;
        }
        router.push(
          `/(app)/fuel/plan-edit?id=${encodeURIComponent(ref.plan.id)}` as Href,
        );
      }}
      onLogMeal={(mealId) => {
        // Ask which of Your meals it goes in (starting on its own slot).
        if (ref) openLogPlanMeal({ planId: ref.plan.id, mealId });
      }}
      onLogAll={() => {
        if (ref) void addToToday(ref.plan, null);
      }}
      onAddFood={() => {
        if (ref?.kind !== "mine") return;
        router.push(
          `/(app)/fuel/plan-edit?id=${encodeURIComponent(ref.plan.id)}` as Href,
        );
      }}
      onFillWithMealprint={() => {
        const gap = ref ? firstEmptyMeal(ref.plan) : null;
        openMealprintFor("meal", { slot: gap?.logSlot });
      }}
      onShoppingList={() => {
        if (!ref) return;
        if (!isPlanInShoppingList(shopping.value.list, ref.plan.id)) {
          void shopping.setPlanIncluded(ref.plan.id, true);
        }
        router.push("/(app)/fuel/plans-shopping" as Href);
      }}
      shoppingListHasPlans={(shopping.value.list?.plans.length ?? 0) > 0}
      onOpenShoppingList={() =>
        router.push("/(app)/fuel/plans-shopping" as Href)
      }
      onDismissConflict={() => {
        if (ref) plans.clearConflict(ref.plan.id);
      }}
      onBuildOwn={() => onBuildOwn()}
      onStartFromDay={() => onBuildOwn("?from=day")}
      onMealprintBuild={() => openMealprintFor("day")}
    />
  );
}

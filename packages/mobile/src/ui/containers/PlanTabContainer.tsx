import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import * as Haptics from "expo-haptics";
import { t } from "@persistence/i18n";
import { useLanguage } from "@/ui/hooks/useT";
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
import { displayLocale, localDayISO, loggedAtNoonUtc } from "@/shared/utils";
import type { MealSlot, NutritionTarget } from "@/domain/models/nutrition";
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
  shownItemName,
  type PlanRef,
} from "@/domain/services/nutritionPlans.service";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import {
  PlanTabPresenter,
  type PlanViewVM,
} from "@/ui/presenters/fuel/PlanTabPresenter";

const shortDate = (d: Date) =>
  new Intl.DateTimeFormat(displayLocale("en-GB"), {
    day: "numeric",
    month: "short",
  }).format(d);

const SLOT_KEYS = {
  breakfast: "train:plans.slot.breakfast",
  lunch: "train:plans.slot.lunch",
  dinner: "train:plans.slot.dinner",
  snack: "train:plans.slot.snack",
} as const satisfies Record<MealSlot, string>;

/** A built-in meal slot's name, as shown. */
export function slotLabel(slot: MealSlot): string {
  return t(SLOT_KEYS[slot]);
}

const MACRO_LETTER_KEYS = {
  P: "train:plans.macroLetter.protein",
  C: "train:plans.macroLetter.carbs",
  F: "train:plans.macroLetter.fat",
} as const;

/** "2 Oct" — the coach's last edit (a past date, so allowed). */
export function updatedLabel(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : shortDate(d);
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || t("train:plans.yourCoach");
}

/** What's in a plan meal, as one line: "Oats, banana and nut butter". */
export function mealLine(names: readonly string[]): string {
  if (names.length === 0) return t("train:plans.mealLine.nothing");
  if (names.length === 1) return names[0]!;
  return t("train:plans.mealLine.and", {
    start: names.slice(0, -1).join(", "),
    last: names[names.length - 1],
  });
}

/**
 * A plan meal's card title: the name the coach (or the person) gave the meal
 * — "Post-workout shake" — falling back to what's in it when the meal has no
 * name of its own (blank, or just its slot's name, which the caption already
 * shows). In the language on screen, so don't translate the result again.
 */
export function planMealTitle(meal: PlanMeal): string {
  const name = meal.name.trim();
  if (name && name.toLowerCase() !== mealSlotLabel(meal.logSlot).toLowerCase())
    return displayDefaultName(name);
  return meal.items.length > 0
    ? mealLine(meal.items.map(shownItemName))
    : name
      ? displayDefaultName(name)
      : slotLabel(meal.logSlot);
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
    ownerText: !coach
      ? t("train:plans.owner.mine")
      : updated
        ? t("train:plans.owner.coachUpdated", {
            name: coachFirst,
            date: updated,
          })
        : t("train:plans.owner.coach", { name: coachFirst }),
    comparison,
    macroChips: macrosVsTarget(plan.totals, target).map((m) => ({
      letter: m.letter,
      text:
        m.targetG === null
          ? t("train:plans.macroChip.planned", {
              grams: m.plannedG,
              letter: t(MACRO_LETTER_KEYS[m.letter]),
            })
          : t("train:plans.macroChip.vsTarget", {
              grams: m.plannedG,
              target: m.targetG,
              letter: t(MACRO_LETTER_KEYS[m.letter]),
            }),
    })),
    meals: plan.meals
      .filter((m) => m.items.length > 0)
      .map((m) => ({
        id: m.id,
        slot: slotLabel(m.logSlot),
        kcal: Math.round(m.totals.kcal).toLocaleString(displayLocale("en-GB")),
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
  const language = useLanguage();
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
    /** Read when shown, so it follows the language. */
    say: () => string;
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
    // The text is read in the language on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ref, target, cache, shopping.value.list, language],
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
        say: () =>
          t("train:plans.addedToLog", {
            name: meal ? planMealTitle(meal) : plan.name,
          }),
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
          ? notice.say()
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
            say: () => t("train:plans.duplicated", { name: copy.name }),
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

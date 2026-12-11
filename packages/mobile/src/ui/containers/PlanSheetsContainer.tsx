import { useEffect, useMemo, useState } from "react";
import { router, type Href } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useMealprintGate } from "@/ui/hooks/useMealprintGate";
import { openMealprint } from "@/ui/hooks/openMealprint";
import { useManualMealPlansGate } from "@/ui/hooks/useManualMealPlansGate";
import { usePlanSheets } from "@/state/plan-sheets";
import type {
  NutritionPlansCache,
  PlanItem,
  PlanMeal,
} from "@/domain/models/nutritionPlans";
import type { UserMeal } from "@/domain/models/userMeals";
import { activeUserMeals } from "@/domain/services/userMeals.service";
import {
  compareWithTarget,
  defaultPlanId,
  findOwnPlan,
  findPlan,
  macrosVsTarget,
  mealSlotLabel,
  planItemAmount,
  userMealForPlanMeal,
  visibleCoachPlans,
  visibleOwnPlans,
} from "@/domain/services/nutritionPlans.service";
import {
  PlanMealDetailSheetPresenter,
  PlanMealLogSheetPresenter,
  type PlanMealItemVM,
} from "@/ui/presenters/fuel/PlanMealSheetsPresenter";
import {
  CoachPlanSheetPresenter,
  PlanSwitchSheetPresenter,
  type SwitchGroupVM,
} from "@/ui/presenters/fuel/PlanSheetsPresenter";
import { firstName, mealLine, planMealTitle } from "./PlanTabContainer";

const kcal = (n: number) => `${Math.round(n).toLocaleString("en-GB")} kcal`;

/** N7 groups: each coach's plans (violet), then mine (cyan). */
export function switchGroups(
  cache: NutritionPlansCache,
  selectedId: string | null,
): SwitchGroupVM[] {
  // The same fallback as the Plan tab: a pick that's gone shows the default.
  const picked = selectedId ? findOwnPlan(cache, selectedId) : null;
  const current = picked ? picked.plan.id : defaultPlanId(cache);
  const byCoach = new Map<string, SwitchGroupVM>();
  for (const c of visibleCoachPlans(cache)) {
    const key = `coach-${c.coach.id}`;
    if (!byCoach.has(key)) {
      byCoach.set(key, {
        key,
        title: `From ${firstName(c.coach.name)} · your coach`,
        coach: true,
        rows: [],
      });
    }
    const tag =
      c.status === "sent" ? " · New" : c.updatedSinceSeen ? " · Updated" : "";
    byCoach.get(key)!.rows.push({
      id: c.plan.id,
      name: c.plan.name,
      sub: `${kcal(c.plan.totals.kcal)}${tag}`,
      initial: (firstName(c.coach.name)[0] ?? "C").toUpperCase(),
      selected: c.plan.id === current,
    });
  }
  const mine = visibleOwnPlans(cache).map((p) => ({
    id: p.id,
    name: p.name,
    sub: kcal(p.totals.kcal),
    initial: (p.name.trim()[0] ?? "P").toUpperCase(),
    selected: p.id === current,
  }));
  return [
    ...byCoach.values(),
    ...(mine.length > 0
      ? [{ key: "mine", title: "Mine", coach: false, rows: mine }]
      : []),
  ];
}

const g = (n: number) => `${Math.round(n * 10) / 10}g`;

/** One plan item as the read-only meal detail lists it. */
export function planMealItemVM(item: PlanItem): PlanMealItemVM {
  const ingredients = item.recipe?.ingredients ?? [];
  return {
    id: item.id,
    name: item.name,
    kcal: Math.round(item.kcal),
    macros: `${g(item.carbsG)} C · ${g(item.fatG)} F · ${g(item.proteinG)} P`,
    amount: planItemAmount(item),
    ingredients:
      ingredients.length > 0
        ? ingredients
            .map((i) => `${i.name} ${i.quantity} ${i.unit}`.trim())
            .join(", ")
        : null,
  };
}

/**
 * The one of Your meals "Add to today" starts on: the meal the plan meal
 * matches (same name, else its slot's default), else any meal for its slot,
 * else the first.
 */
export function defaultLogMealId(
  planMeal: PlanMeal,
  userMeals: readonly UserMeal[],
): string {
  const meals = activeUserMeals(userMeals);
  return (
    userMealForPlanMeal(planMeal, userMeals)?.id ??
    meals.find((m) => m.logSlot === planMeal.logSlot)?.id ??
    meals[0]?.id ??
    ""
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "C"
  );
}

/**
 * <PlanSheetsContainer> — root-mounted N7 "Your plans", C6 "New meal plan
 * from <coach>" (PER-133), a plan meal's read-only detail and its "Add to
 * today" meal picker. Picking a plan shows it on the Plan tab. C6's View plan
 * shows the coach's plan and tells the coach it's in the athlete's plans.
 */
export function PlanSheetsContainer() {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const sheet = usePlanSheets((s) => s.sheet);
  const coachPlanId = usePlanSheets((s) => s.coachPlanId);
  const selectedPlanId = usePlanSheets((s) => s.selectedPlanId);
  const select = usePlanSheets((s) => s.select);
  const close = usePlanSheets((s) => s.close);
  const openCoachPlan = usePlanSheets((s) => s.openCoachPlan);
  const planMealRef = usePlanSheets((s) => s.planMeal);
  const openLogPlanMeal = usePlanSheets((s) => s.openLogPlanMeal);
  const requestLog = usePlanSheets((s) => s.requestLog);
  const plans = useNutritionPlans(sheet !== null);
  const userMeals = useUserMeals(sheet === "logPlanMeal");
  const mealprintGate = useMealprintGate();
  const manualGate = useManualMealPlansGate();

  const groups = useMemo(
    () => switchGroups(plans.cache, selectedPlanId),
    [plans.cache, selectedPlanId],
  );

  const coach = coachPlanId
    ? (visibleCoachPlans(plans.cache).find((c) => c.plan.id === coachPlanId) ??
      null)
    : null;
  const target = userId ? storage.getCachedNutritionTarget(userId) : null;

  const mealRef = planMealRef
    ? findPlan(plans.cache, planMealRef.planId)
    : null;
  const planMeal =
    mealRef?.plan.meals.find((m) => m.id === planMealRef?.mealId) ?? null;
  const logOpen = sheet === "logPlanMeal";
  const [logMealId, setLogMealId] = useState("");
  // Each open starts on the meal the plan meal matches; a list that loads
  // while open keeps the pick unless it no longer exists.
  const defaultLogId = planMeal
    ? defaultLogMealId(planMeal, userMeals.meals)
    : "";
  useEffect(() => {
    if (logOpen) setLogMealId(defaultLogId);
    // Only on open (and on the meal changing), not on every list refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logOpen, planMeal?.id]);
  const logChoices = useMemo(
    () =>
      activeUserMeals(userMeals.meals).map((m) => ({
        key: m.id,
        label: m.name,
      })),
    [userMeals.meals],
  );
  const pickedLogId = logChoices.some((c) => c.key === logMealId)
    ? logMealId
    : defaultLogId;

  return (
    <>
      <PlanSwitchSheetPresenter
        visible={sheet === "switch"}
        groups={groups}
        onClose={close}
        onPick={(id) => {
          select(id);
          const waiting = visibleCoachPlans(plans.cache).find(
            (c) => c.plan.id === id && c.status === "sent",
          );
          if (waiting) openCoachPlan(id);
          else close();
        }}
        onNewPlan={() => {
          close();
          if (!manualGate.isResolved) return;
          if (!manualGate.allowed) manualGate.onUpgrade();
          else router.push("/(app)/fuel/plan-new" as Href);
        }}
        onMealprint={() => {
          close();
          if (!mealprintGate.isResolved) return;
          openMealprint("day");
        }}
      />
      {coach ? (
        <CoachPlanSheetPresenter
          visible={sheet === "coachPlan"}
          coachName={coach.coach.name}
          coachInitials={initials(coach.coach.name)}
          planName={coach.plan.name}
          note={coach.note}
          comparison={compareWithTarget(coach.plan.totals, target)}
          planned={coach.plan.totals}
          macros={macrosVsTarget(coach.plan.totals, target)}
          meals={coach.plan.meals.map((m) => ({
            id: m.id,
            slot: m.name,
            name: mealLine(m.items.map((i) => i.name)),
            kcal: Math.round(m.totals.kcal).toLocaleString("en-GB"),
          }))}
          onClose={close}
          onView={() => {
            close();
            select(coach.plan.id);
            if (coach.status === "sent") {
              void plans.answerCoachPlan(coach.plan.id, true);
            }
          }}
        />
      ) : null}
      {mealRef && planMeal ? (
        <>
          <PlanMealDetailSheetPresenter
            visible={sheet === "planMeal"}
            onClose={close}
            eyebrow={`${mealSlotLabel(planMeal.logSlot)} · ${mealRef.plan.name}`}
            title={planMealTitle(planMeal)}
            kcal={planMeal.totals.kcal}
            carbsG={Math.round(planMeal.totals.carbsG)}
            fatG={Math.round(planMeal.totals.fatG)}
            proteinG={Math.round(planMeal.totals.proteinG)}
            items={planMeal.items.map(planMealItemVM)}
            onAddToToday={() =>
              openLogPlanMeal({
                planId: mealRef.plan.id,
                mealId: planMeal.id,
              })
            }
          />
          <PlanMealLogSheetPresenter
            visible={logOpen}
            onClose={close}
            mealName={planMealTitle(planMeal)}
            meals={logChoices}
            value={pickedLogId}
            onChange={setLogMealId}
            onConfirm={() => {
              if (!pickedLogId) return;
              requestLog({
                planId: mealRef.plan.id,
                mealId: planMeal.id,
                userMealId: pickedLogId,
              });
            }}
          />
        </>
      ) : null}
    </>
  );
}

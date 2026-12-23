import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";

import {
  clientsPill,
  kcalText,
  librarySubline,
} from "@/domain/services/coachMealPlans.service";
import {
  compareWithTarget,
  findPlan,
  macrosVsTarget,
  planItemAmount,
} from "@/domain/services/nutritionPlans.service";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useT } from "@/ui/hooks/useT";
import { CoachPlanViewPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanViewPresenter";
import { useCoachPlanActions } from "./useCoachPlanActions";

/**
 * `/(app)/coach-meal-plans/view?id=` — a library plan, read-only (Brad,
 * 15 Dec 2026). Edit opens the editor (its Back and Save come back here);
 * "Assign to a client" and the ⋯ menu are the library's plan actions. The
 * plan is read from the phone's plans cache (PER-133), so it opens offline;
 * a plan that isn't there (deleted, or gone elsewhere) leaves.
 */
export function CoachPlanViewContainer() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const t = useT();
  const online = useOnlineStatus();
  const plans = useNutritionPlans();
  const [toast, setToast] = useState<string | null>(null);
  const left = useRef(false);
  const leave = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };

  const ref = id ? findPlan(plans.cache, id) : null;
  const plan = ref?.kind === "mine" ? ref.plan : null;
  const actions = useCoachPlanActions({
    plans,
    onEdit: (planId) =>
      router.push(
        `/(app)/coach-meal-plans/edit?id=${encodeURIComponent(planId)}` as never,
      ),
    onToast: setToast,
    onDeleted: leave,
  });

  const missing = !plan && !plans.isLoading;
  useEffect(() => {
    if (missing) leave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing]);

  if (!plan) return null;

  const canAssign = actions.canAssign(plan.id);
  const meals = [...plan.meals].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <>
      <CoachPlanViewPresenter
        name={plan.name}
        subline={librarySubline(plan)}
        clients={clientsPill(plans.cache.clientCounts?.[plan.id]).text}
        comparison={compareWithTarget(plan.totals, null)}
        planned={plan.totals}
        macros={macrosVsTarget(plan.totals, null)}
        meals={meals.map((m) => ({
          id: m.id,
          name: m.name,
          kcal: t("coachTools:common.kcal", { kcal: kcalText(m.totals.kcal) }),
          items: [...m.items]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((it) => ({
              id: it.id,
              name: it.name,
              amount: planItemAmount(it),
              kcal: kcalText(it.kcal),
            })),
        }))}
        canAssign={canAssign}
        assignNote={
          canAssign
            ? null
            : !online
              ? t("coachTools:nutrition.assignOffline")
              : t("coachTools:nutrition.assignSyncing")
        }
        conflict={plans.cache.conflictPlanIds.includes(plan.id)}
        toast={toast}
        onDismissToast={() => setToast(null)}
        onBack={leave}
        onEdit={() =>
          router.push(
            `/(app)/coach-meal-plans/edit?id=${encodeURIComponent(plan.id)}` as never,
          )
        }
        onAssign={() => actions.openAssign(plan.id)}
        onMore={() => actions.openMenu(plan.id)}
        onDismissConflict={() => plans.clearConflict(plan.id)}
      />
      {actions.sheets}
    </>
  );
}

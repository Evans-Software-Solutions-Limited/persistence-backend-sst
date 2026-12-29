import { useCallback, useMemo, useState } from "react";
import { router, type Href } from "expo-router";
import { t as translate } from "@persistence/i18n";
import { showPopUp } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";
import type {
  NutritionPlansCache,
  PlansShoppingAisle,
  PlansShoppingList,
} from "@/domain/models/nutritionPlans";
import {
  isClientPlan,
  isFollowedCoachPlan,
  isPlanInShoppingList,
  shoppingProgress,
  visibleCoachPlans,
  visibleMyPlans,
} from "@/domain/services/nutritionPlans.service";
import {
  useNutritionPlans,
  usePlansShoppingList,
} from "@/ui/hooks/useNutritionPlans";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  PlansShoppingAddSheetPresenter,
  type PlansShoppingPlanRowVM,
} from "@/ui/presenters/fuel/PlansShoppingAddSheetPresenter";
import {
  PlansShoppingListPresenter,
  type PlansShoppingAisleVM,
  type PlansShoppingChipVM,
  type PlansShoppingView,
} from "@/ui/presenters/fuel/PlansShoppingListPresenter";

/** N23: aisles in this order; any other aisle goes last; empty ones hidden. */
export const AISLE_ORDER = [
  "Meat & fish",
  "Dairy & eggs",
  "Fruit & veg",
  "Bakery",
  "Cupboard",
  "Other",
] as const;

export function orderAisles(
  aisles: readonly PlansShoppingAisle[],
): PlansShoppingAisle[] {
  const rank = (a: string) => {
    const i = (AISLE_ORDER as readonly string[]).indexOf(a);
    return i === -1 ? AISLE_ORDER.length : i;
  };
  return aisles
    .filter((a) => a.items.length > 0)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a.aisle) - rank(y.a.aisle) || x.i - y.i)
    .map(({ a }) => a);
}

/** One chip per plan in the list, named from the phone's plans. */
export function shoppingChips(
  list: PlansShoppingList,
  cache: NutritionPlansCache,
): PlansShoppingChipVM[] {
  const names = new Map<string, string>();
  for (const p of cache.mine) names.set(p.id, p.name);
  for (const c of cache.fromCoaches) names.set(c.plan.id, c.plan.name);
  return list.plans.map((ref) => {
    if (ref.nutritionPlanId) {
      return {
        key: ref.nutritionPlanId,
        label:
          names.get(ref.nutritionPlanId) ??
          translate("train:plans.shopping.planFallback"),
      };
    }
    return {
      key: `mealprint-${ref.mealPlanId}`,
      label: translate("train:plans.shopping.mealprintPlan"),
    };
  });
}

/** Every plan the person can put in the list, ticked when it's in. */
export function shoppingPlanRows(
  list: PlansShoppingList | null,
  cache: NutritionPlansCache,
): PlansShoppingPlanRowVM[] {
  // A coach's plans for clients stay out, unless already on the list.
  const mine = visibleMyPlans(cache)
    .filter((p) => !isClientPlan(cache, p) || isPlanInShoppingList(list, p.id))
    .map((p) => ({
      id: p.id,
      name: p.name,
      sub: translate("train:plans.shopping.yours"),
      fromCoach: false,
      included: isPlanInShoppingList(list, p.id),
    }));
  const coach = visibleCoachPlans(cache)
    .filter(
      (c) => isFollowedCoachPlan(c) || isPlanInShoppingList(list, c.plan.id),
    )
    .map((c) => ({
      id: c.plan.id,
      name: c.plan.name,
      sub: translate("train:plans.shopping.from", { name: c.coach.name }),
      fromCoach: true,
      included: isPlanInShoppingList(list, c.plan.id),
    }));
  return [...mine, ...coach];
}

/**
 * <PlansShoppingListContainer> — N23 shopping list across every added plan
 * (PER-133). Cache-first: the last list read shows offline, ticks stay on the
 * phone, and the "+" sheet adds or takes out plans (queued when offline).
 */
export function PlansShoppingListContainer() {
  const t = useT();
  const shopping = usePlansShoppingList();
  const plans = useNutritionPlans();
  const online = useOnlineStatus();
  const [sheetOpen, setSheetOpen] = useState(false);

  const { list, ticked } = shopping.value;
  const { refresh, toggleTick, setPlanIncluded, clear } = shopping;

  const view: PlansShoppingView = useMemo(() => {
    if (list === null) {
      if (shopping.isLoading) return online ? "loading" : "offline";
      if (shopping.hasError) return online ? "error" : "offline";
      return "empty";
    }
    return list.plans.length === 0 ? "empty" : "list";
  }, [list, shopping.isLoading, shopping.hasError, online]);

  const aisles: PlansShoppingAisleVM[] = useMemo(() => {
    if (!list) return [];
    const on = new Set(ticked);
    return orderAisles(list.aisles).map((a) => ({
      aisle: a.aisle,
      items: a.items.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        ticked: on.has(i.id),
      })),
    }));
  }, [list, ticked]);

  const chips = useMemo(
    () => (list ? shoppingChips(list, plans.cache) : []),
    // The text is read in the language on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, plans.cache, t],
  );
  const rows = useMemo(
    () => shoppingPlanRows(list, plans.cache),
    // The text is read in the language on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, plans.cache, t],
  );
  const { done, total } = shoppingProgress(list, ticked);

  const onRefresh = useCallback(() => {
    void refresh();
  }, [refresh]);
  // Back to whichever screen opened the list (Log, Meals, Plan, Mealprint,
  // a saved plan); opened from an old link with nothing under it, back to
  // Fuel rather than nowhere.
  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/(tabs)/fuel" as Href);
  }, []);
  const onAdd = useCallback(() => setSheetOpen(true), []);
  const onClose = useCallback(() => setSheetOpen(false), []);
  const onClear = useCallback(() => {
    showPopUp(
      t("train:plans.shopping.clearTitle"),
      t("train:plans.shopping.clearBody"),
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("train:plans.shopping.clear"),
          style: "destructive",
          onPress: () => void clear(),
        },
      ],
    );
  }, [clear, t]);
  const onTogglePlan = useCallback(
    (planId: string, include: boolean) => {
      void setPlanIncluded(planId, include);
    },
    [setPlanIncluded],
  );

  return (
    <PlansShoppingListPresenter
      view={view}
      chips={chips}
      done={done}
      total={total}
      aisles={aisles}
      refreshing={shopping.isRefreshing}
      onRefresh={onRefresh}
      onToggle={toggleTick}
      onBack={onBack}
      onAdd={onAdd}
      onRetry={onRefresh}
      onClear={onClear}
      sheet={
        <PlansShoppingAddSheetPresenter
          visible={sheetOpen}
          onClose={onClose}
          plans={rows}
          onToggle={onTogglePlan}
        />
      }
    />
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import {
  newPlanAccepts,
  newPlanResolver,
  type NewPlanContext,
  type NewPlanValues,
} from "@/ui/forms/planForms";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { localIdFactory } from "@/application/commands/localId";
import { currentLanguage, translator } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import type { FuelToday } from "@/domain/models/nutrition";
import {
  PLAN_MEALS_MAX,
  type NutritionPlan,
  type PlanMeal,
} from "@/domain/models/nutritionPlans";
import type { UserMeal } from "@/domain/models/userMeals";
import { entryDisplayLabel } from "@/domain/services";
import {
  cleanPlanName,
  copyPlanMeals,
  newDraftPlan,
  planMealsFromDay,
  visibleOwnPlans,
  resolvePlanId,
  tooManyMealsWithFood,
  withPlanMeals,
} from "@/domain/services/nutritionPlans.service";
import { addDaysISO, displayLocale, localDayISO } from "@/shared/utils";
import { usePlanDraft } from "@/state/plan-draft";
import { usePlanSheets } from "@/state/plan-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useGetMeals } from "@/ui/hooks/useGetMeals";
import { useGetNutritionTarget } from "@/ui/hooks/useGetNutritionTarget";
import { useGetRecipes } from "@/ui/hooks/useGetRecipes";
import { useManualMealPlansGate } from "@/ui/hooks/useManualMealPlansGate";
import { mealprintHref } from "@/ui/hooks/openMealprint";
import {
  useNutritionPlans,
  usePlansShoppingList,
} from "@/ui/hooks/useNutritionPlans";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  NewPlanPresenter,
  type StartFrom,
  type StartOptionVM,
} from "@/ui/presenters/fuel/plans/NewPlanPresenter";
import { PlanSavedPresenter } from "@/ui/presenters/fuel/plans/PlanSavedPresenter";
import { PlanBuilderContainer } from "./PlanBuilderContainer";
import { PlanMealsSheetContainer } from "./PlanMealsSheetContainer";
import { fmt } from "./planViewModels";

const dayFormat = () =>
  new Intl.DateTimeFormat(displayLocale("en-GB"), {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

/** "Wed 18 Nov". */
export function pastDayLabel(iso: string): string {
  const label = dayFormat().format(new Date(`${iso}T12:00:00`));
  // English drops the comma after the weekday; German keeps it.
  return currentLanguage() === "en" ? label.replace(",", "") : label;
}

/** The English of the two day refusals; the screen gets its own language. */
export const DAY_NOT_ON_PHONE = translator("en")(
  "train:plans.new.dayNotOnPhone",
);

export const DAY_TOO_MANY_MEALS = translator("en")(
  "train:plans.new.dayTooManyMeals",
  { max: PLAN_MEALS_MAX },
);

function startFromParam(v: unknown): StartFrom {
  return v === "day" || v === "plan" ? v : "empty";
}

type Step = "start" | "build" | "saved";

/**
 * <NewPlanContainer> — `fuel/plan-new` (PER-133): N28 New plan → N29/N32
 * Build → N33 Saved, in one route. Making your own plan needs Premium,
 * Premium+ or a coach tier: anyone else is sent to the paywall.
 *
 * `?from=day|plan|empty` preselects a Start from option (the Plan tab's
 * "Start from a past day" row).
 */
export function NewPlanContainer() {
  const t = useT();
  const params = useLocalSearchParams<{ from?: string }>();
  const gate = useManualMealPlansGate();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const target = useGetNutritionTarget().data ?? null;
  const userMeals = useUserMeals();
  const plans = useNutritionPlans();
  const shopping = usePlansShoppingList(false);
  const savedMeals = useGetMeals();
  const recipes = useGetRecipes();
  const startDraft = usePlanDraft((s) => s.start);
  const clearDraft = usePlanDraft((s) => s.clear);

  const initialFrom = startFromParam(params.from);
  const [step, setStep] = useState<Step>("start");
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [from, setFrom] = useState<StartFrom>(initialFrom);
  const [day, setDay] = useState<string | null>(null);
  const [sourcePlanId, setSourcePlanId] = useState<string | null>(null);
  const [calendar, setCalendar] = useState(initialFrom === "day");
  const [picker, setPicker] = useState(initialFrom === "plan");
  const [mealsSheet, setMealsSheet] = useState(false);
  const [saved, setSaved] = useState<NutritionPlan | null>(null);
  const [addingToList, setAddingToList] = useState(false);

  // Free: no New plan. Send them to the paywall once, from the Plan tab.
  const sentToPaywall = useRef(false);
  useEffect(() => {
    if (gate.isResolved && !gate.allowed && !sentToPaywall.current) {
      sentToPaywall.current = true;
      router.back();
      gate.onUpgrade();
    }
  }, [gate]);

  const myPlans = visibleOwnPlans(plans.cache);
  // Follow the pick through a synced local id (Inspector Brad, #554).
  const sourceId = sourcePlanId
    ? resolvePlanId(plans.cache, sourcePlanId)
    : null;
  const sourcePlan = myPlans.find((p) => p.id === sourceId) ?? null;
  const ticked = userMeals.meals.filter((m) => !unticked.has(m.id));
  const dayFuel: FuelToday | null =
    day && userId ? storage.getCachedFuelToday(userId, day) : null;

  const nameFor = useMemo(
    () => ({
      food: (id: string) => storage.getCachedFoodById(id)?.name,
      recipe: (id: string) => recipes.data?.find((r) => r.id === id)?.name,
      meal: (id: string) => savedMeals.data?.find((m) => m.id === id)?.name,
    }),
    [storage, recipes.data, savedMeals.data],
  );

  // A day with food in more meals than a plan holds can't be copied whole;
  // say so rather than drop meals (Inspector Brad, #554).
  const dayTooBig = useMemo(() => {
    if (from !== "day" || !dayFuel || !userId) return false;
    let n = 0;
    const probeId = () => `probe-${n++}`;
    const dayPlan = newDraftPlan({
      id: "probe",
      ownerId: userId,
      name: "probe",
      meals: planMealsFromDay(dayFuel, userMeals.meals, probeId),
      now: new Date(0).toISOString(),
    });
    return tooManyMealsWithFood(dayPlan, ticked, userMeals.meals);
  }, [from, dayFuel, userId, userMeals.meals, ticked]);

  // New plan is a react-hook-form (PER-147). The rules that depend on the
  // screen (meals ticked, the day or plan picked) are its context.
  const formContext: NewPlanContext = {
    from,
    meals: ticked.length,
    dayReady: dayFuel !== null && !dayTooBig,
    planReady: sourcePlan !== null,
  };
  const form = useForm<NewPlanValues>({
    resolver: newPlanResolver,
    defaultValues: { name: "" },
    context: formContext,
  });
  const name = form.watch("name");
  const cleanName = cleanPlanName(name);
  const canContinue = newPlanAccepts({ name }, formContext);

  const onContinue = useCallback(() => {
    if (from === "mealprint") {
      // PER-134: Mealprint Whole day takes over this screen (or shows the
      // locked page when Mealprint isn't included).
      router.replace(mealprintHref("day"));
      return;
    }
    if (!cleanName || !userId || (from === "day" && dayTooBig)) return;
    let base: PlanMeal[] = [];
    if (from === "day" && dayFuel) {
      base = planMealsFromDay(dayFuel, userMeals.meals, localIdFactory, (e) =>
        entryDisplayLabel(e, nameFor),
      );
    } else if (from === "plan" && sourcePlan) {
      base = copyPlanMeals(sourcePlan, localIdFactory);
    }
    const draft = newDraftPlan({
      id: `local-${localIdFactory()}`,
      ownerId: userId,
      name: cleanName,
      meals: base,
      now: new Date().toISOString(),
    });
    startDraft(
      "new",
      withPlanMeals(draft, ticked, localIdFactory, userMeals.meals),
    );
    setStep("build");
  }, [
    from,
    cleanName,
    userId,
    dayTooBig,
    dayFuel,
    userMeals.meals,
    nameFor,
    sourcePlan,
    startDraft,
    ticked,
  ]);

  const leaveAfterSave = useLeaveAfterSave();
  const leave = useCallback(() => {
    clearDraft();
    router.back();
  }, [clearDraft]);

  if (!gate.isResolved || !gate.allowed) return null;

  if (step === "saved" && saved) {
    return (
      <PlanSavedPresenter
        name={saved.name}
        mealCount={saved.meals.length}
        kcal={saved.totals.kcal}
        proteinG={saved.totals.proteinG}
        onClose={leave}
        onViewInPlan={() => {
          // Show the plan just saved, not the tab's earlier pick
          // (Inspector Brad, #554). findPlan follows its id once synced.
          usePlanSheets.getState().select(saved.id);
          leave();
        }}
        addingToList={addingToList}
        onShoppingList={() => {
          setAddingToList(true);
          void shopping.setPlanIncluded(saved.id, true).then(() => {
            setAddingToList(false);
            leaveAfterSave(() => {
              clearDraft();
              router.push("/(app)/fuel/plans-shopping" as Href);
            });
          });
        }}
      />
    );
  }

  if (step === "build") {
    return (
      <PlanBuilderContainer
        mode="new"
        onBack={() => setStep("start")}
        onCreated={(plan) => {
          setSaved(plan);
          setStep("saved");
        }}
      />
    );
  }

  const daySub = !day
    ? t("train:plans.new.daySub")
    : !dayFuel
      ? t("train:plans.new.dayNotOnPhone")
      : dayTooBig
        ? t("train:plans.new.dayTooManyMeals", { max: PLAN_MEALS_MAX })
        : t("train:plans.new.daySubPicked", { date: pastDayLabel(day) });
  const planSub = sourcePlan
    ? t("train:plans.new.planSubPicked", { name: sourcePlan.name })
    : myPlans.length > 0
      ? t("train:plans.new.planSub")
      : t("train:plans.new.planSubNone");

  const options: StartOptionVM[] = (
    [
      ["empty", t("train:plans.new.emptyLabel"), t("train:plans.new.emptySub")],
      ["day", t("train:plans.new.dayLabel"), daySub],
      ["plan", t("train:plans.new.planLabel"), planSub],
      [
        "mealprint",
        t("train:plans.new.mealprintLabel"),
        t("train:plans.new.mealprintSub"),
      ],
    ] as const
  ).map(([key, label, sub]) => ({
    key,
    label,
    sub,
    selected: from === key,
    gold: key === "mealprint",
  }));

  const today = localDayISO();
  const isTicked = (m: UserMeal) => !unticked.has(m.id);

  return (
    <>
      <NewPlanPresenter
        onBack={leave}
        name={name}
        onName={(v) => form.setValue("name", v, { shouldDirty: true })}
        targetValue={
          target && target.dailyKcal > 0
            ? `${fmt(target.dailyKcal)} kcal`
            : t("train:plans.new.setTarget")
        }
        onTarget={() => router.push("/(app)/fuel/targets" as Href)}
        mealsText={ticked.map((m) => m.name).join(", ")}
        onEditMeals={() => setMealsSheet(true)}
        options={options}
        onOption={(key) => {
          setFrom(key);
          if (key === "day") setCalendar(true);
          if (key === "plan" && myPlans.length > 0) setPicker(true);
        }}
        ctaLabel={
          from === "mealprint"
            ? t("train:plans.new.continueMealprint")
            : t("train:plans.new.startBuilding")
        }
        canContinue={canContinue}
        onContinue={() => void form.handleSubmit(onContinue)()}
        calendarVisible={calendar}
        calendarDay={day ?? addDaysISO(today, -1)}
        maxDay={today}
        onPickDay={(iso) => {
          setDay(iso);
          setCalendar(false);
        }}
        onCloseCalendar={() => setCalendar(false)}
        planPickerVisible={picker}
        plans={myPlans.map((p) => ({
          id: p.id,
          name: p.name,
          sub: t("train:plans.new.planRow", {
            count: p.meals.length,
            kcal: fmt(p.totals.kcal),
          }),
        }))}
        onPickPlan={(id) => {
          setSourcePlanId(id);
          setPicker(false);
        }}
        onClosePlanPicker={() => setPicker(false)}
      />
      <PlanMealsSheetContainer
        visible={mealsSheet}
        onClose={() => setMealsSheet(false)}
        isTicked={isTicked}
        onToggle={(meal) =>
          setUnticked((prev) => {
            const next = new Set(prev);
            if (next.has(meal.id)) next.delete(meal.id);
            else next.add(meal.id);
            return next;
          })
        }
      />
    </>
  );
}

import type { ComponentProps } from "react";

import { FuelPresenter } from "@/ui/presenters/FuelPresenter";
import {
  PlanMealDetailSheetPresenter,
  PlanMealLogSheetPresenter,
} from "@/ui/presenters/fuel/PlanMealSheetsPresenter";
import {
  CoachPlanSheetPresenter,
  PlanSwitchSheetPresenter,
} from "@/ui/presenters/fuel/PlanSheetsPresenter";
import {
  PlanTabPresenter,
  type PlanViewVM,
} from "@/ui/presenters/fuel/PlanTabPresenter";
import { PlansShoppingAddSheetPresenter } from "@/ui/presenters/fuel/PlansShoppingAddSheetPresenter";
import { PlansShoppingListPresenter } from "@/ui/presenters/fuel/PlansShoppingListPresenter";
import { NewPlanPresenter } from "@/ui/presenters/fuel/plans/NewPlanPresenter";
import { PlanAddFoodPresenter } from "@/ui/presenters/fuel/plans/PlanAddFoodPresenter";
import { PlanBuilderPresenter } from "@/ui/presenters/fuel/plans/PlanBuilderPresenter";
import { PlanItemAmountSheetPresenter } from "@/ui/presenters/fuel/plans/PlanItemAmountSheetPresenter";
import { PlanMealsSheetPresenter } from "@/ui/presenters/fuel/plans/PlanMealsSheetPresenter";
import { PlanOptionsSheetPresenter } from "@/ui/presenters/fuel/plans/PlanOptionsSheetPresenter";
import { PlanQuickItemSheetPresenter } from "@/ui/presenters/fuel/plans/PlanQuickItemSheetPresenter";
import { PlanSavedPresenter } from "@/ui/presenters/fuel/plans/PlanSavedPresenter";
import { MealprintDayPresenter } from "@/ui/presenters/mealprint/MealprintDayPresenter";
import {
  MealprintLoggedPresenter,
  MealprintSavedPresenter,
} from "@/ui/presenters/mealprint/MealprintDoneScreens";
import { MealprintHomePresenter } from "@/ui/presenters/mealprint/MealprintHomePresenter";
import { MealprintIdeasPresenter } from "@/ui/presenters/mealprint/MealprintIdeasPresenter";
import { MealprintLockedPresenter } from "@/ui/presenters/mealprint/MealprintLockedPresenter";
import { MealprintPreferencesPresenter } from "@/ui/presenters/mealprint/MealprintPreferencesPresenter";
import { MealprintReviewPresenter } from "@/ui/presenters/mealprint/MealprintReviewPresenter";
import { MealprintStatePresenter } from "@/ui/presenters/mealprint/MealprintStatePresenter";
import { MealprintWorkingPresenter } from "@/ui/presenters/mealprint/MealprintWorkingPresenter";
import type { Scene } from ".";
import { fuelScenes } from "./fuel";

const noop = () => undefined;

const plan: PlanViewVM = {
  id: "p1",
  name: "Cut week",
  kind: "mine",
  updated: false,
  ownerInitial: "C",
  ownerText: "Your plan. Tap a meal to swap it or change the portion.",
  comparison: {
    targetKcal: 2050,
    plannedKcal: 1657,
    toPlanKcal: 393,
    state: "to_plan",
  },
  macroChips: [
    { letter: "P", text: "136 / 180g P" },
    { letter: "C", text: "184 / 200g C" },
    { letter: "F", text: "44 / 60g F" },
  ],
  meals: [
    {
      id: "m1",
      slot: "Breakfast",
      kcal: "410",
      name: "Greek yoghurt, berries and granola",
      carbsG: 52,
      fatG: 9,
      proteinG: 32,
    },
  ],
  gapMeal: "Meal 5",
  inShoppingList: false,
  conflict: true,
};

const planTab: ComponentProps<typeof PlanTabPresenter> = {
  state: "plan",
  plan,
  notice: "Added to today",
  onOpenSwitch: noop,
  onOwnerAction: noop,
  onLogMeal: noop,
  onOpenMeal: noop,
  onLogAll: noop,
  onAddFood: noop,
  onFillWithMealprint: noop,
  onShoppingList: noop,
  shoppingListHasPlans: true,
  onOpenShoppingList: noop,
  onDismissConflict: noop,
  onBuildOwn: noop,
  onStartFromDay: noop,
  onMealprintBuild: noop,
};

/** The Plan section under the day page's own header. */
const planScene = (
  over: Partial<ComponentProps<typeof PlanTabPresenter>>,
): Scene => ({
  render: () => {
    const day = fuelScenes["fuel-day"]!.render();
    return (
      <FuelPresenter
        {...(day.props as ComponentProps<typeof FuelPresenter>)}
        section="plan"
        sectionContent={<PlanTabPresenter {...planTab} {...over} />}
      />
    );
  },
});

const coachPlan: ComponentProps<typeof CoachPlanSheetPresenter> = {
  visible: true,
  coachName: "Ellie Hart",
  coachInitials: "EH",
  planName: "Lean bulk · Training day",
  note: "Use this on lifting days.",
  comparison: {
    targetKcal: 2500,
    plannedKcal: 2476,
    toPlanKcal: 24,
    state: "on_target",
  },
  planned: { proteinG: 180, carbsG: 300, fatG: 70 },
  macros: [],
  meals: [{ id: "m1", slot: "Breakfast", name: "Bagel and eggs", kcal: "535" }],
  onClose: noop,
  onView: noop,
};

const shopping: ComponentProps<typeof PlansShoppingListPresenter> = {
  view: "list",
  chips: [
    { key: "p1", label: "Training day" },
    { key: "p2", label: "Rest day" },
  ],
  done: 1,
  total: 2,
  aisles: [
    {
      aisle: "Cupboard",
      items: [
        { id: "i1", name: "Porridge oats", quantity: "160 g", ticked: true },
        { id: "i2", name: "Honey", quantity: "1 jar", ticked: false },
      ],
    },
  ],
  refreshing: false,
  onRefresh: noop,
  onToggle: noop,
  onBack: noop,
  onAdd: noop,
  onRetry: noop,
  onClear: noop,
};

const newPlan: ComponentProps<typeof NewPlanPresenter> = {
  onBack: noop,
  name: "",
  onName: noop,
  targetValue: "2,371 kcal",
  onTarget: noop,
  mealsText: "Breakfast, Lunch",
  onEditMeals: noop,
  options: [
    {
      key: "empty",
      label: "Empty meals",
      sub: "Fill each meal yourself",
      selected: true,
      gold: false,
    },
    {
      key: "mealprint",
      label: "Let Mealprint fill it",
      sub: "Every meal, then swap what you don't like",
      selected: false,
      gold: true,
    },
  ],
  onOption: noop,
  ctaLabel: "Start building",
  canContinue: true,
  onContinue: noop,
  calendarVisible: false,
  calendarDay: "2026-11-22",
  maxDay: "2026-11-23",
  onPickDay: noop,
  onCloseCalendar: noop,
  planPickerVisible: false,
  plans: [{ id: "p1", name: "Training day", sub: "4 meals · 2,400 kcal" }],
  onPickPlan: noop,
  onClosePlanPicker: noop,
};

const builder: ComponentProps<typeof PlanBuilderPresenter> = {
  mode: "new",
  onBack: noop,
  onOptions: noop,
  name: "Rest day",
  subtitle: "Mine · target 2,371 kcal",
  summary: {
    comparison: {
      state: "to_plan",
      plannedKcal: 520,
      targetKcal: 2371,
      toPlanKcal: 1851,
    },
    planned: { proteinG: 36, carbsG: 48, fatG: 20 },
    macros: [
      {
        key: "protein",
        label: "Protein",
        letter: "P",
        plannedG: 36,
        targetG: 178,
      },
      { key: "carbs", label: "Carbs", letter: "C", plannedG: 48, targetG: 240 },
      { key: "fat", label: "Fat", letter: "F", plannedG: 20, targetG: 77 },
    ],
  },
  meals: [
    {
      id: "m1",
      name: "Breakfast",
      kcalText: "520 kcal",
      items: [
        {
          id: "i1",
          name: "Scrambled eggs on sourdough",
          sub: "My meal · 1 serving",
          kcal: "520",
        },
      ],
    },
    { id: "m2", name: "Lunch", kcalText: "", items: [] },
  ],
  onAddToMeal: noop,
  onFromPastDay: noop,
  onItem: noop,
  onAddMeal: noop,
  notice: "Changed on another phone",
  ctaLabel: "Save plan",
  canSave: true,
  saving: false,
  onSave: noop,
};

const addFood: ComponentProps<typeof PlanAddFoodPresenter> = {
  onBack: noop,
  mealName: "Breakfast",
  planName: "Rest day",
  onOpenMealPicker: noop,
  mealPickerVisible: false,
  meals: [
    { id: "m1", name: "Breakfast" },
    { id: "m2", name: "Lunch" },
  ],
  onSelectMeal: noop,
  onCloseMealPicker: noop,
  query: "",
  onQuery: noop,
  tab: "all",
  onTab: noop,
  onQuickLog: noop,
  sectionTitle: "History",
  rows: [
    { key: "e:1", name: "Bagel", sub: "1 bagel · 230 kcal", picked: false },
    { key: "e:2", name: "Large egg", sub: "1 egg · 72 kcal", picked: true },
  ],
  emptyText: "Nothing yet",
  onToggle: noop,
  onRow: noop,
  ctaLabel: "Add 1 item to Breakfast",
  canAdd: true,
  onAdd: noop,
};

const LEFT = { kcal: 1893, proteinG: 146, carbsG: 255, fatG: 32 };

const home: ComponentProps<typeof MealprintHomePresenter> = {
  tab: "meal",
  onTab: noop,
  onBack: noop,
  onPreferences: noop,
  meal: {
    leftLabel: "Left today",
    left: LEFT,
    occasion: "on_plan",
    onOccasion: noop,
    shape: "either",
    onShape: noop,
  },
  steer: "",
  onSteer: noop,
  steerError: "Keep it short.",
  notice: "You've changed your targets.",
  onSubmit: noop,
  submitDisabled: false,
};
const homeDay: NonNullable<typeof home.day> = {
  target: LEFT,
  onSetTarget: noop,
  mealsText: "Breakfast, Pre-workout, Snacks",
  onEditMeals: noop,
  effortLevel: "balanced",
  effortSheetOpen: false,
  onOpenEffort: noop,
  onPickEffort: noop,
  onCloseEffort: noop,
  preferencesText: "Vegetarian · 2 allergens avoided",
};

const TOTALS = { kcal: 612, proteinG: 54, carbsG: 74, fatG: 11 };

const day: ComponentProps<typeof MealprintDayPresenter> = {
  totals: { kcal: 2476, proteinG: 180, carbsG: 304, fatG: 58 },
  target: { kcal: 2501, proteinG: 181, carbsG: 317, fatG: 56 },
  meals: [
    {
      localId: "m1",
      slot: "Breakfast",
      name: "Protein oats with berries",
      ingredients: [
        { name: "Oats", amount: "80 g" },
        { name: "Blueberries", amount: null },
      ],
      kcal: 548,
      macros: { proteinG: 32, carbsG: 45, fatG: 12 },
      flagged: false,
      swapped: true,
      portionLabel: "×1",
      canLess: true,
      canMore: false,
    },
    {
      localId: "m4",
      slot: "Meal 4",
      name: "Salmon, potatoes and green beans",
      ingredients: [{ name: "Salmon", amount: "140 g" }],
      kcal: 640,
      macros: null,
      flagged: true,
      swapped: false,
      portionLabel: "×1",
      canLess: true,
      canMore: true,
    },
  ],
  openId: null,
  swap: null,
  onTapMeal: noop,
  onSwap: noop,
  onLess: noop,
  onMore: noop,
  onUndo: noop,
  onRemove: noop,
  dietaryPatterns: ["halal"],
  blockedLabel: null,
  busy: false,
  errorMessage: null,
  errorAction: null,
  macroNote: "Protein 22 g under",
  onLogAll: noop,
  onSave: noop,
  onShoppingList: noop,
  onOpenShoppingList: noop,
  onBack: noop,
};
const swap: NonNullable<typeof day.swap> = {
  localId: "m4",
  feedback: "",
  onFeedback: noop,
  feedbackError: "Keep it short.",
  sentFor: null,
  options: [
    {
      name: "Turkey chilli with rice",
      items: "Turkey · rice",
      kcal: 652,
      macros: { proteinG: 48, carbsG: 70, fatG: 14 },
      delta: "+12 kcal",
      deltaQuiet: true,
    },
    {
      name: "Cod, sweet potato and peas",
      items: "Cod · sweet potato",
      kcal: 590,
      macros: null,
      delta: "−50 kcal",
      deltaQuiet: false,
    },
  ],
  loading: false,
  error: null,
  onSend: noop,
  onPick: noop,
  onMore: noop,
  moreDisabled: false,
  onClose: noop,
  closeLabel: "Keep this meal",
};

const preferences: ComponentProps<typeof MealprintPreferencesPresenter> = {
  mode: "editor",
  isLoadingInitial: false,
  isSaving: false,
  errorMessage: "Couldn't save. Try again.",
  loadFailed: false,
  onRetryLoad: noop,
  dietaryPatterns: ["halal"],
  onTogglePattern: noop,
  avoidAllergens: ["peanuts"],
  onToggleAllergen: noop,
  avoidFoods: ["Mushrooms"],
  avoidFoodDraft: "",
  onAvoidFoodDraftChange: noop,
  onAddAvoidFood: noop,
  onRemoveAvoidFood: noop,
  likedFoods: [],
  likedFoodDraft: "Salmon",
  onLikedFoodDraftChange: noop,
  onAddLikedFood: noop,
  onRemoveLikedFood: noop,
  mealsPerDay: 4,
  onMealsPerDayChange: noop,
  mealsText: "Breakfast, Lunch, Dinner, Snacks",
  mealCount: 4,
  onEditMeals: noop,
  effortLevel: "balanced",
  onEffortLevelChange: noop,
  onSave: noop,
  onCancel: noop,
  onDismiss: noop,
  dismissLabel: "Cancel",
};

export const fuelPlansScenes: Record<string, Scene> = {
  "plan-mine": planScene({}),
  "plan-coach": planScene({
    plan: {
      ...plan,
      kind: "coach",
      updated: true,
      ownerInitial: "E",
      ownerText: "From Ellie, your coach.",
      inShoppingList: true,
    },
  }),
  "plan-empty": planScene({ state: "empty", plan: null }),
  "plan-loading": planScene({ state: "loading", plan: null }),
  "plan-switch": {
    render: () => (
      <PlanSwitchSheetPresenter
        visible
        groups={[
          {
            key: "coach-1",
            title: "From Ellie · your coach",
            coach: true,
            rows: [
              {
                id: "c1",
                name: "Training day",
                sub: "2,501 kcal",
                initial: "E",
                selected: true,
              },
            ],
          },
          {
            key: "mine",
            title: "Mine",
            coach: false,
            rows: [
              {
                id: "p1",
                name: "Cut week",
                sub: "2,050 kcal",
                initial: "C",
                selected: false,
              },
            ],
          },
        ]}
        onClose={noop}
        onPick={noop}
        onNewPlan={noop}
        onMealprint={noop}
      />
    ),
  },
  "plan-from-coach": {
    render: () => <CoachPlanSheetPresenter {...coachPlan} />,
  },
  "plan-meal": {
    render: () => (
      <PlanMealDetailSheetPresenter
        visible
        onClose={noop}
        eyebrow="Breakfast · Training day"
        title="Pre-lift fuel"
        kcal={535}
        carbsG={60}
        fatG={15}
        proteinG={32}
        items={[
          {
            id: "i1",
            name: "Overnight oats",
            kcal: 135,
            macros: "10g C · 5g F · 12g P",
            amount: "2 portions",
            ingredients: "Oats 80 g, Milk 200 ml",
          },
        ]}
        onAddToToday={noop}
      />
    ),
  },
  "plan-meal-log": {
    render: () => (
      <PlanMealLogSheetPresenter
        visible
        onClose={noop}
        mealName="Pre-lift fuel"
        meals={[
          { key: "b", label: "Breakfast" },
          { key: "l", label: "Lunch" },
        ]}
        value="b"
        onChange={noop}
        onConfirm={noop}
      />
    ),
  },
  "plan-shopping": {
    render: () => <PlansShoppingListPresenter {...shopping} />,
  },
  "plan-shopping-empty": {
    render: () => (
      <PlansShoppingListPresenter {...shopping} view="empty" aisles={[]} />
    ),
  },
  "plan-shopping-error": {
    render: () => <PlansShoppingListPresenter {...shopping} view="error" />,
  },
  "plan-shopping-add": {
    render: () => (
      <PlansShoppingAddSheetPresenter
        visible
        onClose={noop}
        plans={[
          {
            id: "p1",
            name: "Training day",
            sub: "Yours",
            fromCoach: false,
            included: true,
          },
          {
            id: "c1",
            name: "Cut phase",
            sub: "From Sam",
            fromCoach: true,
            included: false,
          },
        ]}
        onToggle={noop}
      />
    ),
  },
  "plan-new": { render: () => <NewPlanPresenter {...newPlan} /> },
  "plan-new-copy": {
    render: () => <NewPlanPresenter {...newPlan} planPickerVisible />,
  },
  "plan-builder": { render: () => <PlanBuilderPresenter {...builder} /> },
  "plan-add-food": { render: () => <PlanAddFoodPresenter {...addFood} /> },
  "plan-add-food-meals": {
    render: () => <PlanAddFoodPresenter {...addFood} mealPickerVisible />,
  },
  "plan-options": {
    render: () => (
      <PlanOptionsSheetPresenter
        view="menu"
        onClose={noop}
        planName="Rest day"
        targetValue="2,371"
        mealsText="Breakfast, Lunch, Dinner"
        onStartRename={noop}
        onRename={noop}
        onTarget={noop}
        onMeals={noop}
        onDuplicate={noop}
        onAskDelete={noop}
        onDelete={noop}
      />
    ),
  },
  "plan-meals": {
    render: () => (
      <PlanMealsSheetPresenter
        visible
        onClose={noop}
        meals={[
          { id: "a", name: "Breakfast", sub: "Default", ticked: true },
          { id: "b", name: "Snacks", sub: "Added by you", ticked: false },
        ]}
        editable
        full={false}
        onToggle={noop}
        onRename={noop}
        onReorder={noop}
        onAdd={noop}
      />
    ),
  },
  "plan-amount": {
    render: () => (
      <PlanItemAmountSheetPresenter
        visible
        onClose={noop}
        mode="edit"
        name="Protein bar"
        sub="1 bar"
        servingSize="1 bar"
        amount="1"
        onAmount={noop}
        chips={[
          { value: 0.5, label: "½", selected: false },
          { value: 1, label: "1", selected: true },
        ]}
        onChip={noop}
        mealName="Snacks"
        meals={[{ id: "m4", name: "Snacks" }]}
        onMeal={noop}
        kcal={198}
        macros={[
          { label: "Protein", grams: 20, pct: 40 },
          { label: "Carbs", grams: 20, pct: 40 },
          { label: "Fat", grams: 7, pct: 20 },
        ]}
        canSave
        onSave={noop}
        onRemove={noop}
      />
    ),
  },
  "plan-quick": {
    render: () => (
      <PlanQuickItemSheetPresenter
        visible
        onClose={noop}
        values={{ name: "", kcal: "450", protein: "", carbs: "", fat: "" }}
        onChange={noop}
        mealName="Breakfast"
        kcalLabel="450"
        warning="Your macros add up to 640 kcal."
        canAdd
        onAdd={noop}
      />
    ),
  },
  "plan-saved": {
    render: () => (
      <PlanSavedPresenter
        name="Rest day"
        mealCount={4}
        kcal={2237}
        proteinG={165}
        onClose={noop}
        onViewInPlan={noop}
        onShoppingList={noop}
        addingToList={false}
      />
    ),
  },
  "mealprint-meal": { render: () => <MealprintHomePresenter {...home} /> },
  "mealprint-whole-day": {
    render: () => (
      <MealprintHomePresenter
        {...home}
        tab="day"
        meal={undefined}
        day={homeDay}
      />
    ),
  },
  "mealprint-effort": {
    render: () => (
      <MealprintHomePresenter
        {...home}
        tab="day"
        meal={undefined}
        day={{ ...homeDay, effortSheetOpen: true }}
      />
    ),
  },
  "mealprint-working": {
    render: () => (
      <MealprintWorkingPresenter
        body="Fitting your day…"
        onBack={noop}
        onCancel={noop}
      />
    ),
  },
  "mealprint-locked": {
    render: () => <MealprintLockedPresenter onBack={noop} onUpgrade={noop} />,
  },
  "mealprint-cap": {
    render: () => (
      <MealprintStatePresenter
        state="cap"
        onBack={noop}
        onPrimary={noop}
        onSecondary={noop}
      />
    ),
  },
  "mealprint-offline": {
    render: () => (
      <MealprintStatePresenter
        state="offline"
        onBack={noop}
        onPrimary={noop}
        onSecondary={noop}
      />
    ),
  },
  "mealprint-ideas": {
    render: () => (
      <MealprintIdeasPresenter
        ideas={[
          {
            name: "Chicken, rice and greens bowl",
            reason: "High protein for the 146g you still need.",
            ...TOTALS,
          },
        ]}
        left={LEFT}
        leftLabel="kcal left today"
        dietaryPatterns={["halal"]}
        serverPartialEnforcementOnly={false}
        onBack={noop}
        onPreferences={noop}
        onSelect={noop}
        onMore={noop}
        moreDisabled={false}
        notice={null}
      />
    ),
  },
  "mealprint-review": {
    render: () => (
      <MealprintReviewPresenter
        name="Chicken, rice and greens bowl"
        totals={TOTALS}
        items={[
          { name: "Chicken", serving: "1.5 × 100 g", kcal: 248, on: true },
          { name: "Rice", serving: "1 × 180 g", kcal: 234, on: false },
        ]}
        onToggleItem={noop}
        logToName="Meal 4"
        logToMeals={[{ id: "um-4", name: "Meal 4" }]}
        logToSelectedId="um-4"
        logToOpen={false}
        onOpenLogTo={noop}
        onPickLogTo={noop}
        onCloseLogTo={noop}
        dietaryPatterns={[]}
        serverPartialEnforcementOnly={false}
        confirming={false}
        added={false}
        errorMessage="Couldn't log that. Try again."
        onLog={noop}
        onBackToIdeas={noop}
      />
    ),
  },
  "mealprint-day": { render: () => <MealprintDayPresenter {...day} /> },
  "mealprint-day-open": {
    render: () => <MealprintDayPresenter {...day} openId="m1" />,
  },
  "mealprint-day-swap": {
    render: () => <MealprintDayPresenter {...day} openId="m4" swap={swap} />,
  },
  "mealprint-saved": {
    render: () => (
      <MealprintSavedPresenter
        name="Mealprint"
        onName={noop}
        onNameDone={noop}
        nameError="Name the plan."
        mealCount={5}
        kcal={2488}
        proteinG={179}
        onClose={noop}
        onViewInPlan={noop}
        onShoppingList={noop}
        inShoppingList={false}
        shoppingBusy={false}
      />
    ),
  },
  "mealprint-logged": {
    render: () => (
      <MealprintLoggedPresenter
        loggedCount={1}
        skippedNames="Breakfast"
        rows={[
          {
            key: "a",
            mealName: "Breakfast",
            detail: "Skipped · already has food",
            kcal: null,
            skipped: true,
          },
          {
            key: "b",
            mealName: "Meal 4",
            detail: "Turkey chilli with rice",
            kcal: 652,
            skipped: false,
          },
        ]}
        eatenKcal={2334}
        targetKcal={2501}
        onClose={noop}
        onViewInLog={noop}
        onUndo={noop}
        undoing={false}
        undone={false}
      />
    ),
  },
  "mealprint-preferences": {
    render: () => <MealprintPreferencesPresenter {...preferences} />,
  },
  "mealprint-preferences-failed": {
    render: () => <MealprintPreferencesPresenter {...preferences} loadFailed />,
  },
};

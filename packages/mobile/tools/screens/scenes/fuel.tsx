import type { ComponentProps, ReactElement } from "react";
import { View } from "react-native";

import { AddRecipeMenuPresenter } from "@/ui/presenters/AddRecipeMenuPresenter";
import { AiAmountEditorPresenter } from "@/ui/presenters/AiAmountEditorPresenter";
import { FuelPresenter } from "@/ui/presenters/FuelPresenter";
import { FuelProfileEditor } from "@/ui/presenters/FuelProfileEditor";
import { FuelTargetsPresenter } from "@/ui/presenters/FuelTargetsPresenter";
import { MealDetailPresenter } from "@/ui/presenters/MealDetailPresenter";
import { QuickAddSheetPresenter } from "@/ui/presenters/QuickAddSheetPresenter";
import { RecipeCreatePresenter } from "@/ui/presenters/RecipeCreatePresenter";
import { RecipeDetailPresenter } from "@/ui/presenters/RecipeDetailPresenter";
import { RecipeImportPresenter } from "@/ui/presenters/RecipeImportPresenter";
import { SaveMealPresenter } from "@/ui/presenters/SaveMealPresenter";
import { SnapAISheetPresenter } from "@/ui/presenters/SnapAISheetPresenter";
import { WaterTrackerPresenter } from "@/ui/presenters/WaterTrackerPresenter";
import { WeighInSheetPresenter } from "@/ui/presenters/WeighInSheetPresenter";
import { AddToMealPresenter } from "@/ui/presenters/fuel/AddToMealPresenter";
import { AddToPlanSheetPresenter } from "@/ui/presenters/fuel/AddToPlanSheetPresenter";
import {
  FoodViewPresenter,
  FoodViewSheetPresenter,
} from "@/ui/presenters/fuel/FoodViewPresenter";
import { LibraryEditGatePresenter } from "@/ui/presenters/fuel/LibraryEditGatePresenter";
import { LogMealSheetPresenter } from "@/ui/presenters/fuel/LogMealSheetPresenter";
import { MealEditPresenter } from "@/ui/presenters/fuel/MealEditPresenter";
import { MealOptionsSheetPresenter } from "@/ui/presenters/fuel/MealOptionsSheetPresenter";
import { MealsTabPresenter } from "@/ui/presenters/fuel/MealsTabPresenter";
import { QuickLogSheetPresenter } from "@/ui/presenters/fuel/QuickLogSheetPresenter";
import { YourMealsSheetPresenter } from "@/ui/presenters/fuel/YourMealsSheetPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const page = (child: ReactElement) => (
  <View style={{ flex: 1, padding: 16 }}>{child}</View>
);
/** A tiny brown gradient: a photo that needs no network. */
const PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAaUlEQVR42g3JoRUEMQhAwSvnVxKJRCIjI/NQqyiAAiiAAijwMnZ+vnDBFTd84we/+McvFiGEEkZs4hCXeJGLFFJJIzd5yEu+qEUJpZRRmzrUpV70ooVW2uhNH/rSL2YxwihjzGYOc5mPPyxnNgHWFZKIAAAAAElFTkSuQmCC";

const MEALS = [
  { key: "m1", label: "Breakfast" },
  { key: "m4", label: "Meal 4" },
];
const MACROS = { kcal: 612, proteinG: 54, carbsG: 74, fatG: 11 };

const fuel: ComponentProps<typeof FuelPresenter> = {
  dateLabel: "Fri 23 Oct",
  selectedDate: "2026-10-23",
  hasData: true,
  isLoading: false,
  isRefreshing: false,
  error: null,
  onRefresh: noop,
  section: "log",
  onSection: noop,
  week: (
    [
      ["Mon", "logged"],
      ["Tue", "logged"],
      ["Wed", "empty"],
      ["Thu", "over"],
      ["Fri", "today"],
      ["Sat", "future"],
      ["Sun", "future"],
    ] as const
  ).map(([dayName, state], i) => ({
    iso: `2026-10-${19 + i}`,
    dayName,
    dayNum: String(19 + i),
    state,
    selected: i === 4,
  })),
  onSelectDay: noop,
  calendarOpen: false,
  onOpenCalendar: noop,
  onCloseCalendar: noop,
  onSelectDate: noop,
  consumedKcal: 1840,
  targetKcal: 2100,
  consumedProteinG: 142,
  consumedCarbsG: 210,
  consumedFatG: 58,
  macros: [
    { label: "Protein", eatenG: 142, targetG: 170 },
    { label: "Carbs", eatenG: 210, targetG: 240 },
    { label: "Fat", eatenG: 58, targetG: 70 },
  ],
  noTarget: false,
  quickActions: {
    aiLocked: false,
    snapOffline: false,
    suggestLocked: true,
    onScan: noop,
    onSnap: noop,
    onSearch: noop,
    onQuickLog: noop,
    onSuggest: noop,
  },
  slots: [
    {
      key: "m1",
      slot: "breakfast",
      label: "Breakfast",
      kcal: 526,
      macroLine: "48g C · 21g F · 34g P",
      rows: [
        { id: "e1", name: "Bagel", sub: "1 bagel", kcal: 230 },
        { id: "e2", name: "Large egg", sub: "2 eggs", kcal: 143 },
      ],
    },
    {
      key: "m2",
      slot: "lunch",
      label: "Lunch",
      kcal: 0,
      rows: [],
      copyLabel: "Copy yesterday's lunch",
      note: "Tap + to add your first food.",
    },
  ],
  onAddToMeal: noop,
  onMealOptions: noop,
  onEditMeals: noop,
  onOpenTargets: noop,
  onCopyYesterday: noop,
  onPressRow: noop,
  onDeleteEntry: noop,
  onNew: noop,
  shoppingList: { plans: 2, items: 14, done: 3 },
  onOpenShoppingList: noop,
};

const targets: ComponentProps<typeof FuelTargetsPresenter> = {
  isLoadingInitial: false,
  isSaving: false,
  hasChanges: true,
  errorMessage: null,
  onCancel: noop,
  onSave: noop,
  trainerName: null,
  age: 28,
  gender: "male",
  heightCm: 178,
  weightKg: 79.8,
  onOpenProfile: noop,
  calorieMode: "calculated",
  onCalorieModeChange: noop,
  manualKcalText: "",
  onManualKcalTextChange: noop,
  tdee: 2480,
  kcal: 2480,
  goalLabelInfo: { name: "Maintain", sub: "Hold weight", tone: "success" },
  macroSplit: { proteinPct: 30, carbsPct: 45, fatPct: 25 },
  macroGrams: { proteinG: 186, carbsG: 279, fatG: 69 },
  activityId: "moderate",
  onActivityChange: noop,
  goal: 0,
  onGoalChange: noop,
  macroMode: "recommended",
  onMacroModeChange: noop,
  onProteinPctChange: noop,
  onCarbsPctChange: noop,
  onFatPctChange: noop,
  waterCups: 8,
  onWaterCupsChange: noop,
  foodPreferencesSummary: "Vegetarian · 2 allergens avoided",
  onOpenFoodPreferences: noop,
};

const aiItem = {
  name: "Grilled chicken breast",
  quantity: 1,
  unit: "piece",
  estimatedGrams: 180,
  kcal: 300,
  proteinG: 56,
  carbsG: 0,
  fatG: 7,
  confidence: 0.94,
  on: true,
};
const aiItems = [
  { ...aiItem, box: { x: 0.1, y: 0.25, width: 0.4, height: 0.5 } },
  {
    ...aiItem,
    name: "White rice",
    confidence: 0.61,
    on: false,
    off: true,
    box: { x: 0.55, y: 0.3, width: 0.35, height: 0.4 },
  },
];

const snap: ComponentProps<typeof SnapAISheetPresenter> = {
  visible: true,
  onClose: noop,
  stage: "confirm",
  offline: false,
  onRequestPermission: noop,
  onPickFromLibrary: noop,
  items: aiItems,
  onEditGrams: noop,
  totalKcal: 300,
  meals: MEALS,
  mealKey: "m4",
  onMealChange: noop,
  photo: { uri: PHOTO, width: 400, height: 300 },
  onConfirm: noop,
  errorMessage: null,
  onRetry: noop,
  onChooseAnother: noop,
  onAddMissing: noop,
  query: "",
  onQueryChange: noop,
  results: [],
  isSearching: false,
  onPickFood: noop,
  onCloseSearch: noop,
  onToggle: noop,
  onOpenAmount: noop,
  onFixFood: noop,
  amountEditor: null,
  fixName: "",
  fixReplaced: false,
  onKeepAi: noop,
  onRename: noop,
  onDescribe: noop,
  describing: false,
  describeError: null,
};

const food = {
  id: "f1",
  name: "Oatmeal",
  brand: "Quaker",
  barcode: "123",
  kcal: 150,
  proteinG: 5,
  carbsG: 27,
  fatG: 3,
  servingSize: 40,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
} as const;

const quickAdd: ComponentProps<typeof QuickAddSheetPresenter> = {
  visible: true,
  onClose: noop,
  mealLabel: "Breakfast",
  meals: MEALS,
  mealKey: "m1",
  onMealChange: noop,
  stage: "menu",
  aiLocked: true,
  aiOffline: false,
  tab: "all",
  onTab: noop,
  rows: [
    {
      key: "e:1",
      name: "Porridge",
      sub: "1 pot · 344 kcal",
      selected: false,
    },
    { key: "e:2", name: "Bagel", sub: "1 bagel · 230 kcal", selected: true },
  ],
  onToggleRow: noop,
  addLabel: "Add 1 · 230 kcal",
  canAddPicked: true,
  onAddPicked: noop,
  onScan: noop,
  onSnap: noop,
  onSearch: noop,
  onQuickLog: noop,
  onDescribe: noop,
  query: "oat",
  onQueryChange: noop,
  results: [food],
  isSearching: false,
  selected: null,
  onSelect: noop,
  onClearSelection: noop,
  servings: 1,
  onServingsChange: noop,
  onAdd: noop,
  onBackToMenu: noop,
  describeText: "Two eggs on toast",
  onDescribeTextChange: noop,
  isEstimatingText: false,
  describeError: "We couldn't work that out. Try again.",
  onSubmitDescribe: noop,
  describeItems: aiItems,
  onEditDescribeGrams: noop,
  describeTotalKcal: 300,
  describeAdded: false,
  onConfirmDescribe: noop,
};

const detail = {
  found: true,
  isLoading: false,
  error: null,
  onRetry: noop,
  onBack: noop,
  name: "Chicken and rice bowl",
  photoUrl: null,
  kcal: 640,
  proteinG: 55,
  carbsG: 70,
  fatG: 14,
  ingredients: [
    {
      id: "i1",
      name: "Chicken breast",
      kcal: 495,
      macros: "0g C · 10.8g F · 93g P",
      amount: "300 g",
    },
    { id: "i2", name: "Rice", kcal: null, macros: null, amount: "200 g" },
  ],
  onLog: noop,
  onAddToPlan: noop,
  onEdit: noop,
};

const recipe: ComponentProps<typeof RecipeCreatePresenter> = {
  name: "Overnight oats",
  onNameChange: noop,
  servings: 2,
  onServingsChange: noop,
  instructions: "",
  onInstructionsChange: noop,
  rows: [
    {
      id: "r0",
      name: "Oats",
      quantity: 80,
      unit: "g",
      foodId: "f1",
      foodName: "Oatmeal",
    },
    {
      id: "r1",
      name: "Milk",
      quantity: null,
      unit: "",
      foodId: null,
      foodName: null,
    },
  ],
  onAddRow: noop,
  onRemoveRow: noop,
  onChangeRowName: noop,
  onChangeRowQuantity: noop,
  onChangeRowUnit: noop,
  activeSearchRowId: "r1",
  searchQuery: "milk",
  searchResults: [food],
  isSearching: false,
  onOpenRowSearch: noop,
  onCloseRowSearch: noop,
  onSearchQueryChange: noop,
  onLinkFood: noop,
  onCreateWithAi: noop,
  resolvingRowId: null,
  rowMessages: { r1: "We couldn't find that one." },
  macroTotal: MACROS,
  macrosProvided: false,
  onEstimateWholeRecipe: noop,
  isEstimatingRecipe: false,
  estimateRecipeMessage: "Estimated by AI",
  canSave: true,
  isSaving: false,
  onSave: noop,
  onBack: noop,
};

const recipeImport: ComponentProps<typeof RecipeImportPresenter> = {
  stage: "input",
  url: "",
  onUrlChange: noop,
  onPasteUrl: noop,
  pasteError: "Nothing to paste",
  isPasting: false,
  onImport: noop,
  onCreateManually: noop,
  onRetry: noop,
  onBack: noop,
  onPasteRecipe: noop,
  pastedTitle: "",
  pastedIngredients: "",
  pastedInstructions: "",
  onPastedTitleChange: noop,
  onPastedIngredientsChange: noop,
  onPastedInstructionsChange: noop,
  onReviewPasted: noop,
};

const foodView: ComponentProps<typeof FoodViewPresenter> = {
  title: "Bagel",
  source: { kind: "database", text: "From Open Food Facts" },
  servings: [
    { key: "own", label: "1 bagel (85 g)" },
    { key: "100", label: "100 g" },
  ],
  servingKey: "own",
  onSelectServing: noop,
  amountText: "1.25",
  onChangeAmount: noop,
  weightLabel: "106 g",
  meals: MEALS,
  mealKey: "m1",
  mealLabel: "Breakfast",
  onSelectMeal: noop,
  chips: [
    { label: "½", value: 0.5, on: false },
    { label: "1 bagel", value: 1, on: true },
  ],
  onPickChip: noop,
  macros: MACROS,
  factsFor: "106 g",
  per100: { kcal: 216, proteinG: 8.4, carbsG: 43.3, fatG: 1.1 },
  confirmLabel: "Save",
  onConfirm: noop,
  canConfirm: true,
};

const quickLog: ComponentProps<typeof QuickLogSheetPresenter> = {
  visible: true,
  onClose: noop,
  values: { name: "", kcal: "450", protein: "35", carbs: "", fat: "" },
  onChange: noop,
  meals: MEALS,
  selectedMealKey: "m1",
  onSelectMeal: noop,
  warning: "Your macros add up to 640 kcal.",
  kcalLabel: "450",
  mealLabel: "Breakfast",
  ring: MACROS,
  canLog: true,
  onLog: noop,
  labelLine: { text: "Or tap the camera to read a label", tone: "muted" },
  amountLabel: "40 g",
  onCamera: noop,
  cameraDisabled: false,
};

const addToMeal: ComponentProps<typeof AddToMealPresenter> = {
  mealName: "Pre-workout",
  onBack: noop,
  quickActions: { ...fuel.quickActions, aiLocked: true, snapOffline: true },
  tab: "recent",
  onTab: noop,
  recentGroups: [
    {
      key: "g1",
      heading: "Yesterday · Pre-workout",
      rows: [
        {
          key: "e:1",
          name: "Oats",
          sub: "1 serving",
          kcal: 599,
          selected: true,
        },
        { key: "e:2", name: "Yoghurt", sub: "", kcal: 86, selected: false },
      ],
    },
  ],
  savedRows: [],
  recipeRows: [],
  onToggle: noop,
  onAddAll: noop,
  addLabel: "Add 1 item · 599 kcal",
  canAdd: true,
  adding: false,
  onAdd: noop,
};

const mealsTab: ComponentProps<typeof MealsTabPresenter> = {
  query: "",
  onQuery: noop,
  library: "saved",
  onLibrary: noop,
  rows: [null, PHOTO].map((photoUrl, i) => ({
    key: `m:${i}`,
    name: "Bagel breakfast",
    sub: "4 foods",
    photoUrl,
    kcal: 526,
    carbsG: 48,
    fatG: 21,
    proteinG: 34,
    canOpen: true,
  })),
  onOpen: noop,
  onLog: noop,
  loggingKey: null,
};

const profile = (
  state: ComponentProps<typeof FuelProfileEditor>["state"],
): Scene => ({
  render: () => (
    <FuelProfileEditor
      state={state}
      heightUnit="cm"
      weightUnit="kg"
      onChange={noop}
      onSave={noop}
      onCancel={noop}
    />
  ),
});

export const fuelScenes: Record<string, Scene> = {
  "fuel-day": { render: () => <FuelPresenter {...fuel} /> },
  "fuel-day-over": {
    render: () => (
      <FuelPresenter
        {...fuel}
        consumedKcal={2500}
        shoppingList={{ plans: 0, items: 0, done: 0 }}
      />
    ),
  },
  "fuel-day-empty": {
    render: () => (
      <FuelPresenter
        {...fuel}
        noTarget
        consumedKcal={0}
        slots={[{ ...fuel.slots[1]! }]}
      />
    ),
  },
  "fuel-day-loading": {
    render: () => <FuelPresenter {...fuel} hasData={false} isLoading />,
  },
  "fuel-meals": {
    render: () => (
      <FuelPresenter
        {...fuel}
        section="meals"
        sectionContent={<MealsTabPresenter {...mealsTab} />}
      />
    ),
  },
  "fuel-meals-empty": {
    render: () =>
      page(<MealsTabPresenter {...mealsTab} library="recipes" rows={[]} />),
  },
  "fuel-targets": { render: () => <FuelTargetsPresenter {...targets} /> },
  "fuel-targets-manual": {
    render: () => (
      <FuelTargetsPresenter
        {...targets}
        calorieMode="manual"
        manualKcalText="2300"
        macroMode="custom"
        errorMessage="Couldn't save. Try again."
        trainerName="Ellie"
      />
    ),
  },
  "fuel-profile-age": profile({
    field: "age",
    value: "12",
    inches: "",
    error: "Enter an age from 13 to 120.",
  }),
  "fuel-water": {
    render: () =>
      page(<WaterTrackerPresenter cups={5} goal={8} onSetCups={noop} />),
  },
  "fuel-weigh-in": {
    render: () => (
      <WeighInSheetPresenter
        visible
        onClose={noop}
        onSave={noop}
        history={[80.5, 80.2, 79.9, 79.8]}
        today={new Date(2026, 5, 10, 12)}
      />
    ),
  },
  "fuel-food": { render: () => <FoodViewPresenter {...foodView} /> },
  "fuel-food-logged": {
    render: () => (
      <FoodViewSheetPresenter
        {...foodView}
        source={{ kind: "estimate", text: "Estimated by AI" }}
        canConfirm={false}
        visible
        onClose={noop}
        onRemove={noop}
      />
    ),
  },
  "fuel-snap": { render: () => <SnapAISheetPresenter {...snap} /> },
  "fuel-snap-reading": {
    render: () => (
      <SnapAISheetPresenter {...snap} stage="recognizing" items={[]} />
    ),
  },
  "fuel-snap-permission": {
    render: () => (
      <SnapAISheetPresenter {...snap} stage="permission" photo={null} />
    ),
  },
  "fuel-snap-error": {
    render: () => (
      <SnapAISheetPresenter
        {...snap}
        stage="error"
        photo={null}
        errorMessage="We couldn't read that photo."
      />
    ),
  },
  "fuel-snap-fix": {
    render: () => (
      <SnapAISheetPresenter
        {...snap}
        stage="fix"
        query="Oatmeal"
        results={[food, { ...food, id: "f2", name: "Oatmeal, cooked" }]}
        fixName="Seared scallop or halloumi"
      />
    ),
  },
  "fuel-snap-fix-failed": {
    render: () => (
      <SnapAISheetPresenter
        {...snap}
        stage="fix"
        query="xyzzy"
        fixName="Seared scallop or halloumi"
        describeError="Couldn't estimate that. Try different words, or pick an exact food."
      />
    ),
  },
  "fuel-snap-amount": {
    render: () =>
      page(
        <AiAmountEditorPresenter
          name="Grilled steak"
          text="120"
          onChangeText={noop}
          units={[
            { key: "base", label: "g" },
            { key: "serving", label: "slice" },
          ]}
          unitKey="base"
          onSelectUnit={noop}
          choices={[
            { label: "½×", value: 0.5, on: false },
            { label: "1×", value: 1, on: true },
          ]}
          onPickChoice={noop}
          macros={MACROS}
          canDone
          onDone={noop}
          onCancel={noop}
        />,
      ),
  },
  ...Object.fromEntries(
    (["menu", "search", "describe", "describeConfirm"] as const).map(
      (stage) => [
        `fuel-add-${stage}`,
        {
          render: () => <QuickAddSheetPresenter {...quickAdd} stage={stage} />,
        },
      ],
    ),
  ),
  "fuel-add-food": {
    render: () => (
      <QuickAddSheetPresenter {...quickAdd} stage="search" selected={food} />
    ),
  },
  "fuel-add-to-meal": { render: () => <AddToMealPresenter {...addToMeal} /> },
  "fuel-quick-log": { render: () => <QuickLogSheetPresenter {...quickLog} /> },
  "fuel-quick-log-reading": {
    render: () => (
      <QuickLogSheetPresenter
        {...quickLog}
        reading
        labelLine={{ text: "Reading the label…", tone: "accent" }}
      />
    ),
  },
  "fuel-quick-log-unread": {
    render: () => (
      <QuickLogSheetPresenter
        {...quickLog}
        cameraDisabled
        labelLine={{ text: "We couldn't read that label.", tone: "warning" }}
      />
    ),
  },
  "fuel-your-meals": {
    render: () => (
      <YourMealsSheetPresenter
        visible
        onClose={noop}
        meals={[
          { id: "a", name: "Breakfast", sub: "Default", removable: true },
          { id: "b", name: "Lunch", sub: "Default", removable: false },
        ]}
        editable
        full={false}
        onRename={noop}
        onReorder={noop}
        onAdd={noop}
        onRemove={noop}
      />
    ),
  },
  "fuel-meal-options": {
    render: () => (
      <MealOptionsSheetPresenter
        visible
        onClose={noop}
        mealName="Lunch"
        hasEntries
        canSaveAsMeal
        onCopy={noop}
        onSaveAsMeal={noop}
        onEditMeals={noop}
        onClear={noop}
      />
    ),
  },
  "fuel-meal": {
    render: () => <MealDetailPresenter {...detail} foodCount={4} />,
  },
  "fuel-meal-photo": {
    render: () => (
      <MealDetailPresenter {...detail} foodCount={4} photoUrl={PHOTO} />
    ),
  },
  "fuel-meal-photo-long": {
    render: () => (
      <MealDetailPresenter
        {...detail}
        name="Chicken tikka masala with basmati rice, naan and mango chutney"
        foodCount={4}
        photoUrl={PHOTO}
      />
    ),
  },
  "fuel-meal-missing": {
    render: () => (
      <MealDetailPresenter {...detail} foodCount={0} found={false} />
    ),
  },
  "fuel-recipe": {
    render: () => (
      <RecipeDetailPresenter
        {...detail}
        secondaryLine="2 servings · My recipe"
        instructions="1. Marinate. 2. Cook the rice."
      />
    ),
  },
  "fuel-meal-edit": {
    render: () => (
      <MealEditPresenter
        name="Breakfast"
        onNameChange={noop}
        rows={[
          {
            key: "row-1",
            name: "Oats",
            kind: "Food",
            kcal: "380 kcal",
            servingsText: "1",
          },
        ]}
        onServingsChange={noop}
        onRemove={noop}
        total="380 kcal · 13P 60C 7F"
        query="mil"
        onQueryChange={noop}
        results={[{ key: "food:f", name: "Milk", detail: "Per 100 ml" }]}
        isSearching
        onAdd={noop}
        canSave
        isSaving={false}
        onSave={noop}
        onBack={noop}
      />
    ),
  },
  "fuel-meal-edit-gone": {
    render: () => (
      <LibraryEditGatePresenter
        title="Edit meal"
        state="unavailable"
        onBack={noop}
      />
    ),
  },
  "fuel-save-meal": {
    render: () => (
      <SaveMealPresenter
        name=""
        onNameChange={noop}
        rows={[
          { entryId: "e1", label: "Breakfast: oatmeal", selected: false },
          { entryId: "e2", label: "Dinner: salmon", selected: true },
        ]}
        onToggleRow={noop}
        canSave
        isSaving={false}
        onSave={noop}
        onBack={noop}
      />
    ),
  },
  "fuel-log-meal": {
    render: () => (
      <LogMealSheetPresenter
        visible
        onClose={noop}
        name="Bagel breakfast"
        day={{
          options: [
            { key: "d0", label: "Today" },
            { key: "d1", label: "Yesterday" },
          ],
          selectedKey: "d0",
        }}
        meal={{ options: MEALS, selectedKey: "m1" }}
        portion={{
          options: [
            { key: "1", label: "1×" },
            { key: "2", label: "2×" },
          ],
          selectedKey: "1",
        }}
        openField="portion"
        onToggleField={noop}
        onPick={noop}
        note="526 kcal · leaves 1,975 today."
        kcalLabel="526"
        canLog
        logging={false}
        onLog={noop}
      />
    ),
  },
  "fuel-add-to-plan": {
    render: () => (
      <AddToPlanSheetPresenter
        visible
        onClose={noop}
        itemName="Bagel breakfast"
        plans={[
          { id: "p1", name: "Training day" },
          { id: "p2", name: "Rest day" },
        ]}
        selectedPlanId="p1"
        onSelectPlan={noop}
        meals={[
          { id: "pm1", name: "Breakfast" },
          { id: "pm2", name: "Lunch" },
        ]}
        selectedMealId="pm1"
        onSelectMeal={noop}
        note="Adding to your Training day plan, not today's log"
        addLabel="Add to Training day"
        canAdd
        adding={false}
        onAdd={noop}
      />
    ),
  },
  "fuel-new-meal-menu": {
    render: () => (
      <AddRecipeMenuPresenter
        visible
        onClose={noop}
        onSaveMeal={noop}
        onCreateRecipe={noop}
        onSnapRecipe={noop}
        snapDisabled
        onImportUrl={noop}
      />
    ),
  },
  "fuel-recipe-create": {
    render: () => <RecipeCreatePresenter {...recipe} />,
  },
  "fuel-recipe-import": {
    render: () => <RecipeImportPresenter {...recipeImport} />,
  },
  "fuel-recipe-paste": {
    render: () => <RecipeImportPresenter {...recipeImport} stage="paste" />,
  },
};

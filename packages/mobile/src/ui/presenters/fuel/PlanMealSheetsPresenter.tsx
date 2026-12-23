import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { IconPlus } from "@/ui/components/icons";
import { shownItemName } from "@/domain/services/nutritionPlans.service";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import { MealOptions, type MealChoice } from "../MealPickerPresenter";
import {
  IngredientRow,
  KcalTotal,
  MacroStrip,
  SectionEyebrow,
} from "./FoodDetailParts";
import { useT } from "@/ui/hooks/useT";

/**
 * Two sheets for a meal on the Plan tab (Brad, Dec 2026 staging audit):
 * - <PlanMealDetailSheetPresenter>: a coach plan's meal, read-only — what's
 *   in it, each item's portion and macros, the meal's total. Coach plans
 *   can't be changed, so their cards used to look tappable and do nothing.
 * - <PlanMealLogSheetPresenter>: "Add to today" asks which of Your meals the
 *   plan meal goes in, starting on the one it matches.
 * Pure: <PlanSheetsContainer> builds both.
 */

export type PlanMealItemVM = {
  id: string;
  name: string;
  /** Rounded kcal for the item's portion. */
  kcal: number;
  /** "46g C · 1.2g F · 8.9g P". */
  macros: string;
  /** "80 g × 1.5", "1 portion". */
  amount: string;
  /** A recipe's ingredients as one line, or null. */
  ingredients: string | null;
};

export type PlanMealDetailSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** "Breakfast · Training day plan". */
  eyebrow: string;
  title: string;
  kcal: number;
  carbsG: number;
  fatG: number;
  proteinG: number;
  items: readonly PlanMealItemVM[];
  onAddToToday: () => void;
  testID?: string;
};

export function PlanMealDetailSheetPresenter(p: PlanMealDetailSheetProps) {
  const t = useT();
  const testID = p.testID ?? "plan-meal-detail";
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      eyebrow={p.eyebrow}
      title={displayDefaultName(p.title)}
      accent="trainer"
      height="tall"
      testID={testID}
      footer={
        <Btn
          full
          size="lg"
          onPress={p.onAddToToday}
          icon={<IconPlus size={16} strokeWidth={2.5} />}
          testID={`${testID}-add`}
        >
          {t("fuel:planMealSheet.addToToday")}
        </Btn>
      }
    >
      <KcalTotal kcal={p.kcal} testID={testID} />
      <MacroStrip
        carbsG={p.carbsG}
        fatG={p.fatG}
        proteinG={p.proteinG}
        testID={testID}
      />
      <SectionEyebrow>
        {t("fuel:count.items", { count: p.items.length })}
      </SectionEyebrow>
      {p.items.map((item) => (
        <View key={item.id}>
          <IngredientRow
            name={shownItemName(item.name)}
            kcal={item.kcal}
            macros={item.macros}
            amount={item.amount}
            testID={`${testID}-item-${item.id}`}
          />
          {item.ingredients ? (
            <Text
              fontFamily="$body"
              fontSize={12.5}
              lineHeight={18}
              color="$text3"
              marginTop={-6}
              paddingBottom={10}
              testID={`${testID}-item-${item.id}-ingredients`}
            >
              {item.ingredients}
            </Text>
          ) : null}
        </View>
      ))}
    </BottomSheet>
  );
}

export type PlanMealLogSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** The plan meal being added, e.g. "Post-workout shake". */
  mealName: string;
  meals: readonly MealChoice[];
  /** The picked one of Your meals. */
  value: string;
  onChange: (key: string) => void;
  onConfirm: () => void;
  testID?: string;
};

export function PlanMealLogSheetPresenter(p: PlanMealLogSheetProps) {
  const t = useT();
  const testID = p.testID ?? "plan-meal-log";
  const label = p.meals.find((m) => m.key === p.value)?.label ?? "";
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      eyebrow={t("fuel:planMealSheet.addToToday")}
      title={displayDefaultName(p.mealName)}
      height="content"
      scrollable={false}
      testID={testID}
    >
      <View gap={14}>
        <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
          {t("fuel:planMealSheet.whichMeal")}
        </Text>
        <MealOptions
          meals={p.meals}
          value={p.value}
          onPick={p.onChange}
          testID={testID}
        />
        <Btn
          full
          size="lg"
          disabled={!label}
          onPress={p.onConfirm}
          icon={<IconPlus size={16} strokeWidth={2.5} />}
          testID={`${testID}-confirm`}
        >
          {label
            ? t("fuel:planMealSheet.addTo", { meal: displayDefaultName(label) })
            : t("fuel:planMealSheet.addToToday")}
        </Btn>
      </View>
    </BottomSheet>
  );
}

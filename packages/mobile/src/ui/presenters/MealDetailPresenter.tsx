import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorState, PLogoDrawLoader, EmptyState } from "@/ui/components";
import { IconClipboard, IconEdit } from "@/ui/components/icons";
import type { ApiError } from "@/shared/errors";
import {
  DetailHero,
  IngredientRow,
  KcalTotal,
  MacroStrip,
  PINNED_BAR_SPACE,
  PinnedActionBar,
  SectionEyebrow,
} from "./fuel/FoodDetailParts";
import { t as translate } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <MealDetailPresenter> — the saved-meal page, canvas N13 (PER-177): a 300px
 * hero (photo, or the knife-and-fork icon with a fade), the eyebrow
 * "Saved meal · 4 foods" and a 34px title, the 48px kcal total with the
 * Carbs / Fat / Protein strip, every ingredient with its kcal, macros and
 * amount, and "Add to plan" / "Log meal" pinned in a bottom bar.
 */

export type MealIngredientVM = {
  id: string;
  name: string;
  /** Rounded kcal for the amount in the meal; null when unknown. */
  kcal: number | null;
  /** "46g C · 1.2g F · 8.9g P"; null when unknown. */
  macros: string | null;
  /** "85 g", "2 eggs", "1 serving". */
  amount: string;
};

export type MealDetailPresenterProps = {
  found: boolean;
  isLoading: boolean;
  error?: ApiError | null;
  onRetry: () => void;
  onBack: () => void;
  name: string;
  photoUrl: string | null;
  /** Items in the meal; null when the cached copy has no item detail. */
  foodCount: number | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  ingredients: readonly MealIngredientVM[];
  /** Opens the N14 Log sheet (PER-133). */
  onLog: () => void;
  /**
   * Opens the edit form. Absent until the contents are loaded (an edit
   * replaces the whole list, so it must start from the real one).
   */
  onEdit?: () => void;
  /** Opens the Add to plan sheet (PER-133). */
  onAddToPlan: () => void;
  testID?: string;
};

export function mealEyebrow(foodCount: number | null): string {
  if (!foodCount) return translate("fuel:meals.detail.saved");
  return translate("fuel:meals.detail.eyebrow", { count: foodCount });
}

export function MealDetailPresenter({
  found,
  isLoading,
  error,
  onRetry,
  onBack,
  name,
  photoUrl,
  foodCount,
  kcal,
  proteinG,
  carbsG,
  fatG,
  ingredients,
  onLog,
  onEdit,
  onAddToPlan,
  testID = "meal-detail-screen",
}: MealDetailPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const state = (body: ReactNode) => (
    <ScreenShell
      template="pushed"
      title={t("fuel:meals.detail.title")}
      onBack={onBack}
      backTestID="meal-detail-back"
      testID={testID}
    >
      {body}
    </ScreenShell>
  );

  if (isLoading && !found) {
    return state(
      <View flex={1} alignItems="center" justifyContent="center">
        <PLogoDrawLoader />
      </View>,
    );
  }

  if (error && !found) {
    return state(
      <ErrorState
        message={t("fuel:meals.detail.loadFailed")}
        onRetry={onRetry}
        testID="meal-detail-error"
      />,
    );
  }

  if (!found) {
    return state(
      <EmptyState
        icon={<IconClipboard size={28} color={color.$text3} />}
        title={t("fuel:meals.detail.notFound")}
        description={t("fuel:meals.detail.removed")}
        testID="meal-detail-not-found"
      />,
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("fuel:meals.detail.title")}
      onBack={onBack}
      backTestID="meal-detail-back"
      action={
        onEdit ? (
          <HeaderIconButton
            icon={IconEdit}
            label={t("fuel:meals.detail.edit")}
            onPress={onEdit}
            testID="meal-detail-edit"
          />
        ) : undefined
      }
      testID={testID}
    >
      <ScrollView
        contentContainerStyle={{
          paddingBottom: PINNED_BAR_SPACE + insets.bottom,
        }}
      >
        <DetailHero
          photoUrl={photoUrl}
          eyebrow={mealEyebrow(foodCount)}
          title={displayDefaultName(name)}
          testID="meal-detail"
        />
        <View paddingHorizontal={20} paddingTop={6}>
          <KcalTotal kcal={kcal} testID="meal-detail" />
          <MacroStrip
            carbsG={carbsG}
            fatG={fatG}
            proteinG={proteinG}
            testID="meal-detail"
          />
          {ingredients.length > 0 ? (
            <View testID="meal-detail-ingredients">
              <SectionEyebrow>
                {t("fuel:meals.detail.ingredients")}
              </SectionEyebrow>
              {ingredients.map((ing) => (
                <IngredientRow
                  key={ing.id}
                  name={ing.name}
                  kcal={ing.kcal}
                  macros={ing.macros}
                  amount={ing.amount}
                  testID={`meal-detail-ingredient-${ing.id}`}
                />
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
      <PinnedActionBar
        onAddToPlan={onAddToPlan}
        onLog={onLog}
        bottomInset={insets.bottom}
        testID="meal-detail"
      />
    </ScreenShell>
  );
}

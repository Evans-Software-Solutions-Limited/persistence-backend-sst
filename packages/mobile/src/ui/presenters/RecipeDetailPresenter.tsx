import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorState, PLogoDrawLoader, EmptyState } from "@/ui/components";
import { IconBook, IconEdit } from "@/ui/components/icons";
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
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <RecipeDetailPresenter> — the recipe page, same pattern as the saved-meal
 * page (canvas N13, PER-177): the 300px hero (photo, or the knife-and-fork
 * icon with a fade), the eyebrow and 34px title, the 48px per-serving kcal
 * with the Carbs / Fat / Protein strip in the macro colours, the
 * ingredients, the method, and "Add to plan" / "Log meal" pinned in a
 * bottom bar.
 */

export type RecipeIngredientVM = {
  id: string;
  /** The linked food's name, the custom name, or "Ingredient". */
  name: string;
  /** kcal for the amount in the recipe; null when the food isn't cached. */
  kcal: number | null;
  /** "46g C · 1.2g F · 8.9g P"; null when the food isn't cached. */
  macros: string | null;
  /** "300 g", "2 eggs". */
  amount: string;
};

export type RecipeDetailPresenterProps = {
  found: boolean;
  isLoading: boolean;
  error?: ApiError | null;
  onRetry: () => void;
  onBack: () => void;
  name: string;
  photoUrl: string | null;
  /** "4 servings · bbcgoodfood.com". */
  secondaryLine: string;
  /** Per serving. */
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  ingredients: readonly RecipeIngredientVM[];
  instructions: string | null;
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

export function RecipeDetailPresenter({
  found,
  isLoading,
  error,
  onRetry,
  onBack,
  name,
  photoUrl,
  secondaryLine,
  kcal,
  proteinG,
  carbsG,
  fatG,
  ingredients,
  instructions,
  onLog,
  onEdit,
  onAddToPlan,
  testID = "recipe-detail-screen",
}: RecipeDetailPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const state = (body: ReactNode) => (
    <ScreenShell
      template="pushed"
      title={t("fuel:recipe.detail.title")}
      onBack={onBack}
      backTestID="recipe-detail-back"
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
        message={t("fuel:recipe.detail.loadFailed")}
        onRetry={onRetry}
        testID="recipe-detail-error"
      />,
    );
  }

  if (!found) {
    return state(
      <EmptyState
        icon={<IconBook size={28} color={color.$text3} />}
        title={t("fuel:recipe.detail.notFound")}
        description={t("fuel:recipe.detail.removed")}
        testID="recipe-detail-not-found"
      />,
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("fuel:recipe.detail.title")}
      onBack={onBack}
      backTestID="recipe-detail-back"
      action={
        onEdit ? (
          <HeaderIconButton
            icon={IconEdit}
            label={t("fuel:recipe.form.edit")}
            onPress={onEdit}
            testID="recipe-detail-edit"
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
          eyebrow={
            secondaryLine
              ? t("fuel:recipe.detail.eyebrow", { details: secondaryLine })
              : t("fuel:recipe.detail.title")
          }
          title={name}
          testID="recipe-detail"
        />
        <View paddingHorizontal={20} paddingTop={6}>
          <KcalTotal
            kcal={kcal}
            unitLabel={t("fuel:recipe.detail.kcalPerServing")}
            testID="recipe-detail"
          />
          <MacroStrip
            carbsG={carbsG}
            fatG={fatG}
            proteinG={proteinG}
            testID="recipe-detail"
          />

          <SectionEyebrow>{t("fuel:recipe.detail.ingredients")}</SectionEyebrow>
          {ingredients.length === 0 ? (
            <Text
              fontFamily="$body"
              fontSize={14}
              color="$text3"
              marginTop={12}
            >
              {t("fuel:recipe.detail.noIngredients")}
            </Text>
          ) : (
            ingredients.map((ing) => (
              <IngredientRow
                key={ing.id}
                name={ing.name}
                kcal={ing.kcal}
                macros={ing.macros}
                amount={ing.amount}
                testID={`recipe-detail-ingredient-${ing.id}`}
              />
            ))
          )}

          {instructions ? (
            <>
              <SectionEyebrow>
                {t("fuel:recipe.detail.instructions")}
              </SectionEyebrow>
              <Text
                fontFamily="$body"
                fontSize={15}
                lineHeight={22}
                color="$text2"
                marginTop={12}
                testID="recipe-detail-instructions"
              >
                {instructions}
              </Text>
            </>
          ) : null}
        </View>
      </ScrollView>
      <PinnedActionBar
        onAddToPlan={onAddToPlan}
        onLog={onLog}
        bottomInset={insets.bottom}
        testID="recipe-detail"
      />
    </ScreenShell>
  );
}

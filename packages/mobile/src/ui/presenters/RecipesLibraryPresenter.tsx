import { ScreenShell } from "@/ui/components/ScreenShell";
import { RefreshControl, Pressable, ScrollView } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Text, View } from "@tamagui/core";
import { HeaderIconButton, Pill, Segmented } from "@/ui/components/foundation";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { ErrorState, PLogoDrawLoader, EmptyState } from "@/ui/components";
import {
  IconBook,
  IconChevronR,
  IconClipboard,
  IconPlus,
} from "@/ui/components/icons";
import type { ApiError } from "@/shared/errors";
import { plainNumber } from "@/shared/utils/locale";
import { useT } from "@/ui/hooks/useT";

/**
 * <RecipesLibraryPresenter> — Fuel → Recipes library (recipes.jsx
 * `RecipesScreen`). Segmented Meals | Recipes, a client-side name filter, and
 * the two lists. Pure presentational; <RecipesLibraryContainer> wires the
 * cache-first recipe/meal reads + the tab/query state.
 *
 * No-AI slice (PR1): tapping "+" opens Save-a-meal directly — the 4-option
 * add menu (create-recipe / import-URL / snap-photo) is PR2/PR3.
 *
 * Implements: specs/milestones (Fuel → Recipes PR1 brief) § <RecipesLibraryPresenter>
 */

export type LibraryTab = "Meals" | "Recipes";

export type MealRowVM = {
  id: string;
  name: string;
  kcal: number;
  /** Best-effort item-name summary ("Oats + yogurt"); null when the cached
   * meal has no item detail (the list endpoint omits items — see the
   * container). */
  itemsSummary: string | null;
};

export type RecipeRowVM = {
  id: string;
  name: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  /** e.g. "2 servings · My recipe". */
  secondaryLine: string;
};

export type RecipesLibraryPresenterProps = {
  tab: LibraryTab;
  onTabChange: (tab: LibraryTab) => void;
  query: string;
  onQueryChange: (query: string) => void;
  meals: readonly MealRowVM[];
  recipes: readonly RecipeRowVM[];
  hasData: boolean;
  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;
  onRefresh: () => void;
  onSelectMeal: (id: string) => void;
  onSelectRecipe: (id: string) => void;
  onAdd: () => void;
  onBack: () => void;
  testID?: string;
};

function MealRow({
  meal,
  onPress,
}: {
  meal: MealRowVM;
  onPress: (id: string) => void;
}) {
  const t = useT();
  return (
    <Pressable
      onPress={() => onPress(meal.id)}
      testID={`recipes-library-meal-${meal.id}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface2"
        borderRadius={14}
        padding={14}
      >
        <View
          width={44}
          height={44}
          borderRadius={10}
          backgroundColor="$goldDim"
          alignItems="center"
          justifyContent="center"
        >
          <IconClipboard size={20} color="#F5C518" />
        </View>
        <View flex={1} gap={2}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            color="$text"
            numberOfLines={1}
          >
            {meal.name}
          </Text>
          {meal.itemsSummary ? (
            <Text
              fontFamily="$body"
              fontSize={11.5}
              color="$text3"
              numberOfLines={1}
            >
              {meal.itemsSummary}
            </Text>
          ) : null}
          <View flexDirection="row" gap={6} marginTop={4}>
            <Pill tone="gold" size="xs">
              {t("fuel:recipe.library.kcal", {
                number: plainNumber(meal.kcal),
              })}
            </Pill>
          </View>
        </View>
        <IconChevronR size={14} color="#8A8A98" />
      </View>
    </Pressable>
  );
}

function RecipeRow({
  recipe,
  onPress,
}: {
  recipe: RecipeRowVM;
  onPress: (id: string) => void;
}) {
  const t = useT();
  return (
    <Pressable
      onPress={() => onPress(recipe.id)}
      testID={`recipes-library-recipe-${recipe.id}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface2"
        borderRadius={14}
        padding={14}
      >
        <View
          width={50}
          height={50}
          borderRadius={12}
          backgroundColor="$surface3"
          alignItems="center"
          justifyContent="center"
        >
          <Text fontSize={26}>🥘</Text>
        </View>
        <View flex={1} gap={2}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            color="$text"
            numberOfLines={1}
          >
            {recipe.name}
          </Text>
          {recipe.proteinG !== null ||
          recipe.carbsG !== null ||
          recipe.fatG !== null ? (
            <View flexDirection="row" gap={5} marginTop={2}>
              {recipe.proteinG !== null ? (
                <Pill tone="primary" size="xs">
                  {t("fuel:recipe.library.protein", {
                    number: plainNumber(recipe.proteinG),
                  })}
                </Pill>
              ) : null}
              {recipe.carbsG !== null ? (
                <Pill tone="gold" size="xs">
                  {t("fuel:recipe.library.carbs", {
                    number: plainNumber(recipe.carbsG),
                  })}
                </Pill>
              ) : null}
              {recipe.fatG !== null ? (
                <Pill tone="ember" size="xs">
                  {t("fuel:recipe.library.fat", {
                    number: plainNumber(recipe.fatG),
                  })}
                </Pill>
              ) : null}
            </View>
          ) : null}
          <Text
            fontFamily="$body"
            fontSize={11}
            color="$text3"
            marginTop={4}
            numberOfLines={1}
          >
            {recipe.secondaryLine}
          </Text>
        </View>
        <View alignItems="flex-end" gap={2}>
          <Text fontFamily="$mono" fontWeight="600" fontSize={18} color="$gold">
            {recipe.kcal === null ? "—" : plainNumber(recipe.kcal)}
          </Text>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={8.5}
            letterSpacing={0.4}
            textTransform="uppercase"
            color="$text3"
            marginBottom={2}
          >
            {t("fuel:recipe.library.perServing")}
          </Text>
          <IconChevronR size={12} color="#8A8A98" />
        </View>
      </View>
    </Pressable>
  );
}

/** Stable 8px separator for the library FlashList (matches the old `gap={8}`). */
function ListGap() {
  return <View height={8} />;
}

export function RecipesLibraryPresenter({
  tab,
  onTabChange,
  query,
  onQueryChange,
  meals,
  recipes,
  hasData,
  isLoading,
  isRefreshing,
  error,
  onRefresh,
  onSelectMeal,
  onSelectRecipe,
  onAdd,
  onBack,
  testID = "recipes-library-screen",
}: RecipesLibraryPresenterProps) {
  const t = useT();
  const shell = {
    template: "pushed",
    title: t("fuel:recipe.library.title"),
    onBack,
    backLabel: t("fuel:recipe.library.back"),
    backTestID: "recipes-library-back",
    headerTestID: "recipes-library-header",
    testID,
    action: (
      <HeaderIconButton
        icon={IconPlus}
        onPress={onAdd}
        testID="recipes-library-add"
        label={t("fuel:recipe.menu.title")}
      />
    ),
  } as const;

  if (isLoading && !hasData) {
    return (
      <ScreenShell {...shell}>
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }

  if (error && !hasData) {
    return (
      <ScreenShell {...shell}>
        <ErrorState
          message={t("fuel:recipe.library.loadFailed")}
          onRetry={onRefresh}
          testID="recipes-library-error"
        />
      </ScreenShell>
    );
  }

  const rows = tab === "Meals" ? meals : recipes;
  // Unify the tab's readonly array for FlashList's generic (each member is
  // assignable to the array-of-union).
  const data: readonly (MealRowVM | RecipeRowVM)[] = rows;
  const emptyTitle =
    query.length > 0
      ? t("fuel:recipe.library.nothingMatches")
      : tab === "Meals"
        ? t("fuel:recipe.library.noMeals")
        : t("fuel:recipe.library.noRecipes");
  const emptyDescription =
    query.length > 0
      ? t("fuel:recipe.library.differentSearch")
      : tab === "Meals"
        ? t("fuel:recipe.library.noMealsHint")
        : t("fuel:recipe.library.noRecipesHint");

  return (
    <ScreenShell {...shell}>
      <View paddingHorizontal={16} paddingBottom={12}>
        <Segmented
          testID="recipes-library-tabs"
          options={[
            { value: "Meals", label: t("fuel:recipe.library.meals") },
            { value: "Recipes", label: t("fuel:recipe.library.recipes") },
          ]}
          value={tab}
          onChange={(v) => onTabChange(v as LibraryTab)}
        />
      </View>
      <View paddingHorizontal={16} paddingBottom={12}>
        <SearchBar
          testID="recipes-library-search"
          placeholder={
            tab === "Meals"
              ? t("fuel:recipe.library.searchMeals")
              : t("fuel:recipe.library.searchRecipes")
          }
          value={query}
          onChangeText={onQueryChange}
        />
      </View>
      {/* FlashList (spec-12.5): the recipe/meal library grows unbounded and each
          row is a standalone card, so it virtualises cleanly. The search bar +
          tab toggle stay ABOVE the list (outside the scroller), so there's no
          TextInput-in-header keyboard concern. FlashList v2 auto-measures rows
          (no estimatedItemSize) but won't honour `flexGrow` in
          contentContainerStyle, so the empty state falls back to a ScrollView
          (flexGrow:1) to stay centred + pull-to-refreshable, matching legacy. */}
      {data.length === 0 ? (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 140,
            flexGrow: 1,
          }}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor="#22D3EE"
            />
          }
          testID="recipes-library-list"
        >
          <EmptyState
            icon={
              tab === "Meals" ? (
                <IconClipboard size={28} color="#8A8A98" />
              ) : (
                <IconBook size={28} color="#8A8A98" />
              )
            }
            title={emptyTitle}
            description={emptyDescription}
            testID="recipes-library-empty"
          />
        </ScrollView>
      ) : (
        <FlashList
          testID="recipes-library-list"
          data={data}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) =>
            tab === "Meals" ? (
              <MealRow meal={item as MealRowVM} onPress={onSelectMeal} />
            ) : (
              <RecipeRow
                recipe={item as RecipeRowVM}
                onPress={onSelectRecipe}
              />
            )
          }
          ItemSeparatorComponent={ListGap}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor="#22D3EE"
            />
          }
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 140 }}
        />
      )}
    </ScreenShell>
  );
}

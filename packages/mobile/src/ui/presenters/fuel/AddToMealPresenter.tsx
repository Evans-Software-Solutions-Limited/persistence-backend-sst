import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Btn } from "@/ui/components/foundation";
import { IconCheck } from "@/ui/components/icons";
import {
  FuelQuickActionsPresenter,
  type FuelQuickActionsProps,
} from "./FuelQuickActionsPresenter";
import { displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <AddToMealPresenter> — "Add to a meal" as a full page (PER-132; Brad,
 * 18 Nov): the meal name at the top, the five quick buttons (each opens its
 * drawer), then Recent · Saved meals · Recipes. Rows are ticked and added
 * together ("Add 2 items · 685 kcal"), as in canvas N2 "Copy from earlier
 * days"; Recent groups earlier days by meal, each with Add all.
 */

export type AddToMealTab = "recent" | "saved" | "recipes";

export type PickRowVM = {
  key: string;
  name: string;
  sub: string;
  kcal: number;
  selected: boolean;
};

export type PickGroupVM = {
  key: string;
  heading: string;
  rows: readonly PickRowVM[];
};

export type AddToMealProps = {
  mealName: string;
  onBack: () => void;
  quickActions: Omit<FuelQuickActionsProps, "testID">;
  tab: AddToMealTab;
  onTab: (tab: AddToMealTab) => void;
  recentGroups: readonly PickGroupVM[];
  savedRows: readonly PickRowVM[];
  recipeRows: readonly PickRowVM[];
  onToggle: (key: string) => void;
  onAddAll: (groupKey: string) => void;
  /** "Add 2 items · 685 kcal", or "Pick what to add". */
  addLabel: string;
  canAdd: boolean;
  adding: boolean;
  onAdd: () => void;
  testID?: string;
};

const fmt = (n: number) => Math.round(n).toLocaleString(displayLocale("en-GB"));

const TABS = [
  { key: "recent", labelKey: "fuel:mealsAdd.tabRecent" },
  { key: "saved", labelKey: "fuel:mealsAdd.tabSaved" },
  { key: "recipes", labelKey: "fuel:mealsAdd.tabRecipes" },
] as const;

const EMPTY = {
  recent: "fuel:mealsAdd.emptyRecent",
  saved: "fuel:mealsAdd.emptySaved",
  recipes: "fuel:mealsAdd.emptyRecipes",
} as const;

function PickRow({
  row,
  onToggle,
}: {
  row: PickRowVM;
  onToggle: (key: string) => void;
}) {
  const { color } = usePalette();
  // Re-renders the kcal format when the language changes.
  const t = useT();
  return (
    <Pressable
      onPress={() => onToggle(row.key)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: row.selected }}
      accessibilityLabel={t("fuel:mealsAdd.row", {
        name: row.name,
        kcal: fmt(row.kcal),
      })}
      testID={`add-row-${row.key}`}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="$border"
      >
        <View
          width={24}
          height={24}
          borderRadius={7}
          alignItems="center"
          justifyContent="center"
          backgroundColor={row.selected ? "$primary" : "transparent"}
          outlineWidth={row.selected ? 1 : 0}
          outlineStyle="solid"
          outlineOffset={-1}
          outlineColor="$primaryEdge"
          borderWidth={row.selected ? 0 : 1.5}
          borderColor="$controlLine"
        >
          {row.selected ? (
            <IconCheck size={14} color={color.$primaryInk} />
          ) : null}
        </View>
        <View flex={1} gap={2}>
          <Text
            fontFamily="$body"
            fontSize={15}
            fontWeight="500"
            color="$text"
            numberOfLines={1}
          >
            {row.name}
          </Text>
          {row.sub ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$text3"
              numberOfLines={1}
            >
              {row.sub}
            </Text>
          ) : null}
        </View>
        <Text fontFamily="$mono" fontSize={14} fontWeight="600" color="$text">
          {fmt(row.kcal)}
        </Text>
      </View>
    </Pressable>
  );
}

export function AddToMealPresenter({
  mealName,
  onBack,
  quickActions,
  tab,
  onTab,
  recentGroups,
  savedRows,
  recipeRows,
  onToggle,
  onAddAll,
  addLabel,
  canAdd,
  adding,
  onAdd,
  testID = "add-to-meal",
}: AddToMealProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const rows = tab === "saved" ? savedRows : recipeRows;
  const isEmpty =
    tab === "recent" ? recentGroups.length === 0 : rows.length === 0;

  return (
    <ScreenShell
      template="pushed"
      title={t("fuel:mealsAdd.title", { name: displayDefaultName(mealName) })}
      onBack={onBack}
      backTestID={`${testID}-back`}
      testID={testID}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 140,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <FuelQuickActionsPresenter
          {...quickActions}
          testID={`${testID}-quick`}
        />

        <View
          flexDirection="row"
          gap={2}
          padding={3}
          marginTop={20}
          borderRadius={9999}
          backgroundColor={pick(color.$surface, color.$surface3)}
          borderWidth={1}
          borderColor="$border"
          alignSelf="flex-start"
          accessibilityRole="tablist"
        >
          {TABS.map((item) => {
            const on = item.key === tab;
            return (
              <Pressable
                key={item.key}
                onPress={() => onTab(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                testID={`${testID}-tab-${item.key}`}
              >
                <View
                  height={36}
                  paddingHorizontal={14}
                  borderRadius={9999}
                  justifyContent="center"
                  backgroundColor={
                    on ? pick(color.$surface4, color.$surface) : "transparent"
                  }
                >
                  <Text
                    fontFamily="$body"
                    fontSize={13}
                    fontWeight="600"
                    color={on ? "$text" : "$text3"}
                  >
                    {t(item.labelKey)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View marginTop={12}>
          {isEmpty ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$text3"
              paddingVertical={16}
              testID={`${testID}-empty`}
            >
              {t(EMPTY[tab])}
            </Text>
          ) : tab === "recent" ? (
            recentGroups.map((g) => (
              <View key={g.key} marginTop={12} testID={`add-group-${g.key}`}>
                <View
                  flexDirection="row"
                  alignItems="center"
                  justifyContent="space-between"
                >
                  <Text
                    fontFamily="$display"
                    fontSize={11}
                    fontWeight="600"
                    letterSpacing={1.6}
                    textTransform="uppercase"
                    color="$text3"
                  >
                    {g.heading}
                  </Text>
                  <Pressable
                    onPress={() => onAddAll(g.key)}
                    accessibilityRole="button"
                    accessibilityLabel={t("fuel:mealsAdd.addAllFrom", {
                      heading: g.heading,
                    })}
                    testID={`add-group-all-${g.key}`}
                  >
                    <Text
                      fontFamily="$body"
                      fontSize={12}
                      fontWeight="600"
                      color="$primaryText"
                    >
                      {t("fuel:mealsAdd.addAll")}
                    </Text>
                  </Pressable>
                </View>
                {g.rows.map((r) => (
                  <PickRow key={r.key} row={r} onToggle={onToggle} />
                ))}
              </View>
            ))
          ) : (
            rows.map((r) => <PickRow key={r.key} row={r} onToggle={onToggle} />)
          )}
        </View>
      </ScrollView>

      <View
        position="absolute"
        left={20}
        right={20}
        bottom={insets.bottom + 16}
      >
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          disabled={!canAdd || adding}
          onPress={onAdd}
          testID={`${testID}-add`}
        >
          {addLabel}
        </Btn>
      </View>
    </ScreenShell>
  );
}

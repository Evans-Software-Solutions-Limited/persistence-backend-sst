import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { LinearGradient } from "expo-linear-gradient";
import { Utensils } from "lucide-react-native";

import { Btn } from "@/ui/components/foundation";
import { IconMore, IconPlus } from "@/ui/components/icons";
import { EditedElsewhere, OfflineNote } from "@/ui/presenters/coachForms/kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

export type MealsLibraryTab = "plans" | "recipes" | "meals";

export type LibraryRowView = {
  id: string;
  title: string;
  subtitle: string;
  kcal: string;
  /** Plans only (PER-197): "With 3 clients" / "Not sent yet". */
  pill?: { text: string; sent: boolean };
};

export type CoachMealPlansLibraryProps = {
  tab: MealsLibraryTab;
  plans: readonly LibraryRowView[] | null;
  recipes: readonly LibraryRowView[] | null;
  meals: readonly LibraryRowView[] | null;
  online: boolean;
  conflict: boolean;
  onTab: (tab: MealsLibraryTab) => void;
  onNew: () => void;
  /** Tap a plan: open its read-only page. */
  onPlan: (id: string) => void;
  /** The row's ⋯ button (or a long press): the plan menu. */
  onPlanMenu: (id: string) => void;
  onRecipe: (id: string) => void;
  /** "Import a recipe from a link" (the athlete-side import, PER-56). */
  onImport: () => void;
  onDismissConflict: () => void;
};

const count = (list: readonly unknown[] | null) =>
  list ? ` · ${list.length}` : "";

/**
 * C1 Library · Nutrition (iPhone, PER-197): Plans / Recipes / Meals filter
 * pills, then the rows. A plan row shows its kcal and "With N clients"; a
 * tap opens the plan, its ⋯ button (or a long press) opens the plan menu.
 * Recipes end with "Import a recipe from a link".
 */
export function CoachMealPlansLibraryPresenter(p: CoachMealPlansLibraryProps) {
  const t = useT();
  const list =
    p.tab === "plans" ? p.plans : p.tab === "recipes" ? p.recipes : p.meals;
  const empty =
    p.tab === "plans"
      ? t("coachTools:nutrition.noPlans")
      : p.tab === "recipes"
        ? t("coachTools:nutrition.noRecipes")
        : t("coachTools:nutrition.noMeals");
  const onPress =
    p.tab === "plans" ? p.onPlan : p.tab === "recipes" ? p.onRecipe : undefined;
  const onLongPress = p.tab === "plans" ? p.onPlanMenu : undefined;
  const tabs: { value: MealsLibraryTab; label: string }[] = [
    {
      value: "plans",
      label: `${t("coachTools:nutrition.plans")}${count(p.plans)}`,
    },
    {
      value: "recipes",
      label: `${t("coachTools:nutrition.recipes")}${count(p.recipes)}`,
    },
    {
      value: "meals",
      label: `${t("coachTools:nutrition.meals")}${count(p.meals)}`,
    },
  ];
  return (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
      testID="coach-meal-plans-library"
    >
      <View
        flexDirection="row"
        gap={6}
        marginTop={14}
        accessibilityRole="tablist"
        accessibilityLabel={t("coachTools:nutrition.label")}
        testID="coach-meals-tabs"
      >
        {tabs.map((tab) => (
          <FilterPill
            key={tab.value}
            label={tab.label}
            on={tab.value === p.tab}
            onPress={() => p.onTab(tab.value)}
            testID={`coach-meals-tabs-${tab.value}`}
          />
        ))}
      </View>
      {!p.online ? <OfflineNote testID="coach-meals-offline" /> : null}
      {p.conflict ? (
        <EditedElsewhere
          onDismiss={p.onDismissConflict}
          testID="coach-meals-conflict"
        />
      ) : null}
      {p.tab === "plans" ? (
        <View marginTop={12}>
          <Btn
            variant="soft"
            tone="trainer"
            size="md"
            full
            onPress={p.onNew}
            testID="coach-meals-new"
          >
            {t("coachTools:nutrition.newPlan")}
          </Btn>
        </View>
      ) : null}
      <View marginTop={6}>
        {list === null ? (
          <Text fontFamily="$body" fontSize={13} color="$text3" marginTop={12}>
            {t("loadingEllipsis")}
          </Text>
        ) : list.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            marginTop={12}
            testID="coach-meals-empty"
          >
            {empty}
          </Text>
        ) : (
          list.map((r) => (
            <LibraryRow
              key={r.id}
              row={r}
              onPress={onPress ? () => onPress(r.id) : undefined}
              onLongPress={onLongPress ? () => onLongPress(r.id) : undefined}
              testID={`coach-meals-row-${r.id}`}
            />
          ))
        )}
        {p.tab === "recipes" ? (
          <ImportButton onPress={p.onImport} testID="coach-meals-import" />
        ) : null}
      </View>
    </ScrollView>
  );
}

/** Canvas `.seg` used as filters: 34pt pills, the chosen one filled. */
function FilterPill(p: {
  label: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: p.on }}
      testID={p.testID}
    >
      <View
        height={34}
        paddingHorizontal={16}
        borderRadius={9999}
        alignItems="center"
        justifyContent="center"
        backgroundColor={p.on ? "$surface4" : "transparent"}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          color={p.on ? "$text" : "$text3"}
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * Canvas `.pr`: 48pt food tile, name and line, kcal (and plan pill) on the
 * right. A plan row ends with a ⋯ button beside (not inside) the row's own
 * button, so VoiceOver reaches both.
 */
function LibraryRow(p: {
  row: LibraryRowView;
  onPress?: () => void;
  onLongPress?: () => void;
  testID: string;
}) {
  const { color, line, wash } = usePalette();
  const t = useT();
  const r = p.row;
  const body = (
    <View flexDirection="row" alignItems="center" gap={12} paddingVertical={12}>
      <View
        width={48}
        height={48}
        borderRadius={14}
        overflow="hidden"
        alignItems="center"
        justifyContent="center"
      >
        {/* Canvas `.photo`: linear-gradient(135deg, #2d3243, #1a1d29). */}
        <LinearGradient
          colors={[color.$surface4, color.$surface2]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
        {/* A View, so the icon stacks above the gradient on web too. */}
        <View>
          <Utensils size={20} color={color.$text4} strokeWidth={1.75} />
        </View>
      </View>
      <View flex={1} minWidth={0} gap={3}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={15}
          lineHeight={20}
          color="$text"
          numberOfLines={1}
        >
          {r.title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={16}
          color="$text3"
          numberOfLines={1}
        >
          {r.subtitle}
        </Text>
      </View>
      <View alignItems="flex-end" gap={4} flexShrink={0}>
        <Text fontFamily="$mono" fontWeight="600" fontSize={13} color="$text">
          {r.kcal}
        </Text>
        {r.pill ? (
          <View
            height={20}
            paddingHorizontal={8}
            borderRadius={9999}
            alignItems="center"
            justifyContent="center"
            backgroundColor={
              r.pill.sent ? wash("accentTrainer", 0.14) : line(0.06)
            }
            testID={`${p.testID}-clients`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={11}
              color={r.pill.sent ? "$accentTrainerText" : "$text2"}
            >
              {r.pill.text}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
  const frame = (children: ReactNode) => (
    <View
      flexDirection="row"
      alignItems="center"
      borderBottomWidth={1}
      borderBottomColor={line(0.07)}
    >
      {children}
    </View>
  );
  if (!p.onPress)
    return frame(
      <View flex={1} testID={p.testID}>
        {body}
      </View>,
    );
  const facts = t("coachTools:nutrition.rowLabel", {
    title: r.title,
    subtitle: r.subtitle,
    kcal: r.kcal,
  });
  const label = r.pill ? `${facts}, ${r.pill.text}` : facts;
  return frame(
    <>
      <Pressable
        style={{ flex: 1 }}
        onPress={p.onPress}
        onLongPress={p.onLongPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={
          p.onLongPress ? t("coachTools:nutrition.opensPlan") : undefined
        }
        accessibilityActions={
          p.onLongPress
            ? [{ name: "longpress", label: t("coachTools:nutrition.more") }]
            : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "longpress") p.onLongPress?.();
        }}
        testID={p.testID}
      >
        {body}
      </Pressable>
      {p.onLongPress ? (
        <MoreButton
          label={t("coachTools:nutrition.moreFor", { title: r.title })}
          onPress={p.onLongPress}
          testID={`${p.testID}-more`}
        />
      ) : null}
    </>,
  );
}

/** The ⋯ (meatball) button: a 44pt target, the dots in the row's grey. */
export function MoreButton(p: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { color } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      hitSlop={4}
      testID={p.testID}
      style={{
        width: 44,
        height: 44,
        marginRight: -10,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <IconMore size={20} color={color.$text2} strokeWidth={1.75} />
    </Pressable>
  );
}

/** Canvas `.btn.outline`, 46pt: "+ Import a recipe from a link". */
function ImportButton(p: { onPress: () => void; testID: string }) {
  const { color } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={t("coachTools:nutrition.import")}
      testID={p.testID}
    >
      <View
        marginTop={12}
        height={46}
        borderRadius={14}
        borderWidth={1}
        borderColor="$border3"
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={8}
      >
        <IconPlus size={16} color={color.$text} />
        <Text fontFamily="$body" fontWeight="600" fontSize={15} color="$text">
          {t("coachTools:nutrition.import")}
        </Text>
      </View>
    </Pressable>
  );
}

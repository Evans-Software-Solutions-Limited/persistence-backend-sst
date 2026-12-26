import { useState } from "react";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { FlashList } from "@shopify/flash-list";
import { Text, View } from "@tamagui/core";
import {
  BottomSheet,
  Btn,
  Card,
  IconBtn,
  Pill,
} from "@/ui/components/foundation";
import { SearchBar } from "@/ui/components/composite";
import {
  IconBack,
  IconBarcode,
  IconCalendar,
  IconCamera,
  IconCheck,
  IconChevronD,
  IconLock,
  IconPlus,
  IconSearch,
  IconSparkles,
} from "@/ui/components/icons";
import type { Food } from "@/domain/models/nutrition";
import { foodOwnServing, scaleFoodMacros } from "@/domain/services";
import { displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import {
  AiDraftConfirmPresenter,
  type AiDraftItem,
} from "./AiDraftConfirmPresenter";
import {
  MealOptions,
  MealPickerPresenter,
  type MealChoice,
} from "./MealPickerPresenter";
import { PortionStepperPresenter } from "./PortionStepperPresenter";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <QuickAddSheetPresenter> — the Search drawer. PER-174 (canvas N30, "the
 * add-food screen you already know"): the meal's name at the top picks one of
 * Your meals; then "Search for a food", the All · My Meals · Recipes tabs, the
 * Barcode scan · Add photo · Quick log tiles, and the list (History on All).
 * Rows are ticked with their + and logged together from the button at the
 * bottom ("Add 2 · 750 kcal"). On a past day a cyan note says where the food
 * goes. The search field switches the sheet to a food-search stage; "Or
 * describe it…" (the M9.5 STORY-012 free-text AI flow) switches to a
 * `describe` stage, then a `describeConfirm` stage that reuses the SAME
 * <AiDraftConfirmPresenter> the Snap sheet uses.
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <QuickAddSheet>
 *             specs/13-nutrition-tracking/design.md § Revised 2026-07-03 › Mobile flow
 *             specs/13-nutrition-tracking/tasks.md T-13.11.2
 */

const intl = (n: number) =>
  Math.round(n).toLocaleString(displayLocale("en-US"));

export type QuickAddStage = "menu" | "search" | "describe" | "describeConfirm";
export type QuickAddTab = "all" | "meals" | "recipes";

/** One row of the menu's list: something to tick and log. */
export type QuickAddRowVM = {
  key: string;
  name: string;
  /** "1 pot · 344 kcal", "My meal · 520 kcal". */
  sub: string;
  selected: boolean;
};

export type QuickAddSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** The meal the drawer logs into (its name is the title). */
  mealLabel: string;
  /** PER-174: Your meals, the picked one's key, and the pick. */
  meals: readonly MealChoice[];
  mealKey: string;
  onMealChange: (key: string) => void;
  /** "Tue 21 Jul" — set ONLY when logging onto a day other than today
   * (BRIEF-7 QA-20 day-context), so a past-day add doesn't read as a blind
   * add to today. */
  dayContext?: string;
  stage: QuickAddStage;
  aiLocked: boolean;
  /** True when offline — Add photo AND "Or describe it…" are disabled (both
   * are online-only AI calls that never queue). */
  aiOffline: boolean;
  // Menu
  tab: QuickAddTab;
  onTab: (tab: QuickAddTab) => void;
  rows: readonly QuickAddRowVM[];
  onToggleRow: (key: string) => void;
  /** "Add 2 · 750 kcal", or "Pick what to add". */
  addLabel: string;
  canAddPicked: boolean;
  onAddPicked: () => void;
  onScan: () => void;
  onSnap: () => void;
  onSearch: () => void;
  onQuickLog: () => void;
  onDescribe: () => void;
  // Search stage
  query: string;
  onQueryChange: (q: string) => void;
  results: readonly Food[];
  isSearching: boolean;
  selected: Food | null;
  onSelect: (food: Food) => void;
  onClearSelection: () => void;
  servings: number;
  onServingsChange: (n: number) => void;
  onAdd: () => void;
  onBackToMenu: () => void;
  // Describe (free-text AI) stage
  describeText: string;
  onDescribeTextChange: (text: string) => void;
  isEstimatingText: boolean;
  describeError: string | null;
  onSubmitDescribe: () => void;
  // Describe confirm stage (shared <AiDraftConfirmPresenter>)
  describeItems: readonly AiDraftItem[];
  onEditDescribeGrams: (index: number, grams: number) => void;
  describeTotalKcal: number;
  describeAdded: boolean;
  /** True while the describe-draft confirm is in flight. */
  describeConfirming?: boolean;
  onConfirmDescribe: () => void;
  testID?: string;
};

const TABS = [
  { key: "all", textKey: "fuel:quickAdd.tab.all" },
  { key: "meals", textKey: "fuel:quickAdd.tab.meals" },
  { key: "recipes", textKey: "fuel:quickAdd.tab.recipes" },
] as const;

const EMPTY = {
  all: "fuel:quickAdd.empty.all",
  meals: "fuel:quickAdd.empty.meals",
  recipes: "fuel:quickAdd.empty.recipes",
} as const;

/** The meal's name at the top; tapping it lists Your meals (N30). */
function MealTitle({
  mealLabel,
  meals,
  mealKey,
  onMealChange,
}: Pick<
  QuickAddSheetProps,
  "mealLabel" | "meals" | "mealKey" | "onMealChange"
>) {
  const { color } = usePalette();
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        testID="quick-add-meal-title"
        accessibilityRole="button"
        accessibilityLabel={t("fuel:quickAdd.addingTo", { meal: mealLabel })}
        accessibilityState={{ expanded: open }}
      >
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={6}
          height={40}
        >
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={19}
            lineHeight={24}
            color="$text"
            numberOfLines={1}
            testID="quick-add-meal-title-value"
          >
            {mealLabel}
          </Text>
          <IconChevronD size={16} color={color.$text2} />
        </View>
      </Pressable>
      {open ? (
        <MealOptions
          meals={meals}
          value={mealKey}
          onPick={(key) => {
            onMealChange(key);
            setOpen(false);
          }}
          testID="quick-add-meal-title"
        />
      ) : null}
    </View>
  );
}

function Tile({
  icon,
  label,
  onPress,
  locked = false,
  disabled = false,
  accessibilityLabel,
  testID,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  locked?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID: string;
}) {
  const t = useT();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={
        accessibilityLabel ??
        (locked ? t("fuel:quickAdd.locked", { label }) : label)
      }
      style={({ pressed }) => ({
        flex: 1,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <View
        height={76}
        borderRadius={16}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface"
        alignItems="center"
        justifyContent="center"
        gap={8}
        position="relative"
      >
        {icon}
        <Text
          fontFamily="$body"
          fontSize={13}
          fontWeight="600"
          color="$text"
          numberOfLines={1}
        >
          {label}
        </Text>
        {locked ? (
          <View position="absolute" top={6} right={6} testID={`${testID}-ai`}>
            <Pill tone={disabled ? "neutral" : "gold"} size="xs">
              {disabled ? <IconLock size={9} /> : t("fuel:quickAdd.tile.ai")}
            </Pill>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function ListRow({
  row,
  onToggle,
}: {
  row: QuickAddRowVM;
  onToggle: (key: string) => void;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      borderBottomWidth={1}
      borderColor="$border"
      testID={`quick-add-row-${row.key}`}
    >
      <View flex={1} minWidth={0} gap={2}>
        <Text
          fontFamily="$body"
          fontSize={15}
          fontWeight="500"
          color="$text"
          numberOfLines={1}
        >
          {row.name}
        </Text>
        <Text fontFamily="$body" fontSize={12} color="$text3" numberOfLines={1}>
          {row.sub}
        </Text>
      </View>
      <Pressable
        onPress={() => onToggle(row.key)}
        testID={`quick-add-row-${row.key}-add`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: row.selected }}
        accessibilityLabel={
          row.selected
            ? t("fuel:quickAdd.removeRow", { name: row.name })
            : t("fuel:quickAdd.addRow", { name: row.name })
        }
        hitSlop={6}
      >
        <View
          width={32}
          height={32}
          borderRadius={9999}
          alignItems="center"
          justifyContent="center"
          borderWidth={1}
          borderColor={row.selected ? "$primaryLine" : "$border2"}
          backgroundColor={row.selected ? "$primary" : "$surface2"}
        >
          {row.selected ? (
            <IconCheck size={16} color={color.$primaryInk} />
          ) : (
            <IconPlus size={16} color={color.$primaryText} />
          )}
        </View>
      </Pressable>
    </View>
  );
}

function MenuStage(props: QuickAddSheetProps) {
  const { color, wash } = usePalette();
  const t = useT();
  const {
    dayContext,
    aiLocked,
    aiOffline,
    tab,
    onTab,
    rows,
    onToggleRow,
    onScan,
    onSnap,
    onSearch,
    onQuickLog,
    onDescribe,
  } = props;
  const snapLocked = aiLocked || aiOffline;

  return (
    <View gap={14}>
      <Pressable
        onPress={onSearch}
        testID="quick-add-search-field"
        accessibilityRole="search"
        accessibilityLabel={t("fuel:quickAdd.searchFood")}
      >
        <View
          flexDirection="row"
          alignItems="center"
          gap={10}
          height={48}
          paddingHorizontal={16}
          borderRadius={9999}
          borderWidth={1}
          borderColor="$hairline"
          backgroundColor="$surface"
        >
          <IconSearch size={18} color={color.$text3} />
          <Text fontFamily="$body" fontSize={15} color="$text3">
            {t("fuel:quickAdd.searchFood")}
          </Text>
        </View>
      </Pressable>

      <View
        flexDirection="row"
        gap={20}
        borderBottomWidth={1}
        borderColor="$border"
        accessibilityRole="tablist"
      >
        {TABS.map((item) => {
          const on = item.key === tab;
          return (
            <Pressable
              key={item.key}
              onPress={() => onTab(item.key)}
              testID={`quick-add-tab-${item.key}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <View
                paddingBottom={10}
                borderBottomWidth={2}
                borderColor={on ? "$text" : "transparent"}
                marginBottom={-1}
              >
                <Text
                  fontFamily="$body"
                  fontSize={15}
                  fontWeight="600"
                  color={on ? "$text" : "$text3"}
                >
                  {t(item.textKey)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View flexDirection="row" gap={8}>
        <Tile
          testID="quick-add-tile-scan"
          icon={<IconBarcode size={20} color={color.$primaryText} />}
          label={t("fuel:quickAdd.tile.scan")}
          onPress={onScan}
        />
        <Tile
          testID="quick-add-tile-snap"
          icon={
            <IconCamera
              size={20}
              color={snapLocked ? color.$goldText : color.$primaryText}
            />
          }
          label={t("fuel:quickAdd.tile.photo")}
          onPress={onSnap}
          locked={snapLocked}
          disabled={aiOffline}
          accessibilityLabel={
            aiOffline ? t("fuel:quickAdd.tile.photoOffline") : undefined
          }
        />
        <Tile
          testID="quick-add-tile-quick-log"
          icon={<IconPlus size={20} color={color.$primaryText} />}
          label={t("fuel:quickAdd.tile.quickLog")}
          onPress={onQuickLog}
        />
      </View>

      {dayContext ? (
        <View
          flexDirection="row"
          alignItems="center"
          gap={6}
          paddingVertical={10}
          paddingHorizontal={12}
          borderRadius={12}
          backgroundColor={wash("primary", 0.06)}
          testID="quick-add-day-note"
        >
          <IconCalendar size={14} color={color.$primaryText} />
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={18}
            fontWeight="500"
            color="$primaryText"
          >
            {t("fuel:quickAdd.pastDay", { day: dayContext })}
          </Text>
        </View>
      ) : null}

      {!aiLocked ? (
        <Pressable
          onPress={aiOffline ? undefined : onDescribe}
          disabled={aiOffline}
          testID="quick-add-describe-cta"
          accessibilityRole="button"
          accessibilityState={{ disabled: aiOffline }}
          accessibilityLabel={
            aiOffline
              ? t("fuel:quickAdd.describeCtaOffline")
              : t("fuel:quickAdd.describeCta")
          }
          style={({ pressed }) => ({
            opacity: aiOffline ? 0.5 : pressed ? 0.7 : 1,
          })}
        >
          <View flexDirection="row" alignItems="center" gap={8}>
            <IconSparkles size={14} color={color.$primaryText} />
            <Text
              fontFamily="$body"
              fontSize={13}
              fontWeight="500"
              color="$primaryText"
            >
              {t("fuel:quickAdd.describeCta")}
            </Text>
          </View>
        </Pressable>
      ) : null}

      <View>
        {tab === "all" ? (
          <Text
            fontFamily="$body"
            fontSize={11}
            fontWeight="600"
            letterSpacing={2}
            textTransform="uppercase"
            color="$text3"
            marginBottom={2}
          >
            {t("fuel:quickAdd.history")}
          </Text>
        ) : null}
        {rows.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            paddingVertical={12}
            testID="quick-add-list-empty"
          >
            {t(EMPTY[tab])}
          </Text>
        ) : (
          rows.map((row) => (
            <ListRow key={row.key} row={row} onToggle={onToggleRow} />
          ))
        )}
      </View>
    </View>
  );
}

function FoodRow({
  food,
  onSelect,
}: {
  food: Food;
  onSelect: (f: Food) => void;
}) {
  const t = useT();
  // PER-100: show the food's own serving, named; per 100 g only when the food
  // has no serving of its own.
  const serving = foodOwnServing(food);
  const macro = scaleFoodMacros(food, serving.multiplier);
  return (
    <Pressable
      testID={`quick-add-result-${food.id}`}
      onPress={() => onSelect(food)}
      accessibilityRole="button"
      accessibilityLabel={food.name}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingVertical={12}
        borderBottomWidth={1}
        borderColor="$border"
      >
        <View flex={1} paddingRight={10}>
          <Text
            fontFamily="$body"
            fontSize={14}
            color="$text"
            numberOfLines={1}
          >
            {food.name}
          </Text>
          <Text
            fontFamily="$mono"
            fontSize={11}
            color="$text3"
            testID={`quick-add-result-serving-${food.id}`}
          >
            {food.brand ? `${food.brand} · ` : ""}
            {t("fuel:quickAdd.resultServing", {
              serving: serving.label,
              number: intl(macro.kcal),
            })}
          </Text>
          <Text
            fontFamily="$mono"
            fontSize={11}
            color="$text3"
            fontVariant={["tabular-nums"]}
            testID={`quick-add-result-macros-${food.id}`}
          >
            {t("fuel:quickAdd.resultMacros", {
              protein: intl(macro.proteinG),
              carbs: intl(macro.carbsG),
              fat: intl(macro.fatG),
            })}
          </Text>
        </View>
        <IconBtn
          size={28}
          tone="primary"
          icon={<IconPlus size={16} strokeWidth={2.2} />}
          onPress={() => onSelect(food)}
          accessibilityLabel={t("fuel:quickAdd.select", { name: food.name })}
        />
      </View>
    </Pressable>
  );
}

function SearchStage(props: QuickAddSheetProps) {
  const t = useT();
  const {
    query,
    onQueryChange,
    results,
    isSearching,
    selected,
    onSelect,
    onClearSelection,
    servings,
    onServingsChange,
    meals,
    mealKey,
    onMealChange,
    onAdd,
    onBackToMenu,
  } = props;

  if (selected) {
    // The stepper counts the food's own servings (PER-100), so 1 = the pack
    // serving the result row showed, not the per-100 g basis.
    const macro = scaleFoodMacros(
      selected,
      servings * foodOwnServing(selected).multiplier,
    );
    return (
      <View gap={16} testID="quick-add-detail">
        <View flexDirection="row" alignItems="center" gap={10}>
          <IconBtn
            icon={<IconBack size={18} />}
            tone="neutral"
            onPress={onClearSelection}
            testID="quick-add-back"
            accessibilityLabel={t("fuel:quickAdd.backToSearch")}
          />
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$text"
              numberOfLines={1}
            >
              {selected.name}
            </Text>
            {selected.source === "openfoodfacts" ? (
              <Text
                fontFamily="$body"
                fontSize={10.5}
                color="$text3"
                testID="quick-add-off-credit"
              >
                {t("fuel:quickAdd.offCredit")}
              </Text>
            ) : null}
          </View>
        </View>

        <Card pad={16} radius={14}>
          <PortionStepperPresenter
            testID="quick-add-servings"
            value={servings}
            unit={t("fuel:quickAdd.serving", { count: servings })}
            onDec={() =>
              onServingsChange(Math.max(0.5, +(servings - 0.5).toFixed(1)))
            }
            onInc={() => onServingsChange(+(servings + 0.5).toFixed(1))}
          />
          <View flexDirection="row" gap={6} marginTop={14}>
            <Pill tone="neutral" size="xs">
              {t("fuel:unit.kcal", { number: intl(macro.kcal) })}
            </Pill>
            <Pill tone="neutral" size="xs">
              {t("fuel:quickAdd.pill.protein", {
                number: intl(macro.proteinG),
              })}
            </Pill>
            <Pill tone="neutral" size="xs">
              {t("fuel:quickAdd.pill.carbs", { number: intl(macro.carbsG) })}
            </Pill>
            <Pill tone="neutral" size="xs">
              {t("fuel:quickAdd.pill.fat", { number: intl(macro.fatG) })}
            </Pill>
          </View>
        </Card>

        <MealPickerPresenter
          meals={meals}
          value={mealKey}
          onChange={onMealChange}
          testID="quick-add-meal-picker"
        />

        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onAdd}
          testID="quick-add-confirm"
        >
          {t("fuel:quickAdd.add")}
        </Btn>
      </View>
    );
  }

  return (
    <View gap={12}>
      <View flexDirection="row" alignItems="center" gap={10}>
        <IconBtn
          icon={<IconBack size={18} />}
          tone="neutral"
          onPress={onBackToMenu}
          testID="quick-add-search-back"
          accessibilityLabel={t("back")}
        />
        <View flex={1}>
          <SearchBar
            placeholder={t("fuel:quickAdd.searchFood")}
            value={query}
            onChangeText={onQueryChange}
            testID="quick-add-search"
          />
        </View>
      </View>
      {query.trim().length < 2 ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="quick-add-hint"
        >
          {t("fuel:quickAdd.typeMore")}
        </Text>
      ) : isSearching && results.length === 0 ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="quick-add-searching"
        >
          {t("fuel:quickAdd.searching")}
        </Text>
      ) : results.length === 0 ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="quick-add-empty"
        >
          {t("fuel:quickAdd.noResults")}
        </Text>
      ) : (
        <View height={340}>
          <FlashList
            testID="quick-add-results"
            data={results}
            keyExtractor={(f) => f.id}
            renderItem={({ item }) => (
              <FoodRow food={item} onSelect={onSelect} />
            )}
          />
        </View>
      )}
    </View>
  );
}

function DescribeStage(props: QuickAddSheetProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const {
    describeText,
    onDescribeTextChange,
    isEstimatingText,
    describeError,
    onSubmitDescribe,
    onBackToMenu,
  } = props;
  const canSubmit =
    describeText.trim().length > 0 &&
    describeText.length <= 1000 &&
    !isEstimatingText;

  return (
    <View gap={16} testID="quick-add-describe">
      <View flexDirection="row" alignItems="center" gap={10}>
        <IconBtn
          icon={<IconBack size={18} />}
          tone="neutral"
          onPress={onBackToMenu}
          testID="quick-add-describe-back"
          accessibilityLabel={t("back")}
        />
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={16}
          color="$text"
        >
          {t("fuel:quickAdd.describeTitle")}
        </Text>
      </View>
      <TextInput
        value={describeText}
        onChangeText={onDescribeTextChange}
        placeholder={t("fuel:quickAdd.describePlaceholder")}
        placeholderTextColor={color.$text3}
        multiline
        editable={!isEstimatingText}
        maxLength={1000}
        testID="quick-add-describe-input"
        accessibilityLabel={t("fuel:quickAdd.describeTitle")}
        style={{
          minHeight: 90,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: color.$surface3,
          backgroundColor: pick("#181B26", color.$surface2),
          padding: 14,
          color: color.$text,
          fontFamily: "Geist",
          fontSize: 15,
          textAlignVertical: "top",
        }}
      />
      <Text
        fontFamily="$body"
        fontSize={11}
        color="$text3"
        testID="quick-add-describe-count"
      >
        {describeText.length}/1000
      </Text>
      {describeError ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$goldText"
          testID="quick-add-describe-error"
        >
          {describeError}
        </Text>
      ) : null}
      <Btn
        variant="filled"
        tone="gold"
        size="lg"
        full
        icon={<IconSparkles size={16} />}
        onPress={onSubmitDescribe}
        disabled={!canSubmit}
        testID="quick-add-describe-submit"
      >
        {isEstimatingText
          ? t("fuel:quickAdd.estimating")
          : t("fuel:quickAdd.estimate")}
      </Btn>
    </View>
  );
}

function DescribeConfirmStage(props: QuickAddSheetProps) {
  const t = useT();
  const {
    describeItems,
    onEditDescribeGrams,
    describeTotalKcal,
    meals,
    mealKey,
    onMealChange,
    describeAdded,
    describeConfirming,
    onConfirmDescribe,
  } = props;
  return (
    <AiDraftConfirmPresenter
      items={describeItems}
      onEditGrams={onEditDescribeGrams}
      totalKcal={describeTotalKcal}
      meals={meals}
      mealKey={mealKey}
      onMealChange={onMealChange}
      onConfirm={onConfirmDescribe}
      added={describeAdded}
      confirming={describeConfirming}
      note={t("fuel:quickAdd.describeNote")}
      testID="quick-add-describe-confirm"
    />
  );
}

export function QuickAddSheetPresenter(props: QuickAddSheetProps) {
  const {
    visible,
    onClose,
    stage,
    canAddPicked,
    addLabel,
    onAddPicked,
    testID = "quick-add-sheet",
  } = props;
  // PER-174 (N30): no eyebrow; the meal's name is the title and picks the meal.
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      accent="primary"
      height="tall"
      testID={testID}
      footer={
        stage === "menu" ? (
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={onAddPicked}
            disabled={!canAddPicked}
            testID="quick-add-add-picked"
          >
            {addLabel}
          </Btn>
        ) : undefined
      }
    >
      {stage === "menu" ? (
        <View marginBottom={12}>
          <MealTitle
            mealLabel={props.mealLabel}
            meals={props.meals}
            mealKey={props.mealKey}
            onMealChange={props.onMealChange}
          />
        </View>
      ) : null}
      {stage === "search" ? (
        <SearchStage {...props} />
      ) : stage === "describe" ? (
        <DescribeStage {...props} />
      ) : stage === "describeConfirm" ? (
        <DescribeConfirmStage {...props} />
      ) : (
        <MenuStage {...props} />
      )}
    </BottomSheet>
  );
}

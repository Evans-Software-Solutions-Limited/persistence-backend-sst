import type { ReactNode, RefObject } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";
import { View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { DateCalendarModal } from "@/ui/components/DatePickerField";
import { localDayISO } from "@/shared/utils";
import type { ApiError } from "@/shared/errors";
import type { MealSlot } from "@/domain/models/nutrition";
import { MealLogPresenter, type MealSlotVM } from "./MealLogPresenter";
import {
  FuelLogHeaderPresenter,
  type FuelSection,
  type WeekDayVM,
} from "./fuel/FuelLogHeaderPresenter";
import {
  FuelLogSummaryPresenter,
  type MacroColumnVM,
} from "./fuel/FuelLogSummaryPresenter";
import {
  FuelQuickActionsPresenter,
  type FuelQuickActionsProps,
} from "./fuel/FuelQuickActionsPresenter";
import {
  ShoppingListEntryPresenter,
  type ShoppingListEntryVM,
} from "./fuel/ShoppingListEntryPresenter";

/**
 * <FuelPresenter> — the Fuel Log screen, canvas N1 (PER-132): header with
 * Log · Plan · Meals and the week strip → compact rings with Eaten · Target ·
 * Left → the five quick buttons → Your meals. Pure presentational;
 * <FuelContainer> wires the cache-first day aggregate, Your meals, mutations,
 * sheet opens and day state.
 *
 * Mealprint's entry card is replaced by Suggest (One meal) and the Plan tab
 * (Brad, 23 Nov: follow the canvas, keep the entry points). The water tracker
 * is not on the canvas, so it left the Log (PER-172); water stays reachable
 * from Home's water quick-log sheet. The planned rows and the Mealprint plan's
 * Edit / Clear row are gone too (decided 17 Nov, PER-178): a saved plan lives
 * on the Plan tab.
 *
 * The shopping list (staging review, 13 Dec): an always-there row under Your
 * meals on Log, and at the top of the Meals section, with what's left to buy
 * or, when it's empty, how to fill it.
 *
 * Cache-first: renders whatever day aggregate is present immediately; a blocking
 * loader/error shows only when there's no cache at all.
 *
 * Day navigation (BRIEF-7 QA-19, PER-132): the week strip picks a day this
 * week; the calendar button opens the month-grid modal for earlier weeks.
 * Both are past+today only (Tier A).
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <FuelPresenter>
 *             specs/milestones/GO-LIVE-FINAL/BRIEF-7-device-qa-bugs.md § QA-19
 */

export type FuelPresenterProps = {
  /** "Fri 23 Oct" — the viewed day (container-computed, user-local). */
  dateLabel: string;
  /** The viewed day, `YYYY-MM-DD` — anchors the calendar modal. */
  selectedDate: string;
  hasData: boolean;
  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;
  onRefresh: () => void;

  // Header (canvas N1): Log · Plan · Meals and the week strip.
  section: FuelSection;
  onSection: (section: FuelSection) => void;
  week: readonly WeekDayVM[];
  onSelectDay: (dayIso: string) => void;
  calendarOpen: boolean;
  onOpenCalendar: () => void;
  onCloseCalendar: () => void;
  onSelectDate: (dayIso: string) => void;

  // Compact rings + Eaten · Target · Left.
  consumedKcal: number;
  targetKcal: number;
  consumedProteinG: number;
  consumedCarbsG: number;
  consumedFatG: number;
  macros: readonly MacroColumnVM[];
  noTarget: boolean;

  // Five quick buttons.
  quickActions: Omit<FuelQuickActionsProps, "testID">;

  // Meals (Your meals).
  slots: readonly MealSlotVM[];
  onAddToMeal: (mealKey: string) => void;
  onMealOptions: (mealKey: string) => void;
  onEditMeals: () => void;
  /** The empty-meal "Copy yesterday's …" chip (canvas N1). */
  onCopyYesterday?: (mealKey: string) => void;

  onOpenTargets: () => void;
  onPressRow?: (id: string, slot: MealSlot) => void;
  onDeleteEntry?: (id: string, slot: MealSlot) => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /**
   * PER-133: the Plan (N6–N10) or Meals (N11–N12) section's content, shown
   * under the header instead of the day's log when `section` isn't "log".
   */
  sectionContent?: ReactNode;
  /** Meals: the header's "New meal or recipe" button. */
  onNew?: () => void;
  /** What's on the shopping list; the entry row shows when this and the
   * handler are set (Log and Meals sections). */
  shoppingList?: ShoppingListEntryVM;
  onOpenShoppingList?: () => void;
  testID?: string;
};

export function FuelPresenter(props: FuelPresenterProps) {
  const {
    dateLabel,
    selectedDate,
    hasData,
    isLoading,
    isRefreshing,
    error,
    onRefresh,
    section,
    onSection,
    week,
    onSelectDay,
    calendarOpen,
    onOpenCalendar,
    onCloseCalendar,
    onSelectDate,
    consumedKcal,
    targetKcal,
    consumedProteinG,
    consumedCarbsG,
    consumedFatG,
    macros,
    noTarget,
    quickActions,
    slots,
    onAddToMeal,
    onMealOptions,
    onEditMeals,
    onCopyYesterday,
    onOpenTargets,
    onPressRow,
    onDeleteEntry,
    scrollRef,
    sectionContent,
    onNew,
    shoppingList,
    onOpenShoppingList,
    testID = "fuel-screen",
  } = props;

  const shoppingEntry =
    shoppingList && onOpenShoppingList ? (
      <ShoppingListEntryPresenter
        entry={shoppingList}
        onPress={onOpenShoppingList}
        testID={`${testID}-shopping`}
      />
    ) : null;

  const insets = useSafeAreaInsets();

  const header = (
    <View paddingHorizontal={20}>
      <FuelLogHeaderPresenter
        section={section}
        onSection={onSection}
        dayLabel={dateLabel}
        week={week}
        onSelectDay={onSelectDay}
        onOpenCalendar={onOpenCalendar}
        onOpenTargets={onOpenTargets}
        onNew={onNew}
      />
      <DateCalendarModal
        visible={calendarOpen}
        selectedDate={selectedDate}
        maximumDate={localDayISO()}
        onSelectDate={onSelectDate}
        onClose={onCloseCalendar}
        label="Choose Fuel date"
        testID="fuel-calendar-modal"
      />
    </View>
  );

  if (section !== "log") {
    return (
      <View flex={1} paddingTop={insets.top} testID={testID}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ paddingBottom: 140 }}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor="#22D3EE"
            />
          }
        >
          {header}
          <View paddingHorizontal={20} testID={`${testID}-${section}`}>
            {section === "meals" && shoppingEntry ? (
              <View marginTop={14}>{shoppingEntry}</View>
            ) : null}
            {sectionContent}
          </View>
        </ScrollView>
      </View>
    );
  }

  if (isLoading && !hasData) {
    return (
      <View flex={1} paddingTop={insets.top} testID={testID}>
        {header}
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </View>
    );
  }

  if (error && !hasData) {
    return (
      <View flex={1} paddingTop={insets.top} testID={testID}>
        {header}
        <ErrorState
          message="Couldn't load your day. Pull to retry."
          onRetry={onRefresh}
        />
      </View>
    );
  }

  return (
    <View flex={1} paddingTop={insets.top} testID={testID}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 140 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor="#22D3EE"
          />
        }
      >
        {header}
        <View paddingHorizontal={20}>
          <View gap={14}>
            <FuelLogSummaryPresenter
              eatenKcal={consumedKcal}
              targetKcal={targetKcal}
              eatenProteinG={consumedProteinG}
              eatenCarbsG={consumedCarbsG}
              eatenFatG={consumedFatG}
              macros={macros}
              noTarget={noTarget}
              onOpenTargets={onOpenTargets}
            />
            <FuelQuickActionsPresenter {...quickActions} />
          </View>
          {/* Canvas N1: each meal header sits 18px below what comes before. */}
          <MealLogPresenter
            slots={slots}
            onAddToMeal={onAddToMeal}
            onMealOptions={onMealOptions}
            onCopyYesterday={onCopyYesterday}
            onEditMeals={onEditMeals}
            onPressRow={onPressRow}
            onDeleteEntry={onDeleteEntry}
          />
          {shoppingEntry ? <View marginTop={18}>{shoppingEntry}</View> : null}
        </View>
      </ScrollView>
    </View>
  );
}

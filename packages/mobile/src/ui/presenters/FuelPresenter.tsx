import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";
import { View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation";
import { IconCalendar, IconPlus } from "@/ui/components/icons";
import { DateCalendarModal } from "@/ui/components/DatePickerField";
import { localDayISO } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import type { ApiError } from "@/shared/errors";
import type { MealSlot } from "@/domain/models/nutrition";
import { MealLogPresenter, type MealSlotVM } from "./MealLogPresenter";
import {
  FUEL_SECTIONS,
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
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <FuelPresenter> — the Fuel tab, canvas N1 (PER-132): the app header with
 * Log · Plan · Meals (PER-242, canvas FA4), then on Log the week strip → compact rings with Eaten · Target ·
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
   * PER-266: a meal to bring into view on Log, after a quick log.
   * `onMealRevealed` runs once it has been scrolled to.
   */
  revealMealKey?: string | null;
  onMealRevealed?: () => void;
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

/** Long enough for the tab to show and the log to lay out. */
export const REVEAL_DELAY_MS = 350;

export function FuelPresenter(props: FuelPresenterProps) {
  const { color } = usePalette();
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
    revealMealKey = null,
    onMealRevealed,
    sectionContent,
    onNew,
    shoppingList,
    onOpenShoppingList,
    testID = "fuel-screen",
  } = props;
  const t = useT();

  // Where each meal sits in the Log, kept so that a tab already laid out
  // (which reports nothing new) can still be scrolled.
  const bodyY = useRef<number | null>(null);
  const listY = useRef<number | null>(null);
  const mealYs = useRef(new Map<string, number>());
  const [laidOut, setLaidOut] = useState(0);
  const onLaidOut = () => {
    if (revealMealKey !== null) setLaidOut((n) => n + 1);
  };
  // Each layout while one is wanted starts the wait again, so the scroll
  // goes to where the meal settles.
  useEffect(() => {
    if (revealMealKey === null || section !== "log") return;
    const timer = setTimeout(() => {
      const meal = mealYs.current.get(revealMealKey);
      if (
        meal === undefined ||
        bodyY.current === null ||
        listY.current === null ||
        !scrollRef?.current
      ) {
        return;
      }
      scrollRef.current.scrollTo({
        y: bodyY.current + listY.current + meal,
        animated: true,
      });
      onMealRevealed?.();
    }, REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [revealMealKey, section, laidOut, scrollRef, onMealRevealed]);

  const shoppingEntry =
    shoppingList && onOpenShoppingList ? (
      <ShoppingListEntryPresenter
        entry={shoppingList}
        onPress={onOpenShoppingList}
        testID={`${testID}-shopping`}
      />
    ) : null;

  const shell = (children: ReactNode) => (
    <ScreenShell
      template="tab"
      testID={testID}
      tabs={{
        // Copies, so each tab's label is read in the language on screen.
        tabs: FUEL_SECTIONS.map((s) => ({ ...s })),
        value: section,
        onChange: (id) => {
          const next = FUEL_SECTIONS.find((s) => s.id === id);
          if (next) onSection(next.id);
        },
        accessibilityLabel: t("fuel:diary.screen.sections"),
      }}
      actions={
        section === "log" ? (
          <HeaderIconButton
            icon={IconCalendar}
            label={t("fuel:diary.screen.pickDay")}
            onPress={onOpenCalendar}
            testID="fuel-open-calendar"
          />
        ) : section === "meals" ? (
          <HeaderIconButton
            icon={IconPlus}
            label={t("fuel:diary.screen.newMealOrRecipe")}
            onPress={onNew ?? (() => {})}
            testID="fuel-new-meal"
          />
        ) : null
      }
    >
      {children}
      <DateCalendarModal
        visible={calendarOpen}
        selectedDate={selectedDate}
        maximumDate={localDayISO()}
        onSelectDate={onSelectDate}
        onClose={onCloseCalendar}
        label={t("fuel:diary.screen.chooseDate")}
        testID="fuel-calendar-modal"
      />
    </ScreenShell>
  );

  const header = (
    <View paddingHorizontal={20}>
      <FuelLogHeaderPresenter
        dayLabel={dateLabel}
        week={week}
        onSelectDay={onSelectDay}
      />
    </View>
  );

  if (section !== "log") {
    return shell(
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 140 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={color.$primaryText}
          />
        }
      >
        <View paddingHorizontal={20} testID={`${testID}-${section}`}>
          {section === "meals" && shoppingEntry ? (
            <View marginTop={14}>{shoppingEntry}</View>
          ) : null}
          {sectionContent}
        </View>
      </ScrollView>,
    );
  }

  if (isLoading && !hasData) {
    return shell(
      <>
        {header}
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </>,
    );
  }

  if (error && !hasData) {
    return shell(
      <>
        {header}
        <ErrorState
          message={t("fuel:diary.screen.loadFailed")}
          onRetry={onRefresh}
        />
      </>,
    );
  }

  return shell(
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={{ paddingBottom: 140 }}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={color.$primaryText}
        />
      }
    >
      {header}
      <View
        paddingHorizontal={20}
        testID={`${testID}-log`}
        onLayout={(e) => {
          bodyY.current = e.nativeEvent.layout.y;
          onLaidOut();
        }}
      >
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
          onLayoutY={(y) => {
            listY.current = y;
            onLaidOut();
          }}
          onMealLayoutY={(key, y) => {
            mealYs.current.set(key, y);
            onLaidOut();
          }}
        />
        {shoppingEntry ? <View marginTop={18}>{shoppingEntry}</View> : null}
      </View>
    </ScrollView>,
  );
}

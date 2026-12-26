import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import {
  IconChevronR,
  IconSettings,
  IconSparkles,
} from "@/ui/components/icons";
import {
  EFFORT_LEVELS,
  EFFORT_LEVEL_BLURBS,
  EFFORT_LEVEL_LABELS,
  MAX_STEER_LENGTH,
  type EffortLevel,
  type SuggestOccasion,
  type SuggestShape,
} from "@/domain/models/mealprint";
import { SheetTitle } from "@/ui/presenters/fuel/plans/PlanChrome";
import {
  HeroNumber,
  Hint,
  MealprintPage,
  MealprintTitle,
  SectionEyebrow,
  SectionTitle,
  StatStrip,
  fmtKcal,
  macroCells,
} from "./MealprintChrome";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { useMacroColours } from "../fuel/FuelLogSummaryPresenter";

/**
 * <MealprintHomePresenter> — canvas N15 "What should I eat?" (PER-134): one
 * screen with One meal | Whole day.
 *
 * - One meal: what's left today (hero kcal and P/C/F), Occasion (On plan |
 *   Cheat meal), What are you after (Snack · Meal · Either, on plan only)
 *   and an optional steer. Cheat meal turns the button ember.
 * - Whole day: the target, Your meals (Edit), How much cooking, Food
 *   preferences and an optional steer.
 *
 * Pure: the container owns the form and the calls.
 */

export type MealprintTab = "meal" | "day";

export type MacroAmounts = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

/** The One meal tab. */
export type MealTabVM = {
  /** "Left today", or "Left on Mon 23 Nov" when Log is on another day. */
  leftLabel: string;
  /** Null until the day's target is known on this phone. */
  left: MacroAmounts | null;
  occasion: SuggestOccasion;
  onOccasion: (occasion: SuggestOccasion) => void;
  shape: SuggestShape;
  onShape: (shape: SuggestShape) => void;
};

/** The Whole day tab. */
export type DayTabVM = {
  target: MacroAmounts | null;
  /** Open the Targets editor (shown while there is no target). */
  onSetTarget: () => void;
  /** "Breakfast, Lunch, Dinner, Snacks". */
  mealsText: string;
  onEditMeals: () => void;
  effortLevel: EffortLevel;
  effortSheetOpen: boolean;
  onOpenEffort: () => void;
  onPickEffort: (level: EffortLevel) => void;
  onCloseEffort: () => void;
  /** "Vegetarian · 2 allergens avoided", or null when none are set. */
  preferencesText: string | null;
};

export type MealprintHomeProps = {
  tab: MealprintTab;
  onTab: (tab: MealprintTab) => void;
  onBack: () => void;
  onPreferences: () => void;
  /** Set on the One meal tab. */
  meal?: MealTabVM;
  /** Set on the Whole day tab. */
  day?: DayTabVM;
  steer: string;
  onSteer: (text: string) => void;
  steerError: string | null;
  /** A problem to show above the button (e.g. the search is full). */
  notice: string | null;
  onSubmit: () => void;
  submitDisabled: boolean;
  testID?: string;
};

const SHAPES = ["snack", "meal", "either"] as const;

/** The pill segmented control (canvas `.seg`). */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  testID,
}: {
  options: readonly [T, string][];
  value: T;
  onChange: (v: T) => void;
  label: string;
  testID: string;
}) {
  const { color, pick } = usePalette();
  return (
    <View
      flexDirection="row"
      alignSelf="flex-start"
      gap={2}
      padding={3}
      borderRadius={9999}
      backgroundColor={pick(color.$surface, color.$surface3)}
      borderWidth={1}
      borderColor="$border"
      accessibilityRole="tablist"
      accessibilityLabel={label}
    >
      {options.map(([key, text]) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`${testID}-${key}`}
          >
            <View
              height={36}
              paddingHorizontal={16}
              borderRadius={9999}
              backgroundColor={
                on ? pick(color.$surface4, color.$surface) : "transparent"
              }
              justifyContent="center"
            >
              <Text
                fontFamily="$body"
                fontSize={14}
                fontWeight="600"
                color={on ? "$text" : "$text3"}
              >
                {text}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A round outlined choice chip (canvas `.dchip`). */
export function ChoiceChip({
  label,
  selected,
  onPress,
  role = "radio",
  height = 38,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  role?: "radio" | "button";
  height?: number;
  testID?: string;
}) {
  const { edge, line, wash } = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={
        role === "radio" ? { checked: selected } : { selected }
      }
      testID={testID}
    >
      <View
        height={height}
        paddingHorizontal={height < 36 ? 11 : 14}
        borderRadius={9999}
        borderWidth={1}
        borderColor={selected ? edge("primary", 0.5) : line(0.12)}
        backgroundColor={selected ? wash("primary", 0.14) : "transparent"}
        justifyContent="center"
      >
        <Text
          fontFamily="$body"
          fontSize={height < 36 ? 12 : 13}
          fontWeight="600"
          color={selected ? "$primaryText" : "$text2"}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function SteerInput({
  value,
  onChange,
  placeholder,
  error,
  testID,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  error: string | null;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View gap={6}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.$placeholder}
        maxLength={MAX_STEER_LENGTH}
        returnKeyType="done"
        accessibilityLabel={t("fuel:mealprintHome.anythingSpecificA11y")}
        testID={testID}
        style={{
          height: 46,
          borderRadius: 12,
          backgroundColor: color.$surface,
          borderWidth: 1,
          borderColor: error ? color.$errorLine : color.$border2,
          paddingHorizontal: 14,
          color: color.$text,
          fontSize: 14,
        }}
      />
      {error ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$errorText"
          testID={`${testID}-error`}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function SettingRow({
  title,
  sub,
  right,
  onPress,
  testID,
}: {
  title: string;
  sub: string;
  right: "edit" | "chevron";
  onPress: () => void;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${sub}`}
      testID={testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="$border"
      >
        <View flex={1} gap={2}>
          <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
            {title}
          </Text>
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {sub}
          </Text>
        </View>
        {right === "edit" ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            fontWeight="600"
            color="$primaryText"
          >
            {t("fuel:mealprintHome.edit")}
          </Text>
        ) : (
          <IconChevronR size={16} color={color.$text4} />
        )}
      </View>
    </Pressable>
  );
}

export function MealprintHomePresenter(p: MealprintHomeProps) {
  const { text: macroText } = useMacroColours();
  const { edge, wash } = usePalette();
  const t = useT();
  const testID = p.testID ?? "mealprint-home";
  const { meal, day } = p;
  const isMeal = p.tab === "meal";
  const cheat = meal?.occasion === "cheat_meal";
  const cta = isMeal
    ? cheat
      ? t("fuel:mealprintHome.showOptions")
      : t("fuel:mealprintHome.suggestMeal")
    : t("fuel:mealprintHome.planMyDay");
  const info = isMeal
    ? t("fuel:mealprintHome.infoMeal")
    : t("fuel:mealprintHome.infoDay");

  return (
    <MealprintPage
      testID={testID}
      title={t("fuel:mealprint.name")}
      onBack={p.onBack}
      backTestID={`${testID}-back`}
      action={
        <HeaderIconButton
          icon={IconSettings}
          label={t("fuel:mealprintHome.foodPreferences")}
          onPress={p.onPreferences}
          testID={`${testID}-preferences`}
        />
      }
      footer={
        <>
          {p.notice ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$warningText"
              textAlign="center"
              testID={`${testID}-notice`}
            >
              {p.notice}
            </Text>
          ) : null}
          <Hint center>{info}</Hint>
          <Btn
            variant="filled"
            tone={isMeal && cheat ? "ember" : "primary"}
            size="lg"
            full
            icon={<IconSparkles size={16} />}
            disabled={p.submitDisabled}
            onPress={p.onSubmit}
            testID={`${testID}-submit`}
          >
            {cta}
          </Btn>
        </>
      }
    >
      <MealprintTitle>{t("fuel:mealprintHome.title")}</MealprintTitle>
      <View marginTop={14}>
        <Seg
          options={[
            ["meal", t("fuel:mealprintHome.oneMeal")],
            ["day", t("fuel:mealprintHome.wholeDay")],
          ]}
          value={p.tab}
          onChange={p.onTab}
          label={t("fuel:mealprintHome.whatToPlan")}
          testID={`${testID}-tab`}
        />
      </View>

      {meal ? (
        <View testID={`${testID}-meal`}>
          <SectionEyebrow marginTop={26}>{meal.leftLabel}</SectionEyebrow>
          {meal.left ? (
            <>
              <HeroNumber
                value={fmtKcal(meal.left.kcal)}
                unit={t("fuel:mealprint.kcal")}
                testID={`${testID}-left-kcal`}
              />
              <StatStrip
                cells={macroCells(meal.left, macroText)}
                accessibilityLabel={t("fuel:mealprintHome.leftSpoken", {
                  label: meal.leftLabel,
                  protein: Math.round(meal.left.proteinG),
                  carbs: Math.round(meal.left.carbsG),
                  fat: Math.round(meal.left.fatG),
                })}
              />
            </>
          ) : (
            <Hint marginTop={6} testID={`${testID}-no-target`}>
              {t("fuel:mealprintHome.noLeft")}
            </Hint>
          )}

          <View marginTop={22} gap={10}>
            <SectionTitle>{t("fuel:mealprintHome.occasion")}</SectionTitle>
            <Seg
              options={[
                ["on_plan", t("fuel:mealprint.occasion.on_plan")],
                ["cheat_meal", t("fuel:mealprint.occasion.cheat_meal")],
              ]}
              value={meal.occasion === "cheat_meal" ? "cheat_meal" : "on_plan"}
              onChange={meal.onOccasion}
              label={t("fuel:mealprintHome.occasion")}
              testID={`${testID}-occasion`}
            />
            <Text fontFamily="$body" fontSize={13} color="$text3">
              {cheat
                ? t("fuel:mealprintHome.cheatHint")
                : t("fuel:mealprintHome.onPlanHint")}
            </Text>
          </View>

          {!cheat ? (
            <View marginTop={14} gap={10}>
              <SectionTitle>{t("fuel:mealprintHome.whatAfter")}</SectionTitle>
              <View
                flexDirection="row"
                flexWrap="wrap"
                gap={8}
                accessibilityRole="radiogroup"
                accessibilityLabel={t("fuel:mealprintHome.shapeGroup")}
              >
                {SHAPES.map((key) => (
                  <ChoiceChip
                    key={key}
                    label={t(`fuel:mealprint.shape.${key}`)}
                    selected={meal.shape === key}
                    onPress={() => meal.onShape(key)}
                    testID={`${testID}-shape-${key}`}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View marginTop={14} gap={10}>
            <SectionTitle optional>
              {t("fuel:mealprintHome.anythingSpecific")}
            </SectionTitle>
            <SteerInput
              value={p.steer}
              onChange={p.onSteer}
              placeholder={t("fuel:mealprintHome.steerMeal")}
              error={p.steerError}
              testID={`${testID}-steer`}
            />
          </View>
        </View>
      ) : null}
      {day ? (
        <View testID={`${testID}-day`}>
          <SectionEyebrow marginTop={26}>
            {t("fuel:mealprintHome.target")}
          </SectionEyebrow>
          {day.target ? (
            <>
              <HeroNumber
                value={fmtKcal(day.target.kcal)}
                unit={t("fuel:mealprint.kcal")}
                testID={`${testID}-target-kcal`}
              />
              <StatStrip cells={macroCells(day.target, macroText)} />
            </>
          ) : (
            <View
              marginTop={8}
              padding={14}
              gap={10}
              borderRadius={14}
              borderWidth={1}
              borderColor={edge("primary", 0.3)}
              backgroundColor={wash("primary", 0.06)}
              testID={`${testID}-no-target`}
            >
              <Text
                fontFamily="$body"
                fontSize={14}
                lineHeight={20}
                fontWeight="600"
                color="$text"
              >
                {t("fuel:mealprintHome.setTargetTitle")}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={13}
                lineHeight={18}
                color="$text2"
              >
                {t("fuel:mealprintHome.setTargetBody")}
              </Text>
              <Btn
                variant="soft"
                tone="primary"
                size="md"
                full
                onPress={day.onSetTarget}
                testID={`${testID}-set-target`}
              >
                {t("fuel:mealprintHome.setTarget")}
              </Btn>
            </View>
          )}
          <View marginTop={14}>
            <SettingRow
              title={t("fuel:mealprintHome.yourMeals")}
              sub={day.mealsText}
              right="edit"
              onPress={day.onEditMeals}
              testID={`${testID}-meals`}
            />
            <SettingRow
              title={t("fuel:mealprintHome.cooking")}
              sub={`${EFFORT_LEVEL_LABELS[day.effortLevel]} · ${t(`fuel:mealprint.effortBlurbInline.${day.effortLevel}`)}`}
              right="chevron"
              onPress={day.onOpenEffort}
              testID={`${testID}-effort`}
            />
            <SettingRow
              title={t("fuel:mealprintHome.foodPreferences")}
              sub={day.preferencesText ?? t("fuel:mealprintHome.notSetUp")}
              right="chevron"
              onPress={p.onPreferences}
              testID={`${testID}-prefs-row`}
            />
          </View>
          <View marginTop={14} gap={10}>
            <SectionTitle optional>
              {t("fuel:mealprintHome.anythingSpecific")}
            </SectionTitle>
            <SteerInput
              value={p.steer}
              onChange={p.onSteer}
              placeholder={t("fuel:mealprintHome.steerDay")}
              error={p.steerError}
              testID={`${testID}-steer`}
            />
          </View>
        </View>
      ) : null}

      {day ? (
        <BottomSheet
          visible={day.effortSheetOpen}
          onClose={day.onCloseEffort}
          height="content"
          testID={`${testID}-effort-sheet`}
        >
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("fuel:mealprintHome.cooking")}
          >
            <SheetTitle>{t("fuel:mealprintHome.cooking")}</SheetTitle>
            {EFFORT_LEVELS.map((level) => (
              <EffortRadio
                key={level}
                level={level}
                selected={day.effortLevel === level}
                onPress={() => day.onPickEffort(level)}
                testID={`${testID}-effort-${level}`}
              />
            ))}
          </View>
        </BottomSheet>
      ) : null}
    </MealprintPage>
  );
}

/** One How-much-cooking option (canvas `.radio`), shared with N25. */
export function EffortRadio({
  level,
  selected,
  onPress,
  testID,
}: {
  level: EffortLevel;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  // Re-renders when the language changes: the labels below are read in it.
  useT();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      testID={testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        borderBottomWidth={1}
        borderColor="$border"
      >
        <View
          width={22}
          height={22}
          borderRadius={9999}
          borderWidth={2}
          borderColor={selected ? "$primaryLine" : "$controlLine"}
          alignItems="center"
          justifyContent="center"
        >
          {selected ? (
            <View
              width={10}
              height={10}
              borderRadius={9999}
              backgroundColor="$primaryLine"
            />
          ) : null}
        </View>
        <View flex={1} gap={2}>
          <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
            {EFFORT_LEVEL_LABELS[level]}
          </Text>
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {EFFORT_LEVEL_BLURBS[level]}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

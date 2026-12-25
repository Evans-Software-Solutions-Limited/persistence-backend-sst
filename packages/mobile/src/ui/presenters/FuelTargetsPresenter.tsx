import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import type { FuelProfileField } from "@/ui/hooks/useFuelProfileEditor";
/**
 * <FuelTargetsPresenter> — the Fuel → Targets TDEE calculator (M9 PR3).
 * Ports `~/Downloads/handoff/design-source/screens/fuel-targets.jsx`: a
 * sticky live kcal/macro preview, a read-only profile strip, 5 activity
 * chips, a cut↔bulk goal slider, and a macro editor (the prototype's 5
 * preset chips: Recommended/High protein/Balanced/Low carb/Custom).
 *
 * Deliberate deviations from the literal prototype, each decided in the
 * spec, not ad hoc (see `specs/13-nutrition-tracking/design.md § Risks`,
 * `requirements.md` STORY-004):
 *  - the 3 macro sliders are fully independent (no auto-rebalance-on-drag);
 *    a split that doesn't sum to 100% shows a warning chip and blocks Save,
 *    rather than being silently corrected;
 *  - a CALORIE-MODE toggle (Calculator / Set my own, Brad-requested
 *    2026-07-02): manual mode swaps the profile/activity/goal calculator for
 *    a direct kcal input while the macro-split editor keeps working
 *    identically. Not in the prototype at all.
 *
 * Pure presenter — all bmr/tdee/kcal/macro math is computed by the container
 * via `nutrition.service`'s `computeFuelTargetsPreview` and passed down as
 * already-derived numbers; this file only formats them for display (the
 * `Math.round`/`toLocaleString` calls below are presentation, not business
 * logic — same convention as `WeeklyVolumePresenter`).
 *
 * Spec: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § Fuel Targets screen (PR 3)
 *       specs/13-nutrition-tracking/requirements.md STORY-004
 */

import { Pressable } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { LinearGradient } from "expo-linear-gradient";

import { Btn, Card, IconBtn, Pill } from "@/ui/components/foundation";
import { type Tone, useToneColours } from "@/ui/components/foundation/tones";
import { LinearSlider } from "@/ui/components/foundation/LinearSlider";
import {
  IconChevronR,
  IconDroplet,
  IconMinus,
  IconPlus,
  IconSparkles,
} from "@/ui/components/icons";
import { CoachAttribution } from "@/ui/components/composite";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { useT } from "@/ui/hooks/useT";
import {
  ACTIVITY_LEVELS,
  MANUAL_KCAL_MAX,
  MANUAL_KCAL_MIN,
  macroSplitSumsTo100,
  type ActivityLevel,
  type CalorieMode,
  type GoalLabel,
  type MacroPresetMode,
  type MacroSplit,
} from "@/domain/services/nutrition.service";
import type { ProfileGender } from "@/domain/models/profilePage";
import {
  cupsToLitres,
  displayLocale,
  fixedNumber,
  formatHeight,
  formatLitres,
  plainNumber,
  weightInUnit,
  type HeightUnit,
  type VolumeUnit,
  type WeightUnit,
} from "@/shared/utils";
import { fitWord } from "@/shared/utils/fitWord";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

export type FuelTargetsPresenterProps = {
  isLoadingInitial: boolean;
  isSaving: boolean;
  /** There is something to save: shows the Save bar. */
  hasChanges: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onSave: () => void;

  /** "Coach Bradley" style, when the current server target was set by a
   * trainer (`setByName` non-null). Null hides the banner. */
  trainerName: string | null;

  age: number | null;
  gender: ProfileGender | null;
  heightCm: number | null;
  weightKg: number | null;
  /** Display-unit preference for the profile-strip weight tile. Defaults to "kg". */
  weightUnit?: WeightUnit;
  /** Display-unit preference for the profile-strip height tile. Defaults to "cm". */
  heightUnit?: HeightUnit;
  onOpenProfile?: () => void;
  onEditProfileField?: (field: FuelProfileField) => void;
  profileEditor?: ReactNode;

  /** Calculator vs direct kcal entry — manual swaps the profile/activity/
   * goal sections for a single kcal input; macros work identically. */
  calorieMode: CalorieMode;
  onCalorieModeChange: (mode: CalorieMode) => void;
  /** Raw text of the manual kcal input (container-owned, clearable). */
  manualKcalText: string;
  onManualKcalTextChange: (text: string) => void;

  /** Null when the profile is incomplete (no bmr → no kcal to show), or
   * when the manual kcal is absent/out of range. */
  tdee: number | null;
  kcal: number | null;
  goalLabelInfo: GoalLabel;
  macroSplit: MacroSplit;
  macroGrams: { proteinG: number; carbsG: number; fatG: number } | null;

  activityId: ActivityLevel["id"];
  onActivityChange: (id: ActivityLevel["id"]) => void;

  goal: number;
  onGoalChange: (goal: number) => void;

  macroMode: MacroPresetMode;
  onMacroModeChange: (mode: MacroPresetMode) => void;
  onProteinPctChange: (pct: number) => void;
  onCarbsPctChange: (pct: number) => void;
  onFatPctChange: (pct: number) => void;

  /** Daily water goal in cups (STORY-004 AC 4.2) — the stored/wire grain,
   *  unchanged. */
  waterCups: number;
  onWaterCupsChange: (cups: number) => void;
  /** Preferred display unit for the water goal (device-QA #5/#7) — "l"
   *  (default) shows litres, "cups" shows the stored count directly
   *  (imperial). Display only; the +/- stepper still steps by 1 cup and
   *  `onWaterCupsChange` still receives cups. */
  volumeUnit?: VolumeUnit;

  // Mealprint (spec-26 AC 1.1) — the second entry point into food preferences.
  /** One-line summary of the saved preferences, or null when unknown/unset. */
  foodPreferencesSummary: string | null;
  /** Hidden once the Mealprint entitlement is no longer effective. */
  showFoodPreferences?: boolean;
  onOpenFoodPreferences: () => void;

  testID?: string;
};

export function FuelTargetsPresenter({
  isLoadingInitial,
  isSaving,
  hasChanges,
  errorMessage,
  onCancel,
  onSave,
  trainerName,
  age,
  gender,
  heightCm,
  weightKg,
  weightUnit = "kg",
  heightUnit = "cm",
  onOpenProfile,
  onEditProfileField,
  profileEditor,
  calorieMode,
  onCalorieModeChange,
  manualKcalText,
  onManualKcalTextChange,
  tdee,
  kcal,
  goalLabelInfo,
  macroSplit,
  macroGrams,
  activityId,
  onActivityChange,
  goal,
  onGoalChange,
  macroMode,
  onMacroModeChange,
  onProteinPctChange,
  onCarbsPctChange,
  onFatPctChange,
  waterCups,
  onWaterCupsChange,
  volumeUnit = "l",
  foodPreferencesSummary,
  showFoodPreferences = true,
  onOpenFoodPreferences,
  testID = "fuel-targets-screen",
}: FuelTargetsPresenterProps) {
  const { color, pick, wash } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const splitValid = macroSplitSumsTo100(macroSplit);
  const canSave = !isSaving && splitValid && kcal !== null;

  const shell = {
    template: "pushed",
    title: t("fuel:targets.title"),
    onBack: onCancel,
    backDisabled: isSaving,
    backTestID: "fuel-targets-back",
    testID,
  } as const;

  if (isLoadingInitial) {
    return (
      <ScreenShell {...shell}>
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell {...shell}>
      <StickyPreview
        kcal={kcal}
        tdee={tdee}
        goal={goal}
        goalLabelInfo={goalLabelInfo}
        macroSplit={macroSplit}
        macroGrams={macroGrams}
        manual={calorieMode === "manual"}
      />

      {/* The Save bar rides the keyboard: the calorie pad has no return key. */}
      <KeyboardAvoider style={{ flex: 1 }}>
        <KeyboardAwareScroll
          keyboardShouldPersistTaps="handled"
          bottomOffset={
            hasChanges ? clearFooter(73 + insets.bottom) : undefined
          }
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 14,
            paddingBottom: hasChanges ? 24 : 40 + insets.bottom,
            gap: 18,
          }}
          showsVerticalScrollIndicator={false}
        >
          {errorMessage ? (
            <View
              paddingHorizontal={14}
              paddingVertical={10}
              borderRadius={12}
              backgroundColor={pick(color.$errorDim, wash("error", 0.08))}
              borderWidth={1}
              borderColor="$errorLine"
              testID="fuel-targets-error"
            >
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$errorText"
                textAlign="center"
              >
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {trainerName ? (
            <CoachAttribution
              variant="banner"
              name={trainerName}
              testID="fuel-targets-trainer-banner"
            />
          ) : null}

          <CalorieModeToggle
            value={calorieMode}
            onChange={onCalorieModeChange}
          />

          {calorieMode === "manual" ? (
            <ManualKcalSection
              text={manualKcalText}
              kcal={kcal}
              onChange={onManualKcalTextChange}
            />
          ) : (
            <>
              <ProfileStrip
                age={age}
                gender={gender}
                heightCm={heightCm}
                weightKg={weightKg}
                weightUnit={weightUnit}
                heightUnit={heightUnit}
                onOpenProfile={onOpenProfile}
                onEditProfileField={onEditProfileField}
              />

              <ActivityChips value={activityId} onChange={onActivityChange} />

              <GoalSliderSection
                value={goal}
                onChange={onGoalChange}
                label={goalLabelInfo}
                kcal={kcal}
                tdee={tdee}
              />
            </>
          )}

          <MacroEditorSection
            mode={macroMode}
            onModeChange={onMacroModeChange}
            split={macroSplit}
            grams={macroGrams}
            splitValid={splitValid}
            onProteinPctChange={onProteinPctChange}
            onCarbsPctChange={onCarbsPctChange}
            onFatPctChange={onFatPctChange}
          />

          <WaterGoalSection
            cups={waterCups}
            onChange={onWaterCupsChange}
            volumeUnit={volumeUnit}
          />

          {showFoodPreferences ? (
            <FoodPreferencesRow
              summary={foodPreferencesSummary}
              onPress={onOpenFoodPreferences}
            />
          ) : null}
        </KeyboardAwareScroll>
        {hasChanges ? (
          <View
            paddingHorizontal={16}
            paddingTop={12}
            paddingBottom={insets.bottom + 12}
            backgroundColor="$bg"
            borderTopWidth={1}
            borderColor="$border"
            testID="fuel-targets-save-bar"
          >
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              onPress={onSave}
              disabled={!canSave}
              testID="fuel-targets-save"
            >
              {isSaving ? t("fuel:targets.saving") : t("fuel:targets.save")}
            </Btn>
          </View>
        ) : null}
      </KeyboardAvoider>
      {profileEditor}
    </ScreenShell>
  );
}

// ── Sticky preview ───────────────────────────────────────────────────────

function StickyPreview({
  kcal,
  tdee,
  goal,
  goalLabelInfo,
  macroSplit,
  macroGrams,
  manual,
}: {
  kcal: number | null;
  tdee: number | null;
  goal: number;
  goalLabelInfo: GoalLabel;
  macroSplit: MacroSplit;
  macroGrams: { proteinG: number; carbsG: number; fatG: number } | null;
  manual: boolean;
}) {
  const { color, pick } = usePalette();
  const styles = useStyles();
  const t = useT();
  const incomplete = kcal === null || macroGrams === null;
  const deltaKcal = incomplete ? null : Math.round(kcal! - (tdee ?? kcal!));
  const subLine = manual
    ? deltaKcal === null
      ? t("fuel:targets.preview.enterTarget")
      : t("fuel:targets.preview.ownTarget")
    : deltaKcal === null
      ? t("fuel:targets.preview.completeProfile")
      : `${deltaKcal >= 0 ? "+" : ""}${deltaKcal} kcal · TDEE ${Math.round(tdee ?? 0)}`;

  return (
    <LinearGradient
      colors={[pick(color.$goldGlow, color.$goldDim), color.$surface]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.previewContainer}
      testID="fuel-targets-preview"
    >
      <View
        flexDirection="row"
        alignItems="flex-end"
        justifyContent="space-between"
        gap={12}
        marginBottom={12}
      >
        <View flexShrink={1}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
            marginBottom={4}
          >
            {t("fuel:targets.preview.daily")}
          </Text>
          <View flexDirection="row" alignItems="baseline" gap={6}>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={32}
              letterSpacing={-1}
              color="$text"
              testID="fuel-targets-kcal"
            >
              {kcal === null ? "—" : kcal.toLocaleString(displayLocale())}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$text3"
              fontWeight="600"
            >
              {t("fuel:diary.unit.kcal")}
            </Text>
          </View>
        </View>
        <View alignItems="flex-end" flexShrink={0}>
          {manual ? (
            <Pill tone="gold" size="xs" testID="fuel-targets-manual-pill">
              {t("fuel:targets.preview.manual")}
            </Pill>
          ) : (
            <Pill tone={goalLabelInfo.tone as Tone} size="xs">
              {goalLabelInfo.name.toUpperCase()}
            </Pill>
          )}
          <Text fontFamily="$body" fontSize={10.5} color="$text3" marginTop={4}>
            {subLine}
          </Text>
        </View>
      </View>

      {!incomplete && (
        <>
          <View
            flexDirection="row"
            height={26}
            borderRadius={7}
            overflow="hidden"
            borderWidth={1}
            borderColor="$border"
            marginBottom={6}
          >
            <MacroBarSegment
              pct={macroSplit.proteinPct}
              backgroundColor={color.$primary}
              label={t("fuel:macro.proteinLetter")}
            />
            <MacroBarSegment
              pct={macroSplit.carbsPct}
              backgroundColor={color.$gold}
              label={t("fuel:macro.carbsLetter")}
            />
            <MacroBarSegment
              pct={macroSplit.fatPct}
              backgroundColor={color.$ember}
              label={t("fuel:macro.fatLetter")}
            />
          </View>
          <View flexDirection="row" justifyContent="space-between">
            <MacroBarLabel
              color={color.$primaryLine}
              label={t("fuel:macro.protein")}
              grams={macroGrams!.proteinG}
            />
            <MacroBarLabel
              color={color.$goldLine}
              label={t("fuel:diary.summary.carbs")}
              grams={macroGrams!.carbsG}
            />
            <MacroBarLabel
              color={color.$emberLine}
              label={t("fuel:macro.fat")}
              grams={macroGrams!.fatG}
            />
          </View>
        </>
      )}
    </LinearGradient>
  );
}

function MacroBarSegment({
  pct,
  backgroundColor,
  label,
}: {
  pct: number;
  backgroundColor: string;
  label: string;
}) {
  return (
    <View
      flex={Math.max(pct, 0.001)}
      backgroundColor={backgroundColor}
      alignItems="center"
      justifyContent="center"
    >
      <Text fontFamily="$display" fontSize={10.5} fontWeight="700" color="$ink">
        {label}
      </Text>
    </View>
  );
}

function MacroBarLabel({
  color: dotColor,
  label,
  grams,
}: {
  color: string;
  label: string;
  grams: number;
}) {
  const t = useT();
  return (
    <View flexDirection="row" alignItems="center" gap={5}>
      <View
        width={6}
        height={6}
        borderRadius={1.5}
        style={{ backgroundColor: dotColor }}
      />
      <Text
        fontFamily="$display"
        fontSize={9}
        fontWeight="600"
        letterSpacing={0.5}
        textTransform="uppercase"
        color="$text3"
      >
        {label}
      </Text>
      <Text fontFamily="$body" fontSize={11} fontWeight="600" color="$text2">
        {t("fuel:unit.grams", { number: grams })}
      </Text>
    </View>
  );
}

// ── Profile strip ─────────────────────────────────────────────────────────

function ProfileStrip({
  age,
  gender,
  heightCm,
  weightKg,
  weightUnit,
  heightUnit,
  onOpenProfile,
  onEditProfileField,
}: {
  age: number | null;
  gender: ProfileGender | null;
  heightCm: number | null;
  weightKg: number | null;
  weightUnit: WeightUnit;
  heightUnit: HeightUnit;
  onOpenProfile?: () => void;
  onEditProfileField?: (field: FuelProfileField) => void;
}) {
  const t = useT();
  const genderLabel = gender ? t(`fuel:profile.sexShort.${gender}`) : "—";

  return (
    <View>
      <View
        flexDirection="row"
        alignItems="flex-end"
        justifyContent="space-between"
        marginBottom={8}
      >
        <Text
          fontFamily="$display"
          fontSize={10.5}
          fontWeight="600"
          letterSpacing={1.7}
          textTransform="uppercase"
          color="$text3"
        >
          {t("fuel:targets.profile.heading")}
        </Text>
        {/*
          Omitted when there is nowhere safe to send them. The onboarding
          mount of this editor has no route into `(app)` that would not
          unmount the journey and discard the habit draft.
        */}
        {onOpenProfile ? (
          <Pressable
            onPress={onOpenProfile}
            testID="fuel-targets-open-profile"
            accessibilityRole="button"
            accessibilityLabel={t("fuel:targets.profile.updateLabel")}
          >
            <Text fontFamily="$body" fontSize={11} color="$text3">
              {t("fuel:targets.profile.updateInSettings")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Card pad={0} radius={12} style={{ overflow: "hidden" }}>
        <View flexDirection="row">
          <StripField
            field="age"
            value={age === null ? "—" : String(age)}
            required={age === null}
            onPress={
              onEditProfileField ? () => onEditProfileField("age") : undefined
            }
          />
          <StripField
            field="sex"
            value={genderLabel}
            border
            required={gender === null}
            onPress={
              onEditProfileField
                ? () => onEditProfileField("gender")
                : undefined
            }
          />
          <StripField
            required={heightCm === null}
            onPress={
              onEditProfileField
                ? () => onEditProfileField("height")
                : undefined
            }
            field="height"
            value={
              heightCm === null
                ? "—"
                : heightUnit === "ftin"
                  ? formatHeight(heightCm, "ftin")
                  : `${Math.round(heightCm)}`
            }
            unit={heightUnit === "ftin" ? undefined : "cm"}
            border
          />
          <StripField
            required={weightKg === null}
            onPress={
              onEditProfileField
                ? () => onEditProfileField("weight")
                : undefined
            }
            field="weight"
            value={
              weightKg === null
                ? "—"
                : fixedNumber(weightInUnit(weightKg, weightUnit), 1)
            }
            unit={weightUnit}
            border
          />
        </View>
      </Card>
      <Text fontFamily="$body" fontSize={12} color="$text3" marginTop={8}>
        {age === null ||
        gender === null ||
        heightCm === null ||
        weightKg === null
          ? t("fuel:targets.profile.required")
          : t("fuel:targets.profile.tapTile")}
      </Text>
    </View>
  );
}

function StripField({
  field,
  value,
  unit,
  border,
  required,
  onPress,
}: {
  field: "age" | "sex" | "height" | "weight";
  value: string;
  unit?: string;
  border?: boolean;
  required?: boolean;
  onPress?: () => void;
}) {
  const t = useT();
  const name = t(`fuel:profile.name.${field}`);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={
        required
          ? t("fuel:profile.tile.addRequired", { field: name })
          : t("fuel:profile.tile.edit", { field: name })
      }
      testID={`fuel-targets-edit-${field}`}
      style={{ flex: 1 }}
    >
      <View
        paddingVertical={10}
        paddingHorizontal={8}
        borderLeftWidth={border ? 1 : 0}
        borderLeftColor="$border"
      >
        <Text
          fontFamily="$display"
          fontSize={9}
          fontWeight="600"
          letterSpacing={0.5}
          textTransform="uppercase"
          color="$text3"
          marginBottom={3}
          {...fitWord(t(`fuel:profile.strip.${field}`))}
        >
          {t(`fuel:profile.strip.${field}`)}
        </Text>
        <View flexDirection="row" alignItems="baseline" gap={2}>
          <Text
            fontFamily="$body"
            fontSize={16}
            fontWeight="600"
            letterSpacing={-0.4}
            color="$text"
          >
            {value}
          </Text>
          {unit ? (
            <Text fontFamily="$body" fontSize={10} color="$text3">
              {unit}
            </Text>
          ) : null}
        </View>
        <Text fontFamily="$body" fontSize={10} color="$text3" marginTop={4}>
          {required
            ? t("fuel:profile.tile.requiredShort")
            : t("fuel:profile.tile.editShort")}
        </Text>
      </View>
    </Pressable>
  );
}

// ── Activity chips ────────────────────────────────────────────────────────

function ActivityChips({
  value,
  onChange,
}: {
  value: ActivityLevel["id"];
  onChange: (id: ActivityLevel["id"]) => void;
}) {
  const t = useT();
  const current = ACTIVITY_LEVELS.find((a) => a.id === value);
  return (
    <View>
      <SectionHead
        title={t("fuel:targets.activityHead.title")}
        sub={t("fuel:targets.activityHead.sub")}
      />
      <View flexDirection="row" gap={5}>
        {ACTIVITY_LEVELS.map((a) => {
          const selected = a.id === value;
          return (
            <Pressable
              key={a.id}
              onPress={() => onChange(a.id)}
              testID={`fuel-targets-activity-${a.id}`}
              style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.8 : 1 })}
            >
              <View
                paddingVertical={10}
                paddingHorizontal={4}
                borderRadius={10}
                backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
                borderWidth={1}
                borderColor={selected ? "$primaryLine" : "$border"}
                alignItems="center"
                gap={3}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={11.5}
                  color={selected ? "$primaryText" : "$text2"}
                >
                  {a.label}
                </Text>
                <Text
                  fontFamily="$body"
                  fontSize={9}
                  color={selected ? "$primaryText" : "$text3"}
                >
                  ×{plainNumber(a.mult)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text
        fontFamily="$body"
        fontSize={11}
        color="$text3"
        marginTop={6}
        paddingHorizontal={4}
      >
        {t("fuel:targets.activityHead.adjust", { sub: current?.sub ?? "" })}
      </Text>
    </View>
  );
}

// ── Goal slider ───────────────────────────────────────────────────────────

function GoalSliderSection({
  value,
  onChange,
  label,
  kcal,
  tdee,
}: {
  value: number;
  onChange: (goal: number) => void;
  label: GoalLabel;
  kcal: number | null;
  tdee: number | null;
}) {
  const tones = useToneColours();
  const { color } = usePalette();
  const t = useT();
  return (
    <View>
      <View
        flexDirection="row"
        alignItems="flex-end"
        justifyContent="space-between"
        marginBottom={10}
      >
        <View>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
          >
            {t("fuel:targets.slider.heading")}
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={20}
            color="$text"
          >
            {label.name}
          </Text>
          <Text fontFamily="$body" fontSize={11.5} color="$text3" marginTop={2}>
            {label.sub}
          </Text>
        </View>
      </View>

      <LinearSlider
        min={-1}
        max={1}
        step={0.05}
        value={value}
        onValueChange={onChange}
        height={24}
        thumbSize={22}
        thumbBorderWidth={3}
        thumbBorderColor={tones[label.tone as Tone].line}
        glow
        testID="fuel-targets-goal-slider"
        accessibilityLabel={t("fuel:targets.slider.label")}
        trackBackground={
          <LinearGradient
            colors={[
              color.$ember,
              color.$primary,
              color.$success,
              color.$gold,
              color.$gold7,
            ]}
            locations={[0, 0.35, 0.5, 0.65, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              height: 6,
              top: 9,
              borderRadius: 3,
              opacity: 0.85,
            }}
          />
        }
      />
      <View flexDirection="row" justifyContent="space-between" marginTop={6}>
        <Text
          fontFamily="$display"
          fontSize={9}
          fontWeight="600"
          letterSpacing={0.5}
          color="$emberText"
        >
          {t("fuel:targets.slider.cut")}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={9}
          fontWeight="600"
          letterSpacing={0.5}
          color="$successText"
        >
          {t("fuel:targets.slider.maintain")}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={9}
          fontWeight="600"
          letterSpacing={0.5}
          color="$goldText"
        >
          {t("fuel:targets.slider.bulk")}
        </Text>
      </View>
    </View>
  );
}

// ── Macro editor ──────────────────────────────────────────────────────────

const PRESET_CHIPS = [
  { id: "recommended", labelKey: "fuel:targets.preset.recommended" },
  { id: "high_protein", labelKey: "fuel:targets.preset.highProtein" },
  { id: "balanced", labelKey: "fuel:targets.preset.balanced" },
  { id: "low_carb", labelKey: "fuel:targets.preset.lowCarb" },
  { id: "custom", labelKey: "fuel:targets.preset.custom" },
] as const;

function MacroEditorSection({
  mode,
  onModeChange,
  split,
  grams,
  splitValid,
  onProteinPctChange,
  onCarbsPctChange,
  onFatPctChange,
}: {
  mode: MacroPresetMode;
  onModeChange: (mode: MacroPresetMode) => void;
  split: MacroSplit;
  grams: { proteinG: number; carbsG: number; fatG: number } | null;
  splitValid: boolean;
  onProteinPctChange: (pct: number) => void;
  onCarbsPctChange: (pct: number) => void;
  onFatPctChange: (pct: number) => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const disabled = mode !== "custom";
  return (
    <View>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        marginBottom={10}
      >
        <SectionHead
          title={t("fuel:targets.macros.title")}
          sub={t("fuel:targets.macros.sub")}
        />
        {!splitValid ? (
          <Pill tone="error" size="xs" testID="fuel-targets-split-warning">
            ≠ 100%
          </Pill>
        ) : null}
      </View>

      <View flexDirection="row" gap={5} marginBottom={12} flexWrap="wrap">
        {PRESET_CHIPS.map((chip) => {
          const selected = chip.id === mode;
          return (
            <Pressable
              key={chip.id}
              onPress={() => onModeChange(chip.id)}
              testID={`fuel-targets-macro-mode-${chip.id}`}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              <View
                height={30}
                paddingHorizontal={12}
                borderRadius={999}
                alignItems="center"
                justifyContent="center"
                backgroundColor={selected ? "$primary" : "$cardRaised"}
                borderWidth={1}
                borderColor={selected ? "$primaryLine" : "$border"}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={11.5}
                  color={selected ? "$primaryInk" : "$text2"}
                >
                  {t(chip.labelKey)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Card pad={14} radius={12} testID="fuel-targets-macro-sliders">
        <MacroSliderRow
          label={t("fuel:macro.protein")}
          color={color.$primaryLine}
          value={split.proteinPct}
          grams={grams?.proteinG ?? 0}
          kcalPerG={4}
          disabled={disabled}
          onChange={onProteinPctChange}
          testID="fuel-targets-protein-slider"
        />
        <View borderTopWidth={1} borderTopColor="$border" marginVertical={10} />
        <MacroSliderRow
          label={t("fuel:macro.carbs")}
          color={color.$goldLine}
          value={split.carbsPct}
          grams={grams?.carbsG ?? 0}
          kcalPerG={4}
          disabled={disabled}
          onChange={onCarbsPctChange}
          testID="fuel-targets-carbs-slider"
        />
        <View borderTopWidth={1} borderTopColor="$border" marginVertical={10} />
        <MacroSliderRow
          label={t("fuel:macro.fat")}
          color={color.$emberLine}
          value={split.fatPct}
          grams={grams?.fatG ?? 0}
          kcalPerG={9}
          disabled={disabled}
          onChange={onFatPctChange}
          testID="fuel-targets-fat-slider"
        />
      </Card>
    </View>
  );
}

function MacroSliderRow({
  label,
  color: rowColor,
  value,
  grams,
  kcalPerG,
  disabled,
  onChange,
  testID,
}: {
  label: string;
  color: string;
  value: number;
  grams: number;
  kcalPerG: number;
  disabled: boolean;
  onChange: (pct: number) => void;
  testID: string;
}) {
  const t = useT();
  return (
    <View style={{ opacity: disabled ? 0.85 : 1 }}>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        marginBottom={8}
      >
        <View flexDirection="row" alignItems="center" gap={8}>
          <View
            width={8}
            height={8}
            borderRadius={2}
            style={{ backgroundColor: rowColor }}
          />
          <Text fontFamily="$body" fontSize={13} fontWeight="600" color="$text">
            {label}
          </Text>
        </View>
        <View flexDirection="row" alignItems="baseline" gap={5}>
          <Text fontFamily="$body" fontSize={14} fontWeight="600" color="$text">
            {value}
            <Text fontSize={9} color="$text3">
              %
            </Text>
          </Text>
          <Text fontFamily="$body" fontSize={11} color="$text2">
            {grams}
            <Text color="$text3">{t("fuel:diary.unit.g")}</Text>
          </Text>
          <Text fontFamily="$body" fontSize={10} color="$text3">
            {grams * kcalPerG}
            {` ${t("fuel:diary.unit.kcal")}`}
          </Text>
        </View>
      </View>
      <LinearSlider
        min={0}
        max={100}
        step={1}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        height={20}
        trackHeight={4}
        fillColor={rowColor}
        thumbSize={16}
        thumbBorderWidth={2}
        thumbBorderColor={rowColor}
        testID={testID}
        accessibilityLabel={t("fuel:targets.macros.percentage", {
          macro: label,
        })}
      />
    </View>
  );
}

// ── Water goal ────────────────────────────────────────────────────────────
// STORY-004 AC 4.2 — not in the design-source prototype (`fuel-targets.jsx`
// has no water field at all), but required by the spec/smoke-test and by
// `SetTargetsInput.waterCups` (a mandatory field on save). A minimal cups
// stepper consistent with the app's existing droplet iconography.
//
// Device-QA #5/#7 (2026-07-22): DISPLAYS in the user's preferred volume unit
// (default litres; imperial shows cups, matching the pre-fix behaviour). The
// +/- stepper always steps by exactly 1 CUP and `onChange` always receives
// cups — `waterCups`/`SetTargetsInput.waterCups` never changes shape; only
// the rendered label converts.

const MIN_WATER_CUPS = 1;
const MAX_WATER_CUPS = 20;

function WaterGoalSection({
  cups,
  onChange,
  volumeUnit = "l",
}: {
  cups: number;
  onChange: (cups: number) => void;
  volumeUnit?: VolumeUnit;
}) {
  const { color } = usePalette();
  const t = useT();
  const isCups = volumeUnit === "cups";
  const displayText = isCups
    ? t("fuel:targets.water.cups", { count: cups })
    : t("fuel:targets.water.litres", {
        number: formatLitres(cupsToLitres(cups)),
      });
  return (
    <View>
      <SectionHead
        title={t("fuel:targets.water.title")}
        sub={
          isCups
            ? t("fuel:targets.water.cupsPerDay")
            : t("fuel:targets.water.litresPerDay")
        }
      />
      <Card pad={14} radius={12}>
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
        >
          <View flexDirection="row" alignItems="center" gap={8}>
            <IconDroplet size={18} color={color.$primaryText} />
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={18}
              color="$text"
              testID="fuel-targets-water-cups"
            >
              {displayText}
            </Text>
          </View>
          <View flexDirection="row" alignItems="center" gap={10}>
            <IconBtn
              icon={<IconMinus size={14} />}
              tone="neutral"
              size={32}
              disabled={cups <= MIN_WATER_CUPS}
              onPress={() => onChange(Math.max(MIN_WATER_CUPS, cups - 1))}
              accessibilityLabel={t("fuel:targets.water.decrease")}
              testID="fuel-targets-water-minus"
            />
            <IconBtn
              icon={<IconPlus size={14} />}
              tone="neutral"
              size={32}
              disabled={cups >= MAX_WATER_CUPS}
              onPress={() => onChange(Math.min(MAX_WATER_CUPS, cups + 1))}
              accessibilityLabel={t("fuel:targets.water.increase")}
              testID="fuel-targets-water-plus"
            />
          </View>
        </View>
      </Card>
    </View>
  );
}

// ── Shared ────────────────────────────────────────────────────────────────

// ── Calorie mode toggle + manual kcal input ─────────────────────────────────

const CALORIE_MODES = [
  {
    id: "calculated",
    labelKey: "fuel:targets.mode.calculator",
    subKey: "fuel:targets.mode.calculatorSub",
  },
  {
    id: "manual",
    labelKey: "fuel:targets.mode.manual",
    subKey: "fuel:targets.mode.manualSub",
  },
] as const;

function CalorieModeToggle({
  value,
  onChange,
}: {
  value: CalorieMode;
  onChange: (mode: CalorieMode) => void;
}) {
  const t = useT();
  return (
    <View flexDirection="row" gap={5}>
      {CALORIE_MODES.map((m) => {
        const selected = m.id === value;
        return (
          <Pressable
            key={m.id}
            onPress={() => onChange(m.id)}
            testID={`fuel-targets-calorie-mode-${m.id}`}
            style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.8 : 1 })}
          >
            <View
              paddingVertical={10}
              paddingHorizontal={4}
              borderRadius={10}
              backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
              borderWidth={1}
              borderColor={selected ? "$primaryLine" : "$border"}
              alignItems="center"
              gap={3}
            >
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={11.5}
                color={selected ? "$primaryText" : "$text2"}
              >
                {t(m.labelKey)}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={9}
                color={selected ? "$primaryText" : "$text3"}
              >
                {t(m.subKey)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function ManualKcalSection({
  text,
  kcal,
  onChange,
}: {
  text: string;
  /** The container's validated preview kcal — null while absent/out of range. */
  kcal: number | null;
  onChange: (text: string) => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const outOfRange = text.trim() !== "" && kcal === null;
  return (
    <View>
      <SectionHead
        title={t("fuel:targets.manual.title")}
        sub={t("fuel:targets.manual.sub")}
      />
      <Card pad={16} radius={12} style={{ marginTop: 10 }}>
        <View
          flexDirection="row"
          alignItems="baseline"
          justifyContent="center"
          gap={6}
        >
          <TextInput
            value={text}
            onChangeText={onChange}
            inputMode="numeric"
            placeholder="—"
            placeholderTextColor={color.$text3}
            accessibilityLabel={t("fuel:targets.manual.input")}
            testID="fuel-targets-manual-kcal-input"
            style={{
              minWidth: 120,
              textAlign: "right",
              color: color.$text,
              fontFamily: "Geist Mono",
              fontWeight: "600",
              fontSize: 40,
              letterSpacing: -1.5,
              padding: 0,
            }}
          />
          <Text fontFamily="$mono" color="$text3" fontSize={15}>
            {t("fuel:diary.unit.kcal")}
          </Text>
        </View>
      </Card>
      {outOfRange ? (
        <Text
          fontFamily="$body"
          fontSize={11.5}
          color="$errorText"
          marginTop={6}
          paddingHorizontal={4}
          testID="fuel-targets-manual-kcal-warning"
        >
          {t("fuel:targets.manual.range", {
            min: MANUAL_KCAL_MIN.toLocaleString(displayLocale()),
            max: MANUAL_KCAL_MAX.toLocaleString(displayLocale()),
          })}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The Mealprint "Food preferences" row (spec-26 AC 1.1, second entry point).
 *
 * The container hides this row after effective Mealprint entitlement loss. The
 * preferences remain retained for restoration on resubscription; account export
 * is the separate data-rights path.
 *
 * It lives at the BOTTOM, after the numeric targets. Targets are what this screen
 * is for; food preferences are an adjacent setting that happens to share the
 * surface.
 */
function FoodPreferencesRow({
  summary,
  onPress,
}: {
  /** Container-derived one-liner, or null while unknown on this device. */
  summary: string | null;
  onPress: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View>
      <SectionHead
        title={t("fuel:targets.preferences.title")}
        sub={t("fuel:targets.preferences.sub")}
      />
      <Pressable
        onPress={onPress}
        testID="fuel-targets-open-food-preferences"
        accessibilityRole="button"
        accessibilityLabel={t("fuel:targets.preferences.edit")}
        style={{ marginTop: 10 }}
      >
        <Card pad={14} radius={12}>
          <View flexDirection="row" alignItems="center" gap={12}>
            {/* A gold glyph chip, matching the Mealprint entry card on Fuel —
                these are the feature's two doors and they should look related. */}
            <View
              width={38}
              height={38}
              borderRadius={11}
              backgroundColor="$goldDim"
              alignItems="center"
              justifyContent="center"
              flexShrink={0}
            >
              <IconSparkles size={17} color={color.$goldText} />
            </View>
            <View flex={1} gap={3}>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                color="$text"
              >
                {t("fuel:safety.dietAllergensDislikes")}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
                testID="fuel-targets-food-preferences-summary"
              >
                {summary ?? t("fuel:targets.preferences.notSet")}
              </Text>
            </View>
            <IconChevronR size={16} color={color.$text3} />
          </View>
        </Card>
      </Pressable>
    </View>
  );
}

function SectionHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <View flexDirection="row" alignItems="baseline" gap={8}>
      <Text fontFamily="$display" fontWeight="700" fontSize={16} color="$text">
        {title}
      </Text>
      {sub ? (
        <Text fontFamily="$body" fontSize={11.5} color="$text3">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  previewContainer: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: color.$border,
  },
}));

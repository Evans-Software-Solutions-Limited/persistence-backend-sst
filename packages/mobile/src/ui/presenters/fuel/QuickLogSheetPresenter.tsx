import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { IconCamera, IconCheck } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { GEIST_MONO_FAMILY } from "@/ui/theme/fonts";
import type { FoodMacros } from "@/domain/services/foodView.service";
import { QUICK_LOG_NAME_MAX } from "@/domain/services/userMeals.service";
import { MACRO_HEX } from "./FuelLogSummaryPresenter";
import { MacroRing } from "./FoodViewPresenter";
import { MealPickerPresenter, type MealChoice } from "../MealPickerPresenter";

/**
 * <QuickLogSheetPresenter> — canvas N2e "Quick log" (PER-132, PER-176): the
 * same view as any food, typed. Title with the camera and ✓ buttons, the
 * "Meal" field (the shared Your meals picker, PER-174) and Calories at the
 * top, then Name / Protein / Carbs / Fat (Brad, Dec 2026: "meal and then
 * calories at the top, then everything else underneath"), the 84px calorie
 * ring with C/F/P
 * shares, then "Log 450 kcal to Meal 4". Calories are required; the name and
 * macros are optional. When the macros add up to a different total, it says
 * so and logs the calories typed.
 *
 * The camera reads a nutrition label (N2d): the line under the title then
 * reads "Read from your photo · check the numbers" and an Amount row shows
 * what the label was for. While the photo is being read (`reading`) a
 * spinner card covers the form, the fields and Log are disabled and the
 * sheet can't be dismissed, so the result has somewhere to land.
 *
 * Pure: the container owns the form, the photo and the log.
 */

export type QuickLogField = "name" | "kcal" | "protein" | "carbs" | "fat";

/** The line under the title: the camera hint, progress, result or error. */
export type QuickLogLabelLine = {
  text: string;
  tone: "muted" | "accent" | "warning";
};

export type QuickLogSheetProps = {
  visible: boolean;
  onClose: () => void;
  values: Record<QuickLogField, string>;
  onChange: (field: QuickLogField, value: string) => void;
  meals: readonly MealChoice[];
  selectedMealKey: string;
  onSelectMeal: (key: string) => void;
  /** "Your macros add up to 640 kcal. We'll log the 450 you typed." or null. */
  warning: string | null;
  /** Kcal shown on the button, "" until typed. */
  kcalLabel: string;
  mealLabel: string;
  /** What the ring shows: the calories typed and the macros' grams. */
  ring: FoodMacros;
  canLog: boolean;
  onLog: () => void;
  labelLine: QuickLogLabelLine;
  /** "1 pack (240 g)" after a label photo; null hides the Amount row. */
  amountLabel: string | null;
  onCamera: () => void;
  /** Offline, or a label is being read. */
  cameraDisabled: boolean;
  /** The AI is reading a label photo: block the form and dismissal. */
  reading?: boolean;
  testID?: string;
};

/** Under the Meal field: Calories first, then the optional rest. */
const ROWS = [
  { field: "kcal", textKey: "fuel:macro.calories", unit: "kcal" },
  { field: "name", textKey: "fuel:quickLog.name", unit: "" },
  { field: "protein", textKey: "fuel:macro.protein", unit: "g" },
  { field: "carbs", textKey: "fuel:macro.carbs", unit: "g" },
  { field: "fat", textKey: "fuel:macro.fat", unit: "g" },
] as const;

const CYAN = MACRO_HEX.carbs;
const FIELD_BORDER = "rgba(255,255,255,0.08)";
const ROW_BORDER = "rgba(255,255,255,0.06)";

const LINE_COLOUR: Record<QuickLogLabelLine["tone"], string> = {
  muted: "$text3",
  accent: CYAN,
  warning: "$gold",
};

const LINE_ICON: Record<QuickLogLabelLine["tone"], string> = {
  muted: color.$text3,
  accent: CYAN,
  warning: color.$gold,
};

function RoundButton({
  label,
  disabled,
  onPress,
  testID,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => ({
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        backgroundColor="rgba(255,255,255,0.06)"
        borderWidth={1}
        borderColor={FIELD_BORDER}
        alignItems="center"
        justifyContent="center"
      >
        {children}
      </View>
    </Pressable>
  );
}

function FieldRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      paddingVertical={10}
      borderBottomWidth={1}
      borderColor={ROW_BORDER}
    >
      <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
        {label}
      </Text>
      {children}
    </View>
  );
}

export function QuickLogSheetPresenter({
  visible,
  onClose,
  values,
  onChange,
  meals,
  selectedMealKey,
  onSelectMeal,
  warning,
  kcalLabel,
  mealLabel,
  ring,
  canLog,
  onLog,
  labelLine,
  amountLabel,
  onCamera,
  cameraDisabled,
  reading = false,
  testID = "quick-log-sheet",
}: QuickLogSheetProps) {
  const t = useT();
  const logDisabled = !canLog || reading;
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height="tall"
      dismissible={!reading}
      testID={testID}
      footer={
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          disabled={logDisabled}
          onPress={onLog}
          icon={<IconCheck size={16} strokeWidth={2.5} />}
          testID={`${testID}-log`}
        >
          {kcalLabel
            ? t("fuel:quickLog.logKcal", { kcal: kcalLabel, meal: mealLabel })
            : t("fuel:quickLog.logTo", { meal: mealLabel })}
        </Btn>
      }
    >
      <View gap={14}>
        <View
          flexDirection="row"
          justifyContent="space-between"
          alignItems="flex-start"
          gap={12}
        >
          <View flex={1}>
            <Text
              fontFamily="$body"
              fontSize={24}
              lineHeight={30}
              fontWeight="700"
              color="$text"
              accessibilityRole="header"
            >
              {t("fuel:quickLog.title")}
            </Text>
            <View flexDirection="row" alignItems="center" gap={6} marginTop={6}>
              <IconCamera size={14} color={LINE_ICON[labelLine.tone]} />
              <Text
                flexShrink={1}
                fontFamily="$body"
                fontSize={12}
                lineHeight={16}
                fontWeight="500"
                color={LINE_COLOUR[labelLine.tone]}
                accessibilityLiveRegion="polite"
                testID={`${testID}-label-line`}
              >
                {labelLine.text}
              </Text>
            </View>
          </View>
          <View flexDirection="row" gap={8}>
            <RoundButton
              label={t("fuel:quickLog.fromPhoto")}
              disabled={cameraDisabled}
              onPress={onCamera}
              testID={`${testID}-camera`}
            >
              <IconCamera size={20} color={CYAN} />
            </RoundButton>
            <RoundButton
              label={t("fuel:food.logIt")}
              disabled={logDisabled}
              onPress={onLog}
              testID={`${testID}-confirm`}
            >
              <IconCheck size={20} color={CYAN} />
            </RoundButton>
          </View>
        </View>

        <View>
          <View borderBottomWidth={1} borderColor={ROW_BORDER}>
            <MealPickerPresenter
              meals={meals}
              value={selectedMealKey}
              onChange={onSelectMeal}
              testID={`${testID}-meal`}
            />
          </View>
          {ROWS.map(({ field, textKey, unit }) => {
            const isName = field === "name";
            const label = t(textKey);
            return (
              <View key={field}>
                <FieldRow label={label}>
                  <View
                    height={40}
                    minWidth={isName ? 190 : 120}
                    maxWidth={isName ? 230 : undefined}
                    paddingHorizontal={14}
                    borderRadius={12}
                    backgroundColor="$surface2"
                    borderWidth={1}
                    borderColor={FIELD_BORDER}
                    flexDirection="row"
                    alignItems="center"
                    justifyContent={isName ? "flex-start" : "flex-end"}
                    gap={4}
                  >
                    <TextInput
                      value={values[field]}
                      onChangeText={(v) => onChange(field, v)}
                      editable={!reading}
                      keyboardType={isName ? "default" : "decimal-pad"}
                      placeholder={isName ? t("fuel:quickLog.optional") : "0"}
                      placeholderTextColor="#8A8A98"
                      maxLength={isName ? QUICK_LOG_NAME_MAX : 7}
                      accessibilityLabel={
                        unit
                          ? t("fuel:quickLog.fieldLabel", { label, unit })
                          : label
                      }
                      testID={`${testID}-${field}`}
                      style={{
                        flex: isName ? 1 : undefined,
                        width: isName ? undefined : 64,
                        padding: 0,
                        color: "#F4F4F8",
                        fontSize: 15,
                        fontWeight: isName ? "600" : "700",
                        fontFamily: isName ? undefined : GEIST_MONO_FAMILY,
                        textAlign: isName ? "left" : "right",
                      }}
                    />
                    {unit ? (
                      <Text
                        fontFamily="$body"
                        fontSize={12}
                        fontWeight="500"
                        color="$text3"
                      >
                        {unit}
                      </Text>
                    ) : null}
                  </View>
                </FieldRow>
                {isName && amountLabel ? (
                  <FieldRow label={t("fuel:quickLog.amount")}>
                    <View
                      height={40}
                      minWidth={120}
                      paddingHorizontal={14}
                      borderRadius={12}
                      backgroundColor="$surface2"
                      borderWidth={1}
                      borderColor={FIELD_BORDER}
                      alignItems="flex-end"
                      justifyContent="center"
                    >
                      <Text
                        fontFamily="$body"
                        fontSize={15}
                        fontWeight="600"
                        color="$text"
                        testID={`${testID}-amount`}
                      >
                        {amountLabel}
                      </Text>
                    </View>
                  </FieldRow>
                ) : null}
              </View>
            );
          })}
          {reading ? (
            // Covers the form (and swallows its taps) until the read lands.
            <View
              position="absolute"
              top={0}
              left={0}
              right={0}
              bottom={0}
              alignItems="center"
              justifyContent="center"
              backgroundColor="rgba(18,20,29,0.82)"
              borderRadius={12}
              onStartShouldSetResponder={() => true}
              accessibilityRole="progressbar"
              accessibilityLabel={labelLine.text}
              accessibilityState={{ busy: true }}
              testID={`${testID}-reading`}
            >
              <LoadingSpinner
                size="lg"
                color={CYAN}
                accessibilityLabel={labelLine.text}
                testID={`${testID}-reading-spinner`}
              />
              <Text
                marginTop={12}
                fontFamily="$body"
                fontSize={15}
                fontWeight="600"
                color="$text"
              >
                {labelLine.text}
              </Text>
              <Text
                marginTop={4}
                fontFamily="$body"
                fontSize={12}
                color="$text3"
              >
                {t("fuel:quickLog.wait")}
              </Text>
            </View>
          ) : null}
        </View>

        {warning ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            fontWeight="500"
            color="$gold"
            testID={`${testID}-warning`}
          >
            {warning}
          </Text>
        ) : null}

        <MacroRing macros={ring} testID={`${testID}-macros`} />
      </View>
    </BottomSheet>
  );
}

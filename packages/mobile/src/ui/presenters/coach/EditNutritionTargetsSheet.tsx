import { t } from "@persistence/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { useToneColours } from "@/ui/components/foundation/tones";
import { useEditNutritionTargetsSheet } from "@/state/edit-nutrition-targets-sheet";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import type { SetTargetsInput } from "@/domain/models/nutrition";
import {
  ACTIVITY_LEVELS,
  type ActivityLevel,
  computeFuelTargetsPreview,
  DEFAULT_ACTIVITY_ID,
  goalLabel,
  MACRO_PRESETS,
  type MacroPresetMode,
  recommendedSplit,
  type Sex,
} from "@/domain/services/nutrition.service";
import {
  cupsToLitres,
  formatLitres,
  lbToKg,
  litresToCups,
  type VolumeUnit,
  type WeightUnit,
} from "@/shared/utils";
import { plainNumber } from "@/shared/utils/locale";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { useT } from "@/ui/hooks/useT";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

/**
 * <EditNutritionTargetsSheet> — the coach sets a client's daily kcal + macros
 * on their behalf (M8 Coach Phase 5). Root-mounted; opened from Client Detail
 * with the client fixed. Writes via `PUT /trainers/me/clients/:id/nutrition/
 * target` (`api.setClientNutritionTarget`). Direct online call, like the
 * assign-workout flow.
 *
 * Two modes:
 *  - "manual" (default) — the coach types kcal + macros directly. Unchanged
 *    from Phase 5.
 *  - "calculator" — the coach works the client's calories out with the SAME
 *    Mifflin-St Jeor TDEE engine the athlete uses on the Fuel Targets screen
 *    (`computeFuelTargetsPreview`). Age + height prefill from the Client Detail
 *    header; the coach adds the client's sex + weight, picks an activity level,
 *    goal and macro split, and the computed targets are what's saved. Goal /
 *    activity / macro are chip pickers rather than the athlete's sliders — a
 *    continuous drag inside a bottom sheet fights the sheet's pan gesture.
 *
 * Fidelity note: the prototype's TargetsCard is a display grid with a per-tile
 * pencil, not an edit form — there is no macros-edit sheet in the prototype.
 * This sheet is one of the brief's stated Phase-5 deltas (QuickActionsRow
 * "Macros" + TargetsCard edit), so it follows the app's existing sheet chrome
 * (AssignWorkoutSheet) rather than a prototype layout.
 */

type Mode = "manual" | "calculator";

/** Parse a non-negative integer from a text field, or null when blank/invalid. */
export function parseTargetField(raw: string): number | null {
  const n = parseTypedNumber(raw);
  return n !== null && n >= 0 && Number.isInteger(n) ? n : null;
}

/**
 * Parse a positive (decimal-allowed) number for the calculator's body-stat
 * fields — weight is naturally fractional (72.5 kg), so unlike the whole-number
 * target fields these accept a decimal. Null on blank/invalid/≤0.
 */
export function parseBodyStat(raw: string): number | null {
  const n = parseTypedNumber(raw);
  return n !== null && n > 0 ? n : null;
}

/**
 * The calculator's weight field, typed in the coach's preferred unit (PER-98),
 * as kilograms for the TDEE maths. Null on blank/invalid/≤0.
 */
export function weightKgFromInput(
  raw: string,
  unit: WeightUnit,
): number | null {
  const value = parseBodyStat(raw);
  if (value === null) return null;
  return unit === "lb" ? lbToKg(value) : value;
}

/**
 * Parse the water field's text into the STORED/wire grain (whole cups),
 * reading it in the CLIENT's preferred display unit (device-QA follow-up).
 * Under "cups" this is byte-for-byte `parseTargetField` (whole, non-negative
 * integer). Under "l" (default) the field accepts a non-negative decimal
 * litres value and rounds to the nearest whole cup via `litresToCups` — the
 * same rounding the athlete-side Fuel Targets water goal relies on. Blank or
 * unparseable text is null either way (same "every field required" gate the
 * other target fields use).
 */
export function parseWaterInput(raw: string, unit: VolumeUnit): number | null {
  if (unit === "cups") return parseTargetField(raw);
  const litres = parseTypedNumber(raw);
  if (litres === null || litres < 0) return null;
  return litresToCups(litres);
}

/**
 * The water field's SEEDED display text, converting the stored cups value
 * (or null) into the client's preferred unit — the inverse of
 * `parseWaterInput`, used only to hydrate the field when the sheet opens.
 */
function waterCupsToText(
  cups: number | null | undefined,
  unit: VolumeUnit,
): string {
  if (cups == null) return "";
  return unit === "cups" ? String(cups) : formatLitres(cupsToLitres(cups));
}

// Water is handled separately below (not in this list) since its display
// unit/parsing depends on the client's `volumeUnit`, unlike these four which
// are always whole units in their stated grain.
const FIELDS: {
  key: "dailyKcal" | "proteinG" | "carbsG" | "fatG";
  label: string;
  unit: string;
}[] = [
  {
    key: "dailyKcal",
    get label() {
      return t("coach:words.calories");
    },
    get unit() {
      return t("coach:targets.kcalUnit");
    },
  },
  {
    key: "proteinG",
    get label() {
      return t("coach:targets.protein");
    },
    get unit() {
      return t("coach:targets.gramsUnit");
    },
  },
  {
    key: "carbsG",
    get label() {
      return t("coach:targets.carbs");
    },
    get unit() {
      return t("coach:targets.gramsUnit");
    },
  },
  {
    key: "fatG",
    get label() {
      return t("coach:targets.fat");
    },
    get unit() {
      return t("coach:targets.gramsUnit");
    },
  },
];

const SEX_OPTIONS: { id: Sex; label: string }[] = [
  {
    id: "male",
    get label() {
      return t("coach:targets.male");
    },
  },
  {
    id: "female",
    get label() {
      return t("coach:targets.female");
    },
  },
  {
    id: "other",
    get label() {
      return t("coach:targets.other");
    },
  },
];

/** Goal-slider stops rendered as chips (cut ↔ bulk). The values line up with
 *  `goalLabel`'s thresholds so each chip reads its own label. */
const GOAL_OPTIONS: number[] = [-1, -0.5, 0, 0.5, 1];

const MACRO_MODE_OPTIONS: {
  id: Exclude<MacroPresetMode, "custom">;
  label: string;
}[] = [
  {
    id: "recommended",
    get label() {
      return t("coach:targets.recommended");
    },
  },
  ...MACRO_PRESETS.map((p) => ({
    id: p.id,
    get label() {
      return p.label;
    },
  })),
];

const useStyles = themedStyles(({ color }) => ({
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.$surface3,
    backgroundColor: color.$surface2,
    paddingHorizontal: 14,
    color: color.$text,
    fontSize: 14,
  },
}));

/** Uppercase section label, matching the sheet's other field labels. */
function SectionLabel({ children }: { children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontSize={10.5}
      fontWeight="600"
      letterSpacing={1.7}
      textTransform="uppercase"
      color="$text3"
    >
      {children}
    </Text>
  );
}

/** A selectable pill, trainer-accented when active (ports AssignGoalSheet). */
function Chip({
  label,
  sub,
  selected,
  onPress,
  testID,
}: {
  label: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const tones = useToneColours();
  const { color } = usePalette();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected ? tones.trainer.line : color.$surface3,
        backgroundColor: selected ? tones.trainer.dim : color.$surface2,
        paddingHorizontal: 14,
        paddingVertical: 10,
      }}
    >
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={13}
        color={selected ? "$accentTrainerText" : "$text"}
      >
        {label}
      </Text>
      {sub ? (
        <Text fontFamily="$body" fontSize={11} color="$text3" marginTop={1}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function EditNutritionTargetsSheet() {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  const open = useEditNutritionTargetsSheet((s) => s.open);
  const clientId = useEditNutritionTargetsSheet((s) => s.clientId);
  const initial = useEditNutritionTargetsSheet((s) => s.initial);
  const onSaved = useEditNutritionTargetsSheet((s) => s.onSaved);
  const closeSheet = useEditNutritionTargetsSheet((s) => s.closeSheet);
  const startSave = useCloseAfterSave(open, closeSheet);
  // The CLIENT's preferred display unit for the water field (device-QA
  // follow-up) — default litres, cups only for an explicitly-imperial client.
  const volumeUnit = useEditNutritionTargetsSheet((s) => s.volumeUnit);
  const weightUnit = useEditNutritionTargetsSheet((s) => s.weightUnit);
  const isCups = volumeUnit === "cups";

  const { api } = useAdapters();

  const [mode, setMode] = useState<Mode>("manual");

  // Manual mode fields.
  const [dailyKcal, setDailyKcal] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  // Water — text is in the CLIENT's display unit (litres by default, cups if
  // imperial), not always cups; `parseWaterInput`/`waterCupsToText` convert at
  // the edges. Shared by both manual and calculator modes, same as before.
  const [waterText, setWaterText] = useState("");

  // Calculator fields.
  const [sex, setSex] = useState<Sex | null>(null);
  const [ageText, setAgeText] = useState("");
  const [heightText, setHeightText] = useState("");
  const [weightText, setWeightText] = useState("");
  const [activityId, setActivityId] =
    useState<ActivityLevel["id"]>(DEFAULT_ACTIVITY_ID);
  const [goal, setGoal] = useState(0);
  const [macroMode, setMacroMode] =
    useState<Exclude<MacroPresetMode, "custom">>("recommended");

  // An open field is written again when the language changes.
  useRewriteNumbers((again) => {
    for (const rewrite of [
      setDailyKcal,
      setProteinG,
      setCarbsG,
      setFatG,
      setWaterText,
      setAgeText,
      setHeightText,
      setWeightText,
    ])
      rewrite(again);
  });

  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const values: Record<(typeof FIELDS)[number]["key"], string> = {
    dailyKcal,
    proteinG,
    carbsG,
    fatG,
  };
  const setters: Record<(typeof FIELDS)[number]["key"], (v: string) => void> = {
    dailyKcal: setDailyKcal,
    proteinG: setProteinG,
    carbsG: setCarbsG,
    fatG: setFatG,
  };

  // Seed from the aggregate's module d when the sheet opens; reset on close.
  useEffect(() => {
    if (!open) {
      setFailed(false);
      setSubmitting(false);
      return;
    }
    const asText = (n: number | null | undefined) =>
      n == null ? "" : plainNumber(n);
    setMode("manual");
    setDailyKcal(asText(initial?.dailyKcal));
    setProteinG(asText(initial?.proteinG));
    setCarbsG(asText(initial?.carbsG));
    setFatG(asText(initial?.fatG));
    setWaterText(waterCupsToText(initial?.waterCups, volumeUnit));
    // Calculator prefill — age + height come from the client header; the coach
    // adds sex + weight (not on the header).
    setSex(null);
    setAgeText(asText(initial?.ageYears));
    setHeightText(asText(initial?.heightCm));
    setWeightText("");
    setActivityId(DEFAULT_ACTIVITY_ID);
    setGoal(0);
    setMacroMode("recommended");
    setFailed(false);
    setSubmitting(false);
  }, [open, initial, volumeUnit]);

  // Manual payload — every field required + a non-negative integer (the backend
  // validator `t.Number({ minimum: 0 })` rejects partial / negative bodies).
  // Water is parsed in the CLIENT's display unit and converted to whole cups
  // via `parseWaterInput`; the OTHER four fields are unchanged. Non-null iff
  // all five parse, which is exactly what gates Save in manual mode — no
  // `preset` key here, so the manual write is byte-for-byte unchanged.
  const manualPayload = useMemo<SetTargetsInput | null>(() => {
    const nums = [dailyKcal, proteinG, carbsG, fatG].map(parseTargetField);
    const water = parseWaterInput(waterText, volumeUnit);
    if (nums.some((v) => v === null) || water === null) return null;
    return {
      dailyKcal: nums[0] as number,
      proteinG: nums[1] as number,
      carbsG: nums[2] as number,
      fatG: nums[3] as number,
      waterCups: water,
    };
  }, [dailyKcal, proteinG, carbsG, fatG, waterText, volumeUnit]);

  // Calculator preview — the SAME derivation the athlete's Fuel Targets screen
  // runs. `custom` macro mode is never selectable here, so the customSplit arg
  // is an unused placeholder.
  const preview = useMemo(
    () =>
      computeFuelTargetsPreview(
        {
          sex,
          age: parseBodyStat(ageText),
          heightCm: parseBodyStat(heightText),
          weightKg: weightKgFromInput(weightText, weightUnit),
        },
        activityId,
        goal,
        macroMode,
        recommendedSplit(goal),
      ),
    [
      sex,
      ageText,
      heightText,
      weightText,
      weightUnit,
      activityId,
      goal,
      macroMode,
    ],
  );

  // Calculator payload — the computed kcal/macros plus a manually-entered water
  // target (water isn't part of TDEE), read in the client's display unit the
  // same way the manual payload does. `preset` records which macro split was
  // used, mirroring the athlete save path.
  const calcPayload = useMemo<SetTargetsInput | null>(() => {
    const water = parseWaterInput(waterText, volumeUnit);
    if (preview.kcal === null || preview.macroGrams === null || water === null)
      return null;
    return {
      dailyKcal: preview.kcal,
      proteinG: preview.macroGrams.proteinG,
      carbsG: preview.macroGrams.carbsG,
      fatG: preview.macroGrams.fatG,
      waterCups: water,
      preset: macroMode,
    };
  }, [preview, waterText, volumeUnit, macroMode]);

  const activePayload = mode === "manual" ? manualPayload : calcPayload;
  const canSave = clientId !== null && activePayload !== null && !submitting;

  const handleSave = useCallback(async () => {
    if (!canSave || clientId === null || activePayload === null) return;
    setFailed(false);
    setSubmitting(true);
    const save = startSave();
    const result = await api.setClientNutritionTarget(clientId, activePayload);
    setSubmitting(false);
    if (result.ok) {
      onSaved?.();
      save.close();
      return;
    }
    setFailed(true);
  }, [api, canSave, clientId, activePayload, onSaved, startSave]);

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={t("coach:targets.title")}
      accent="trainer"
      height="tall"
    >
      <View gap={16} testID="edit-nutrition-targets-sheet">
        {/* Mode toggle — type the numbers in, or work them out. */}
        <View flexDirection="row" gap={8}>
          <View flex={1}>
            <Chip
              label={t("coach:targets.manual")}
              selected={mode === "manual"}
              onPress={() => setMode("manual")}
              testID="edit-nutrition-mode-manual"
            />
          </View>
          <View flex={1}>
            <Chip
              label={t("coach:targets.calculator")}
              selected={mode === "calculator"}
              onPress={() => setMode("calculator")}
              testID="edit-nutrition-mode-calculator"
            />
          </View>
        </View>

        {mode === "manual" ? (
          <>
            {FIELDS.map((f) => (
              <View key={f.key} gap={8}>
                <SectionLabel>{`${f.label} · ${f.unit}`}</SectionLabel>
                <TextInput
                  value={values[f.key]}
                  onChangeText={setters[f.key]}
                  placeholder="0"
                  placeholderTextColor={color.$text3}
                  keyboardType="number-pad"
                  autoCorrect={false}
                  testID={`edit-target-${f.key}`}
                  style={styles.input}
                />
              </View>
            ))}
            <View gap={8}>
              <SectionLabel>
                {t(
                  isCups
                    ? "coach:targets.waterCups"
                    : "coach:targets.waterLitres",
                )}
              </SectionLabel>
              <TextInput
                value={waterText}
                onChangeText={setWaterText}
                placeholder="0"
                placeholderTextColor={color.$text3}
                keyboardType={isCups ? "number-pad" : "decimal-pad"}
                autoCorrect={false}
                testID="edit-target-waterCups"
                style={styles.input}
              />
            </View>
          </>
        ) : (
          <View gap={16} testID="edit-nutrition-calculator">
            {/* Sex */}
            <View gap={8}>
              <SectionLabel>{t("coach:targets.sex")}</SectionLabel>
              <View flexDirection="row" gap={8}>
                {SEX_OPTIONS.map((o) => (
                  <View key={o.id} flex={1}>
                    <Chip
                      label={o.label}
                      selected={sex === o.id}
                      onPress={() => setSex(o.id)}
                      testID={`edit-calc-sex-${o.id}`}
                    />
                  </View>
                ))}
              </View>
            </View>

            {/* Age / Height / Weight */}
            <View flexDirection="row" gap={8}>
              <View flex={1} gap={8}>
                <SectionLabel>{t("coach:targets.age")}</SectionLabel>
                <TextInput
                  value={ageText}
                  onChangeText={setAgeText}
                  placeholder="—"
                  placeholderTextColor={color.$text3}
                  keyboardType="number-pad"
                  autoCorrect={false}
                  testID="edit-calc-age"
                  style={styles.input}
                />
              </View>
              <View flex={1} gap={8}>
                <SectionLabel>{t("coach:targets.height")}</SectionLabel>
                <TextInput
                  value={heightText}
                  onChangeText={setHeightText}
                  placeholder="—"
                  placeholderTextColor={color.$text3}
                  keyboardType="numeric"
                  autoCorrect={false}
                  testID="edit-calc-height"
                  style={styles.input}
                />
              </View>
              <View flex={1} gap={8}>
                <SectionLabel>
                  {t("coach:targets.weight", { unit: weightUnit })}
                </SectionLabel>
                <TextInput
                  value={weightText}
                  onChangeText={setWeightText}
                  placeholder="—"
                  placeholderTextColor={color.$text3}
                  keyboardType="numeric"
                  autoCorrect={false}
                  testID="edit-calc-weight"
                  style={styles.input}
                />
              </View>
            </View>

            {/* Activity */}
            <View gap={8}>
              <SectionLabel>{t("coach:targets.activity")}</SectionLabel>
              <View flexDirection="row" flexWrap="wrap" gap={8}>
                {ACTIVITY_LEVELS.map((a) => (
                  <Chip
                    key={a.id}
                    label={a.label}
                    sub={a.sub}
                    selected={activityId === a.id}
                    onPress={() => setActivityId(a.id)}
                    testID={`edit-calc-activity-${a.id}`}
                  />
                ))}
              </View>
            </View>

            {/* Goal */}
            <View gap={8}>
              <SectionLabel>{t("coach:targets.goal")}</SectionLabel>
              <View flexDirection="row" flexWrap="wrap" gap={8}>
                {GOAL_OPTIONS.map((g) => (
                  <Chip
                    key={g}
                    label={goalLabel(g).name}
                    selected={goal === g}
                    onPress={() => setGoal(g)}
                    testID={`edit-calc-goal-${g}`}
                  />
                ))}
              </View>
            </View>

            {/* Macro split */}
            <View gap={8}>
              <SectionLabel>{t("coach:targets.split")}</SectionLabel>
              <View flexDirection="row" flexWrap="wrap" gap={8}>
                {MACRO_MODE_OPTIONS.map((m) => (
                  <Chip
                    key={m.id}
                    label={m.label}
                    selected={macroMode === m.id}
                    onPress={() => setMacroMode(m.id)}
                    testID={`edit-calc-macro-${m.id}`}
                  />
                ))}
              </View>
            </View>

            {/* Live preview */}
            {preview.kcal !== null && preview.macroGrams !== null ? (
              <View
                gap={6}
                padding={14}
                borderRadius={14}
                borderWidth={1}
                borderColor="$surface3"
                backgroundColor="$surface2"
                testID="edit-calc-preview"
              >
                <Text
                  fontFamily="$display"
                  fontWeight="700"
                  fontSize={22}
                  color="$text"
                  testID="edit-calc-preview-kcal"
                >
                  {preview.kcal}
                  {t("coach:targets.kcalPerDay")}
                </Text>
                <Text fontFamily="$body" fontSize={13} color="$text2">
                  {t("coach:targets.macros", {
                    protein: preview.macroGrams.proteinG,
                    carbs: preview.macroGrams.carbsG,
                    fat: preview.macroGrams.fatG,
                  })}
                </Text>
                {preview.tdee !== null ? (
                  <Text fontFamily="$body" fontSize={11} color="$text3">
                    {t("coach:targets.maintenance", {
                      goal: goalLabel(goal).name,
                      kcal: Math.round(preview.tdee),
                    })}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text3"
                testID="edit-calc-incomplete"
              >
                {t("coach:targets.incomplete")}
              </Text>
            )}

            {/* Water — not part of the TDEE calculation. */}
            <View gap={8}>
              <SectionLabel>
                {t(
                  isCups
                    ? "coach:targets.waterCups"
                    : "coach:targets.waterLitres",
                )}
              </SectionLabel>
              <TextInput
                value={waterText}
                onChangeText={setWaterText}
                placeholder="0"
                placeholderTextColor={color.$text3}
                keyboardType={isCups ? "number-pad" : "decimal-pad"}
                autoCorrect={false}
                testID="edit-calc-water"
                style={styles.input}
              />
            </View>
          </View>
        )}

        {failed ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            testID="edit-nutrition-targets-error"
          >
            {t("coach:targets.failed")}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="trainer"
          disabled={!canSave}
          onPress={handleSave}
          testID="edit-nutrition-targets-submit"
        >
          {submitting ? t("coach:quickEdit.saving") : t("coach:targets.save")}
        </Btn>
      </View>
    </BottomSheet>
  );
}

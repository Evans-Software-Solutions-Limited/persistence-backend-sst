import { useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import Svg, { Circle, G } from "react-native-svg";
import { Text, View } from "@tamagui/core";
import { ShieldCheck, Utensils } from "lucide-react-native";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import {
  IconBarcode,
  IconCamera,
  IconCheck,
  IconChevronD,
} from "@/ui/components/icons";
import { displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import type {
  FoodMacros,
  FoodSourceKind,
} from "@/domain/services/foodView.service";
import { formatGrams } from "@/domain/services/foodView.service";
import { ringSegments, useMacroColours } from "./FuelLogSummaryPresenter";
import { macroShares } from "./FoodDetailParts";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <FoodViewPresenter> — canvas N3 "Food quick view", the one view for every
 * food (Brad, 26 Oct; PER-173). Tapping a logged food opens it to change the
 * amount or remove it (N3); a barcode scan opens the same view to log it
 * (N2c). Name and source line, Serving size, a typed Amount ("= 106 g"), the
 * ½–2 chips, Meal, the calorie ring with Carbs / Fat / Protein, nutrition
 * facts with a Per 100 g switch, then the mode's action.
 *
 * Pure apart from which picker is open and the Per 100 g switch: every
 * number and label is a prop.
 */

export type FoodViewChoice = { key: string; label: string };

export type FoodViewChip = { label: string; value: number; on: boolean };

export type FoodViewProps = {
  title: string;
  source: { kind: FoodSourceKind; text: string };
  servings: readonly FoodViewChoice[];
  servingKey: string;
  onSelectServing: (key: string) => void;
  amountText: string;
  onChangeAmount: (text: string) => void;
  /** "106 g" for the "= 106 g" readout; null when the serving isn't weighed. */
  weightLabel: string | null;
  meals: readonly FoodViewChoice[];
  mealKey: string;
  mealLabel: string;
  /** Omitted: the meal is shown, not changed. */
  onSelectMeal?: (key: string) => void;
  chips: readonly FoodViewChip[];
  onPickChip: (value: number) => void;
  /** Macros for the amount. */
  macros: FoodMacros;
  /** "240 g" or "1.25 portions": what the facts are for. */
  factsFor: string;
  /** Macros per 100 g/ml; null hides the Per 100 g switch. */
  per100: FoodMacros | null;
  /** "g" or "ml" for the Per 100 switch. */
  per100Unit?: string;
  /** The ✓ in the corner: "Log it" or "Save". */
  confirmLabel: string;
  onConfirm: () => void;
  canConfirm: boolean;
  testID?: string;
};

const FIELD_BG = "$surface2";
const kcalText = (n: number) =>
  Math.round(n).toLocaleString(displayLocale("en-GB"));

function SourceIcon({ kind }: { kind: FoodSourceKind }) {
  const { color } = usePalette();
  if (kind === "scanned") return <IconBarcode size={14} color={color.$text2} />;
  if (kind === "database")
    return (
      <ShieldCheck size={14} color={color.$successText} strokeWidth={1.75} />
    );
  if (kind === "estimate" || kind === "quick")
    return <IconCamera size={14} color={color.$text3} />;
  return <Utensils size={14} color={color.$text2} strokeWidth={1.75} />;
}

const SOURCE_COLOUR: Record<FoodSourceKind, string> = {
  scanned: "$text2",
  database: "$successText",
  custom: "$text2",
  recipe: "$text2",
  meal: "$text2",
  estimate: "$text3",
  quick: "$text3",
};

function FieldRow({ children }: { children: ReactNode }) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      paddingVertical={10}
      borderBottomWidth={1}
      borderColor="$border"
    >
      {children}
    </View>
  );
}

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
      {children}
    </Text>
  );
}

/** A Serving size / Meal row: the value pill opens the choices under it. */
function SelectField({
  label,
  value,
  choices,
  selectedKey,
  onSelect,
  testID,
}: {
  label: string;
  value: string;
  choices: readonly FoodViewChoice[];
  selectedKey: string;
  onSelect?: (key: string) => void;
  testID: string;
}) {
  const { color } = usePalette();
  const [open, setOpen] = useState(false);
  const canChange = onSelect !== undefined && choices.length > 1;
  const pill = (
    <View
      height={40}
      minWidth={88}
      paddingHorizontal={14}
      borderRadius={12}
      backgroundColor={FIELD_BG}
      borderWidth={1}
      borderColor="$hairline"
      flexDirection="row"
      alignItems="center"
      justifyContent="flex-end"
      gap={6}
    >
      <Text
        fontFamily="$body"
        fontSize={15}
        fontWeight="600"
        color="$text"
        testID={`${testID}-value`}
      >
        {value}
      </Text>
      {canChange ? <IconChevronD size={14} color={color.$text} /> : null}
    </View>
  );
  return (
    <View>
      <FieldRow>
        <FieldLabel>{label}</FieldLabel>
        {canChange ? (
          <Pressable
            onPress={() => setOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${value}`}
            accessibilityState={{ expanded: open }}
            testID={testID}
          >
            {pill}
          </Pressable>
        ) : (
          pill
        )}
      </FieldRow>
      {open && canChange ? (
        <View
          flexDirection="row"
          flexWrap="wrap"
          gap={8}
          paddingVertical={10}
          justifyContent="flex-end"
          testID={`${testID}-choices`}
        >
          {choices.map((c) => {
            const on = c.key === selectedKey;
            return (
              <Pressable
                key={c.key}
                onPress={() => {
                  onSelect!(c.key);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                testID={`${testID}-${c.key}`}
              >
                <Chip label={c.label} on={on} height={36} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function Chip({
  label,
  on,
  height,
}: {
  label: string;
  on: boolean;
  height: number;
}) {
  const { edge, wash } = usePalette();
  return (
    <View
      height={height}
      paddingHorizontal={12}
      borderRadius={9999}
      borderWidth={1}
      borderColor={on ? edge("primary", 0.55) : "$border2"}
      backgroundColor={on ? wash("primary", 0.1) : "$surface"}
      justifyContent="center"
    >
      <Text
        fontFamily="$body"
        fontSize={12}
        fontWeight="600"
        color={on ? "$primaryText" : "$text2"}
      >
        {label}
      </Text>
    </View>
  );
}

const RING_SIZE = 84;
const RING_R = 40;
const RING_C = 2 * Math.PI * RING_R;

/** The 84px calorie ring with Carbs / Fat / Protein grams and shares.
 * Shared with Quick log (PER-176, canvas N2e / N2d). */
export function MacroRing({
  macros,
  testID,
}: {
  macros: FoodMacros;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  const macroColours = useMacroColours();
  const segs = ringSegments(
    macros.carbsG,
    macros.fatG,
    macros.proteinG,
    1,
    macroColours.line,
  );
  const shares = macroShares(macros.carbsG, macros.fatG, macros.proteinG);
  const ringLabel = shares
    ? t("fuel:food.ringLabel", {
        kcal: kcalText(macros.kcal),
        carbs: shares.carbs,
        fat: shares.fat,
        protein: shares.protein,
      })
    : t("fuel:unit.kcal", { number: kcalText(macros.kcal) });
  const cols = [
    {
      key: "carbs",
      label: t("fuel:food.carbsShort"),
      g: macros.carbsG,
      hex: macroColours.text.carbs,
    },
    {
      key: "fat",
      label: t("fuel:macro.fat"),
      g: macros.fatG,
      hex: macroColours.text.fat,
    },
    {
      key: "protein",
      label: t("fuel:macro.protein"),
      g: macros.proteinG,
      hex: macroColours.text.protein,
    },
  ] as const;
  return (
    <View flexDirection="row" alignItems="center" gap={18}>
      <View
        width={RING_SIZE}
        height={RING_SIZE}
        accessible
        accessibilityRole="image"
        accessibilityLabel={ringLabel}
        testID={`${testID}-ring`}
      >
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox="0 0 96 96">
          <Circle
            cx={48}
            cy={48}
            r={RING_R}
            fill="none"
            stroke={color.$surface3}
            strokeWidth={10}
          />
          <G rotation={-90} origin="48, 48">
            {segs.map((s) => (
              <Circle
                key={s.color}
                cx={48}
                cy={48}
                r={RING_R}
                fill="none"
                stroke={s.color}
                strokeWidth={10}
                strokeDasharray={`${s.length.toFixed(1)} ${RING_C.toFixed(1)}`}
                strokeDashoffset={s.offset}
              />
            ))}
          </G>
        </Svg>
        <View
          position="absolute"
          top={0}
          left={0}
          right={0}
          bottom={0}
          alignItems="center"
          justifyContent="center"
        >
          <Text
            fontFamily="$mono"
            fontSize={20}
            fontWeight="700"
            color="$text"
            testID={`${testID}-kcal`}
          >
            {kcalText(macros.kcal)}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={9.5}
            lineHeight={12}
            fontWeight="600"
            letterSpacing={1.4}
            color="$text3"
          >
            {t("fuel:food.kcalCaps")}
          </Text>
        </View>
      </View>
      <View flex={1} flexDirection="row" gap={10}>
        {cols.map((c) => (
          <View key={c.key} flex={1} gap={3}>
            <Text
              fontFamily="$body"
              fontSize={10}
              lineHeight={12}
              fontWeight="600"
              letterSpacing={1.6}
              textTransform="uppercase"
              color={c.hex}
            >
              {c.label}
            </Text>
            <Text
              fontFamily="$mono"
              fontSize={17}
              lineHeight={20}
              fontWeight="700"
              color="$text"
              testID={`${testID}-${c.key}`}
            >
              {formatGrams(c.g)}
              <Text
                fontFamily="$mono"
                fontSize={11}
                fontWeight="500"
                color="$text3"
              >
                {t("fuel:food.gramSymbol")}
              </Text>
            </Text>
            <Text
              fontFamily="$body"
              fontSize={10}
              lineHeight={12}
              fontWeight="500"
              color="$text3"
            >
              {shares ? t("fuel:food.percent", { number: shares[c.key] }) : "—"}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Facts({
  macros,
  factsFor,
  per100,
  per100Unit,
  testID,
}: {
  macros: FoodMacros;
  factsFor: string;
  per100: FoodMacros | null;
  per100Unit: string;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  const [showPer100, setShowPer100] = useState(false);
  const shown = showPer100 && per100 ? per100 : macros;
  const rows = [
    {
      key: "energy",
      l: t("fuel:food.energy"),
      v: t("fuel:unit.kcal", { number: kcalText(shown.kcal) }),
    },
    {
      key: "fat",
      l: t("fuel:macro.fat"),
      v: t("fuel:unit.gramsSpaced", { number: formatGrams(shown.fatG) }),
    },
    {
      key: "carbohydrate",
      l: t("fuel:food.carbohydrate"),
      v: t("fuel:unit.gramsSpaced", { number: formatGrams(shown.carbsG) }),
    },
    {
      key: "protein",
      l: t("fuel:macro.protein"),
      v: t("fuel:unit.gramsSpaced", { number: formatGrams(shown.proteinG) }),
    },
  ];
  return (
    <View testID={`${testID}-facts`}>
      <View
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
      >
        <Text
          fontFamily="$body"
          fontSize={11}
          lineHeight={14}
          fontWeight="600"
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$text3"
          testID={`${testID}-facts-for`}
        >
          {showPer100 && per100
            ? t("fuel:food.factsPer100", { unit: per100Unit })
            : t("fuel:food.factsFor", { amount: factsFor })}
        </Text>
        {per100 ? (
          <Pressable
            onPress={() => setShowPer100((v) => !v)}
            accessibilityRole="button"
            hitSlop={8}
            testID={`${testID}-per100`}
          >
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              fontWeight="500"
              color={color.$primaryText}
            >
              {showPer100
                ? t("fuel:food.forAmount", { amount: factsFor })
                : t("fuel:food.per100", { unit: per100Unit })}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {rows.map((r) => (
        <View
          key={r.key}
          flexDirection="row"
          justifyContent="space-between"
          paddingVertical={7}
          borderBottomWidth={1}
          borderColor="$border"
        >
          <Text
            fontFamily="$body"
            fontSize={14}
            lineHeight={18}
            fontWeight="500"
            color="$text"
          >
            {r.l}
          </Text>
          <Text
            fontFamily="$mono"
            fontSize={14}
            lineHeight={18}
            fontWeight="500"
            color="$text"
            testID={`${testID}-fact-${r.key}`}
          >
            {r.v}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function FoodViewPresenter({
  title,
  source,
  servings,
  servingKey,
  onSelectServing,
  amountText,
  onChangeAmount,
  weightLabel,
  meals,
  mealKey,
  mealLabel,
  onSelectMeal,
  chips,
  onPickChip,
  macros,
  factsFor,
  per100,
  per100Unit = "g",
  confirmLabel,
  onConfirm,
  canConfirm,
  testID = "food-view",
}: FoodViewProps) {
  const { color, edge, pick } = usePalette();
  const t = useT();
  const servingLabel =
    servings.find((s) => s.key === servingKey)?.label ??
    servings[0]?.label ??
    "";
  return (
    <View gap={14} testID={testID}>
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
            testID={`${testID}-title`}
          >
            {title}
          </Text>
          <View flexDirection="row" alignItems="center" gap={6} marginTop={6}>
            <SourceIcon kind={source.kind} />
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              fontWeight="500"
              color={SOURCE_COLOUR[source.kind]}
              testID={`${testID}-source`}
            >
              {source.text}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={onConfirm}
          disabled={!canConfirm}
          accessibilityRole="button"
          accessibilityLabel={confirmLabel}
          accessibilityState={{ disabled: !canConfirm }}
          testID={`${testID}-confirm`}
          style={({ pressed }) => ({
            opacity: !canConfirm ? 0.4 : pressed ? 0.7 : 1,
          })}
        >
          <View
            width={44}
            height={44}
            borderRadius={9999}
            backgroundColor={pick(color.$border, color.$surface2)}
            borderWidth={1}
            borderColor="$hairline"
            alignItems="center"
            justifyContent="center"
          >
            <IconCheck size={20} color={color.$primaryText} />
          </View>
        </Pressable>
      </View>

      <View>
        <SelectField
          label={t("fuel:food.serving")}
          value={servingLabel}
          choices={servings}
          selectedKey={servingKey}
          onSelect={onSelectServing}
          testID={`${testID}-serving`}
        />
        <FieldRow>
          <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
            {t("fuel:food.amount")}{" "}
            <Text
              fontFamily="$body"
              fontSize={11.5}
              fontWeight="400"
              color="$text3"
            >
              {t("fuel:food.typeAnyAmount")}
            </Text>
          </Text>
          <View
            height={40}
            minWidth={120}
            paddingHorizontal={14}
            borderRadius={12}
            backgroundColor={FIELD_BG}
            borderWidth={1}
            borderColor={edge("primary", 0.55)}
            flexDirection="row"
            alignItems="center"
            justifyContent="flex-end"
            gap={6}
          >
            <TextInput
              value={amountText}
              onChangeText={onChangeAmount}
              keyboardType="decimal-pad"
              selectTextOnFocus
              maxLength={7}
              accessibilityLabel={t("fuel:food.amountLabel", {
                serving: servingLabel,
              })}
              testID={`${testID}-amount`}
              style={{
                width: 56,
                color: color.$text,
                fontSize: 15,
                fontWeight: "600",
                textAlign: "right",
                padding: 0,
              }}
            />
            {weightLabel ? (
              <Text
                fontFamily="$body"
                fontSize={12}
                fontWeight="500"
                color="$text3"
                testID={`${testID}-weight`}
              >
                {`= ${weightLabel}`}
              </Text>
            ) : null}
          </View>
        </FieldRow>
        <SelectField
          label={t("fuel:food.meal")}
          value={mealLabel}
          choices={meals}
          selectedKey={mealKey}
          onSelect={onSelectMeal}
          testID={`${testID}-meal`}
        />
      </View>

      <View flexDirection="row" gap={6} testID={`${testID}-chips`}>
        {chips.map((c) => (
          <Pressable
            key={c.value}
            onPress={() => onPickChip(c.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: c.on }}
            testID={`${testID}-chip-${c.value}`}
          >
            <Chip label={c.label} on={c.on} height={34} />
          </Pressable>
        ))}
      </View>

      <MacroRing macros={macros} testID={testID} />

      <Facts
        macros={macros}
        factsFor={factsFor}
        per100={per100}
        per100Unit={per100Unit}
        testID={testID}
      />
    </View>
  );
}

/** N2c: "Log 334 kcal to Meal 4" and the Quick log way out. */
export function FoodViewLogActions({
  label,
  canLog,
  onLog,
  onQuickLog,
  testID = "food-view",
}: {
  label: string;
  canLog: boolean;
  onLog: () => void;
  onQuickLog: () => void;
  testID?: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View gap={4}>
      <Btn
        variant="filled"
        tone="primary"
        size="lg"
        full
        disabled={!canLog}
        onPress={onLog}
        icon={<IconCheck size={16} strokeWidth={2.5} />}
        testID={`${testID}-log`}
      >
        {label}
      </Btn>
      <Pressable
        onPress={onQuickLog}
        accessibilityRole="button"
        testID={`${testID}-quick-log`}
        style={({ pressed }) => ({
          height: 40,
          alignSelf: "center",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <IconCamera size={14} color={color.$primaryText} />
        <Text
          fontFamily="$body"
          fontSize={12}
          fontWeight="600"
          color={color.$primaryText}
        >
          {t("fuel:food.numbersWrong")}
        </Text>
      </Pressable>
    </View>
  );
}

/** N3: "Remove from Breakfast". */
export function FoodViewRemoveAction({
  mealLabel,
  onRemove,
  testID = "food-view",
}: {
  mealLabel: string;
  onRemove: () => void;
  testID?: string;
}) {
  const { edge } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={onRemove}
      accessibilityRole="button"
      testID={`${testID}-remove`}
      style={({ pressed }) => ({
        height: 44,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: edge("error", 0.35),
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        fontFamily="$body"
        fontSize={15}
        fontWeight="600"
        color="$errorText"
      >
        {t("fuel:food.removeFrom", { meal: mealLabel })}
      </Text>
    </Pressable>
  );
}

export type FoodViewSheetProps = FoodViewProps & {
  visible: boolean;
  onClose: () => void;
  onRemove: () => void;
};

/** The logged-food sheet (N3): the view with Remove pinned below it. */
export function FoodViewSheetPresenter({
  visible,
  onClose,
  onRemove,
  testID = "food-view",
  ...view
}: FoodViewSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height="tall"
      testID={`${testID}-sheet`}
      footer={
        <FoodViewRemoveAction
          mealLabel={view.mealLabel}
          onRemove={onRemove}
          testID={testID}
        />
      }
    >
      <FoodViewPresenter {...view} testID={testID} />
    </BottomSheet>
  );
}

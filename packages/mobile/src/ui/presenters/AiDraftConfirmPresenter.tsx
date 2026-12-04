import { useState } from "react";
import { Pressable, TextInput } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { NEUTRAL_HEX } from "@/ui/components/foundation/tones";
import { IconCheck, IconChevronD, IconSearch } from "@/ui/components/icons";
import { MEAL_SLOTS } from "@/domain/services";
import { color } from "@/ui/theme/tokens";
import type { AiFoodItem, MealSlot } from "@/domain/models/nutrition";

/**
 * <AiDraftConfirmPresenter> — the shared AI review step used by BOTH the Snap
 * (photo) sheet and the Quick-add "Or describe it…" (free-text) flow.
 *
 * PER-175 (canvas N2b, the source of truth since 2 Dec): simple rows, no
 * summary card, checkboxes or "% sure" pills. Each row is the food name,
 * confidence in words (green "Likely · 92%", amber "Check this · 61%"), a
 * portion chip you type into, and kcal. A "Meal" field picks the slot. The
 * button is cyan, "Log 3 · 498 kcal"; with `onAddMissing` an outline
 * "Add missing" sits beside it and opens food search. "AI estimate" names the
 * source. A portion typed down to 0 drops that food from the log (there is no
 * checkbox any more). Gold appears only on the Snap sheet's Premium+ eyebrow.
 *
 * Pure apart from the meal field's open/closed state: the AI call, the draft
 * and the log commands live in each entry point's container.
 *
 * Implements: specs/13-nutrition-tracking/design.md § Revised 2026-07-03
 *             › Mobile flow (SnapAISheet)
 *             specs/13-nutrition-tracking/tasks.md T-13.11.1, T-13.11.2
 */

/**
 * A draft item in the review step: the AI item plus whether it will be logged
 * (`on`: false once its portion is typed down to 0). PER-175: a food picked
 * through "Add missing" carries its `foodId`, logs as that food (not as an AI
 * estimate), and its portion is in `portionUnit` (the food's own unit; "g"
 * when absent).
 *
 * An AI item with no gram estimate (a drink, say) is portioned by its own
 * `quantity` and `unit` (`byQuantity`), so a typed portion scales its kcal per
 * unit. With neither (`fixedKcal`), a typed portion keeps the AI's kcal, and
 * the row says so.
 */
export type AiDraftItem = AiFoodItem & {
  on: boolean;
  foodId?: string;
  portionUnit?: string;
  byQuantity?: boolean;
  fixedKcal?: boolean;
  /** A searched food's macro basis: the food's own size (in `portionUnit`)
   * and its macros for that size. `withPortion` logs `amount / size`
   * servings from it, so a tiny own serving can't zero the scale. */
  foodBasis?: {
    size: number;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  };
};

/** Grams and millilitres are typed and shown whole; anything else is a count
 * (slices, cups, glasses) and keeps up to 2 decimals. */
export function isWholeUnit(unit: string): boolean {
  const u = unit.trim().toLowerCase();
  return u === "g" || u === "ml";
}

/**
 * A portion as the chip holds it: whole g/ml, else up to 2 decimals. A
 * positive g/ml amount under 0.5 keeps 2 decimals (never less than 0.01)
 * rather than rounding to 0.
 */
export function roundPortion(value: number, unit: string): number {
  const v = Math.max(0, value);
  if (isWholeUnit(unit) && Math.round(v) > 0) return Math.round(v);
  if (v > 0) return Math.max(0.01, +v.toFixed(2));
  return 0;
}

/** A portion as the chip shows it: "150" (g), "0.25" (cup), "1.5" (slice). */
export function formatPortion(value: number, unit: string): string {
  return String(roundPortion(value, unit));
}

/** The amount and unit a row's chip edits. */
export function portionOf(item: AiDraftItem): { amount: number; unit: string } {
  if (item.byQuantity) return { amount: item.quantity, unit: item.unit };
  return { amount: item.estimatedGrams, unit: item.portionUnit ?? "g" };
}

export type AiDraftConfirmProps = {
  items: readonly AiDraftItem[];
  /** The typed portion, in the item's unit (grams for AI items). */
  onEditGrams: (index: number, grams: number) => void;
  /** Sum of the items that will be logged (on: true) — container-computed. */
  totalKcal: number;
  slot: MealSlot;
  onSlotChange: (slot: MealSlot) => void;
  onConfirm: () => void;
  /** Shows the outline "Add missing" button, which opens food search. */
  onAddMissing?: () => void;
  /** Where the estimate came from, after "AI estimate · ". */
  note?: string;
  /** Renders "Logged ✓" and disables the button when true. */
  added?: boolean;
  /** True while the confirm is in flight — disables the button so a
   * double-tap can't log the draft twice. */
  confirming?: boolean;
  testID?: string;
};

/** At or above this the AI is "likely" right; below it, "check this". */
const LIKELY = 0.7;

const HAIRLINE = "rgba(255,255,255,0.06)";

const intl = (n: number) => Math.round(n).toLocaleString("en-US");

/** "Likely · 92%" / "Check this · 61%". */
export function confidenceWords(confidence: number): string {
  const pct = Math.round(confidence * 100);
  return `${confidence >= LIKELY ? "Likely" : "Check this"} · ${pct}%`;
}

function PortionChip({
  value,
  unit,
  name,
  onChange,
  testID,
}: {
  value: number;
  unit: string;
  name: string;
  onChange: (amount: number) => void;
  testID: string;
}) {
  // The raw text while the field is being edited, so "1." keeps its point
  // and "1.5" isn't rounded away mid-typing. Null shows the draft's value.
  const [editing, setEditing] = useState<string | null>(null);
  const shown = editing ?? formatPortion(value, unit);
  return (
    <View
      flexDirection="row"
      alignItems="center"
      height={34}
      paddingHorizontal={12}
      gap={4}
      borderRadius={9999}
      borderWidth={1}
      borderColor="rgba(255,255,255,0.10)"
      backgroundColor="$surface"
      testID={`${testID}-chip`}
    >
      <TextInput
        value={shown}
        onFocus={() => setEditing(formatPortion(value, unit))}
        onBlur={() => setEditing(null)}
        onChangeText={(text) => {
          // Comma locales: the iOS decimal pad types "," for the point.
          const clean = text.replace(/,/g, ".").replace(/[^0-9.]/g, "");
          // A second decimal point is a typo: ignore the keystroke.
          if ((clean.match(/\./g) ?? []).length > 1) return;
          setEditing(clean);
          const parsed = Number(clean);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        keyboardType="numeric"
        selectTextOnFocus
        testID={testID}
        accessibilityLabel={`Portion of ${name}, ${unit}`}
        style={{
          // Sized to the number: a TextInput has no width of its own, so
          // without this the chip stretches across the row.
          width: Math.max(2, shown.length) * 8 + 2,
          padding: 0,
          color: NEUTRAL_HEX.text2,
          fontFamily: "Geist",
          fontWeight: "600",
          fontSize: 12,
          textAlign: "right",
        }}
      />
      <Text fontFamily="$body" fontWeight="600" fontSize={12} color="$text2">
        {unit}
      </Text>
      <IconChevronD size={14} color={NEUTRAL_HEX.text2} />
    </View>
  );
}

function MealField({
  slot,
  onSlotChange,
  testID,
}: {
  slot: MealSlot;
  onSlotChange: (slot: MealSlot) => void;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  const label = MEAL_SLOTS.find((m) => m.slot === slot)?.label ?? slot;
  return (
    <View>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingVertical={10}
      >
        <Text fontFamily="$body" fontWeight="500" fontSize={15} color="$text">
          Meal
        </Text>
        <Pressable
          onPress={() => setOpen((o) => !o)}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={`Meal, ${label}`}
          accessibilityState={{ expanded: open }}
        >
          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="flex-end"
            gap={6}
            height={40}
            minWidth={88}
            paddingHorizontal={14}
            borderRadius={12}
            borderWidth={1}
            borderColor="rgba(255,255,255,0.08)"
            backgroundColor="$surface2"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={15}
              color="$text"
              testID={`${testID}-value`}
            >
              {label}
            </Text>
            <IconChevronD size={14} color={color.$text} />
          </View>
        </Pressable>
      </View>
      {open ? (
        <View testID={`${testID}-options`}>
          {MEAL_SLOTS.map((m) => (
            <Pressable
              key={m.slot}
              onPress={() => {
                onSlotChange(m.slot);
                setOpen(false);
              }}
              testID={`${testID}-option-${m.slot}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: m.slot === slot }}
            >
              <View
                flexDirection="row"
                alignItems="center"
                justifyContent="space-between"
                height={44}
                borderBottomWidth={1}
                borderColor={HAIRLINE}
              >
                <Text fontFamily="$body" fontSize={15} color="$text">
                  {m.label}
                </Text>
                {m.slot === slot ? (
                  <IconCheck size={16} color={color.$text} />
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function AiDraftConfirmPresenter({
  items,
  onEditGrams,
  totalKcal,
  slot,
  onSlotChange,
  onConfirm,
  onAddMissing,
  note,
  added = false,
  confirming = false,
  testID = "ai-draft-confirm",
}: AiDraftConfirmProps) {
  const keptCount = items.filter((i) => i.on).length;

  const logButton = (
    <Btn
      variant="filled"
      tone="primary"
      size="lg"
      full
      onPress={onConfirm}
      disabled={keptCount === 0 || added || confirming}
      testID={`${testID}-add`}
    >
      {added
        ? "Logged ✓"
        : confirming
          ? "Logging…"
          : `Log ${keptCount} · ${intl(totalKcal)} kcal`}
    </Btn>
  );

  return (
    <View gap={14} testID={testID}>
      <Text
        fontFamily="$body"
        fontSize={13}
        lineHeight={18}
        color="$text2"
        testID={`${testID}-source`}
      >
        <Text fontWeight="600" color="$text">
          AI estimate
        </Text>
        {note ? ` · ${note}` : null}
      </Text>

      <View>
        {items.map((item, i) => (
          <View
            key={`${item.name}-${i}`}
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={10}
            borderBottomWidth={1}
            borderColor={HAIRLINE}
            opacity={item.on ? 1 : 0.5}
            testID={`${testID}-item-${i}`}
          >
            <View flex={1} minWidth={0} gap={2}>
              <Text
                fontFamily="$body"
                fontWeight="500"
                fontSize={15}
                lineHeight={20}
                color="$text"
                numberOfLines={1}
              >
                {item.name}
              </Text>
              {item.foodId ? (
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  lineHeight={16}
                  color="$text3"
                  testID={`${testID}-item-${i}-confidence`}
                >
                  Added from search
                </Text>
              ) : (
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  lineHeight={16}
                  color={item.confidence >= LIKELY ? "$success" : "$warning"}
                  testID={`${testID}-item-${i}-confidence`}
                >
                  {confidenceWords(item.confidence)}
                  {item.fixedKcal ? " · calories as estimated" : null}
                </Text>
              )}
            </View>
            <PortionChip
              value={portionOf(item).amount}
              unit={portionOf(item).unit}
              name={item.name}
              onChange={(g) => onEditGrams(i, g)}
              testID={`${testID}-item-${i}-grams`}
            />
            <Text
              fontFamily="$mono"
              fontWeight="600"
              fontSize={14}
              color="$text"
              minWidth={44}
              textAlign="right"
              testID={`${testID}-item-${i}-kcal`}
            >
              {intl(item.kcal)}
            </Text>
          </View>
        ))}
      </View>

      <MealField
        slot={slot}
        onSlotChange={onSlotChange}
        testID={`${testID}-meal-picker`}
      />

      {onAddMissing ? (
        <View flexDirection="row" gap={10}>
          <Pressable
            onPress={onAddMissing}
            disabled={added || confirming}
            testID={`${testID}-add-missing`}
            accessibilityRole="button"
            accessibilityLabel="Add missing food"
            style={{ flex: 1 }}
          >
            <View
              flexDirection="row"
              alignItems="center"
              justifyContent="center"
              gap={8}
              height={52}
              borderRadius={14}
              borderWidth={1}
              borderColor="rgba(255,255,255,0.16)"
            >
              <IconSearch size={16} color={color.$text} />
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={15}
                color="$text"
              >
                Add missing
              </Text>
            </View>
          </Pressable>
          <View flex={1.4}>{logButton}</View>
        </View>
      ) : (
        logButton
      )}
    </View>
  );
}

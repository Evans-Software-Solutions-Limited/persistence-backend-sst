import type { ReactNode } from "react";
import { Text, View } from "@tamagui/core";
import { Pressable } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { Copy } from "lucide-react-native";
import { Btn, Pill } from "@/ui/components/foundation";
import { NEUTRAL_HEX, toneHex } from "@/ui/components/foundation/tones";
import {
  IconMore,
  IconPlus,
  IconSparkles,
  IconTrash,
} from "@/ui/components/icons";
import type { MealSlot } from "@/domain/models/nutrition";

/**
 * <MealLogPresenter> — Your meals on the Fuel Log, canvas N1 / N5 (PER-172).
 *
 * A flat list on the screen background, no cards: each meal is a header
 * (name 17px bold, kcal mono, 32px + and ⋯ buttons), its macro line
 * ("32g C · 21g F · 34g P"), then its rows divided by hairlines. A row is the
 * food's name (15px) over its real portion or source ("2 eggs", "36 g",
 * "Saved meal", "Recipe · 1 portion") and the kcal number — no macro line.
 *
 * An empty meal shows nothing under its header, or an inline
 * "Copy yesterday's …" chip when yesterday had food in that meal. On a first
 * day (no history) the first meal carries the N5 note.
 *
 * The canvas (Brad, 2 Dec) replaces the 18 Nov "keep the shipped row style"
 * decision (PER-66).
 *
 * Pure: rows + handlers are props. The container resolves each entry's name
 * and portion from the local caches and decides the chip and note.
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <MealLogPresenter>
 */

export type MealRowVM = {
  id: string;
  name: string;
  /** The real portion or source — "2 eggs", "36 g", "Saved meal". */
  sub: string;
  kcal: number;
};

/**
 * A planned-but-unlogged meal-plan meal, mapped to this slot (spec-26 Phase
 * 2, AC 5.1) — the "ghost row". Rendered as a dashed, gold-tinted row with a
 * "Log it" action, distinct from a real logged entry.
 */
export type MealGhostRowVM = {
  planId: string;
  planMealId: string;
  label: string;
  kcal: number;
};

export type MealSlotVM = {
  /** PER-132: the user meal id (or a synthetic `slot:` id) — the section key. */
  key: string;
  /** The old slot this meal maps to (entries' `mealSlot`). */
  slot: MealSlot;
  label: string;
  kcal: number;
  /** "32g C · 21g F · 34g P"; empty when nothing is logged. */
  macroLine?: string;
  rows: readonly MealRowVM[];
  /** Planned-but-unlogged plan meals mapped to this slot. Empty when there's
   * no active plan, or every plan meal in this slot is already logged. */
  ghostRows?: readonly MealGhostRowVM[];
  /** "Copy yesterday's lunch" — shown only while the meal is empty. */
  copyLabel?: string;
  /** The first-day note (N5), shown under this meal while it is empty. */
  note?: string;
};

export type MealLogProps = {
  slots: readonly MealSlotVM[];
  /** + on a meal → the full-page Add to a meal (PER-132). */
  onAddToMeal: (mealKey: string) => void;
  /** ⋯ on a meal → its options (copy, save as a meal, edit meals, clear). */
  onMealOptions?: (mealKey: string) => void;
  /** The empty-meal "Copy yesterday's …" chip → Add to a meal, on Recent. */
  onCopyYesterday?: (mealKey: string) => void;
  /** "Add or edit meals" chip under the meals → Your meals (N1b). */
  onEditMeals?: () => void;
  /** Tap a logged row (the food view is PER-173). */
  onPressRow?: (id: string, slot: MealSlot) => void;
  /** Swipe a logged row left to reveal Delete; tap it to remove the entry. */
  onDeleteEntry?: (id: string, slot: MealSlot) => void;
  /** "Log it" on a ghost row (spec-26 AC 5.2) — omit to render ghost rows read-only. */
  onLogGhost?: (planId: string, planMealId: string, slot: MealSlot) => void;
  testID?: string;
};

const intl = (n: number) => Math.round(n).toLocaleString("en-GB");

/** Canvas `.add`: 32px, 10px corners, $surface2, hit area grown by 6px. */
function MealHeaderBtn({
  label,
  onPress,
  testID,
  children,
}: {
  label: string;
  onPress: () => void;
  testID: string;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        width={32}
        height={32}
        borderRadius={10}
        backgroundColor="$surface2"
        borderWidth={1}
        borderColor="$border2"
        alignItems="center"
        justifyContent="center"
      >
        {children}
      </View>
    </Pressable>
  );
}

/** Canvas `.chip`: 32px pill, $surface, hairline border, 12px semibold. */
function Chip({
  label,
  icon,
  onPress,
  height = 32,
  testID,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  height?: number;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        height={height}
        paddingHorizontal={12}
        borderRadius={9999}
        borderWidth={1}
        borderColor="$border2"
        backgroundColor="$surface"
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        {icon}
        <Text fontFamily="$body" fontSize={12} fontWeight="600" color="$text2">
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/** The red "Delete" panel revealed by a left-swipe on a logged entry row. */
function DeleteAction({ id, onDelete }: { id: string; onDelete: () => void }) {
  return (
    <Pressable
      testID={`fuel-entry-delete-${id}`}
      onPress={onDelete}
      accessibilityRole="button"
      accessibilityLabel="Delete entry"
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <View
        backgroundColor="$error"
        width={88}
        height="100%"
        alignItems="center"
        justifyContent="center"
        gap={3}
      >
        <IconTrash size={18} color="#fff" strokeWidth={2.2} />
        <Text fontFamily="$body" fontSize={11} fontWeight="700" color="#fff">
          Delete
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas `.row`: 10px vertical padding, no side padding, hairline below. */
function MealRowBody({
  row,
  slot,
  onPressRow,
}: {
  row: MealRowVM;
  slot: MealSlot;
  onPressRow?: (id: string, slot: MealSlot) => void;
}) {
  return (
    <Pressable
      testID={`fuel-entry-${row.id}`}
      onPress={onPressRow ? () => onPressRow(row.id, slot) : undefined}
      accessibilityRole={onPressRow ? "button" : undefined}
      accessibilityLabel={`${row.name}, ${row.sub}, ${intl(row.kcal)} kcal`}
      style={({ pressed }) => ({ opacity: pressed && onPressRow ? 0.7 : 1 })}
    >
      {/* Opaque so the row covers the red Delete panel while it slides. Not a
          screen root, so the shared glow above the meals is unaffected. */}
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="$border"
        backgroundColor="$bg"
      >
        <View flex={1} minWidth={0} gap={2}>
          <Text
            fontFamily="$body"
            fontSize={15}
            lineHeight={20}
            fontWeight="500"
            color="$text"
            numberOfLines={1}
          >
            {row.name}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color="$text3"
            numberOfLines={1}
            testID={`fuel-entry-sub-${row.id}`}
          >
            {row.sub}
          </Text>
        </View>
        <Text
          fontFamily="$mono"
          fontSize={14}
          lineHeight={18}
          fontWeight="600"
          color="$text"
          fontVariant={["tabular-nums"]}
          testID={`fuel-entry-kcal-${row.id}`}
        >
          {intl(row.kcal)}
        </Text>
      </View>
    </Pressable>
  );
}

function MealRow({
  row,
  slot,
  onPressRow,
  onDeleteEntry,
}: {
  row: MealRowVM;
  slot: MealSlot;
  onPressRow?: (id: string, slot: MealSlot) => void;
  onDeleteEntry?: (id: string, slot: MealSlot) => void;
}) {
  const body = <MealRowBody row={row} slot={slot} onPressRow={onPressRow} />;
  if (!onDeleteEntry) return body;
  // Swipe left to reveal a destructive Delete (iOS-standard). Tapping it removes
  // the entry immediately (optimistic — re-loggable); the container owns the
  // command + reflect.
  return (
    <ReanimatedSwipeable
      testID={`fuel-entry-swipe-${row.id}`}
      renderRightActions={(_progress, _translation, methods) => (
        <DeleteAction
          id={row.id}
          onDelete={() => {
            onDeleteEntry(row.id, slot);
            methods.close();
          }}
        />
      )}
      rightThreshold={40}
      overshootRight={false}
    >
      {body}
    </ReanimatedSwipeable>
  );
}

const GOLD = toneHex("gold");

/**
 * A planned-but-unlogged meal (spec-26 AC 5.1) — dashed gold-tinted row, "Log
 * it" writes it through `useLogPlanMeal` (offline-queueable, AC 5.2). Kept
 * visually distinct from a real logged row: this is an OFFER, not a fact
 * about what was eaten. (Retiring planned rows is PER-178.)
 */
function GhostRow({
  ghost,
  slot,
  onLogGhost,
}: {
  ghost: MealGhostRowVM;
  slot: MealSlot;
  onLogGhost?: (planId: string, planMealId: string, slot: MealSlot) => void;
}) {
  return (
    <View
      testID={`fuel-ghost-${ghost.planMealId}`}
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      gap={10}
      paddingVertical={8}
      borderBottomWidth={1}
      borderColor="$border"
      backgroundColor="transparent"
    >
      <View flexDirection="row" alignItems="center" gap={8} flex={1}>
        <IconSparkles size={13} color={GOLD.base} />
        <View flex={1}>
          <Pill tone="gold" size="xs">
            PLANNED
          </Pill>
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text2"
            numberOfLines={1}
            marginTop={2}
          >
            {ghost.label} · {Math.round(ghost.kcal)} kcal
          </Text>
        </View>
      </View>
      {onLogGhost ? (
        <Btn
          variant="soft"
          tone="gold"
          size="sm"
          icon={<IconPlus size={11} strokeWidth={2.5} />}
          onPress={() => onLogGhost(ghost.planId, ghost.planMealId, slot)}
          testID={`fuel-ghost-log-${ghost.planMealId}`}
        >
          Log it
        </Btn>
      ) : null}
    </View>
  );
}

export function MealLogPresenter({
  slots,
  onAddToMeal,
  onMealOptions,
  onCopyYesterday,
  onEditMeals,
  onPressRow,
  onDeleteEntry,
  onLogGhost,
  testID = "fuel-meal-log",
}: MealLogProps) {
  return (
    <View testID={testID}>
      {slots.map((m) => {
        const empty = m.rows.length === 0 && (m.ghostRows?.length ?? 0) === 0;
        return (
          <View key={m.key} marginTop={18} testID={`fuel-meal-${m.key}`}>
            <View flexDirection="row" alignItems="center" gap={10}>
              <Text
                flex={1}
                fontFamily="$display"
                fontWeight="700"
                fontSize={17}
                lineHeight={22}
                color="$text"
                numberOfLines={1}
                accessibilityRole="header"
              >
                {m.label}
              </Text>
              {m.kcal > 0 ? (
                <Text
                  fontFamily="$mono"
                  fontSize={13}
                  lineHeight={18}
                  fontWeight="600"
                  color="$text2"
                  fontVariant={["tabular-nums"]}
                  testID={`fuel-meal-kcal-${m.key}`}
                >
                  {intl(m.kcal)} kcal
                </Text>
              ) : null}
              <MealHeaderBtn
                label={`Add to ${m.label}`}
                onPress={() => onAddToMeal(m.key)}
                testID={`fuel-meal-add-${m.key}`}
              >
                <IconPlus
                  size={16}
                  strokeWidth={1.75}
                  color={NEUTRAL_HEX.primary}
                />
              </MealHeaderBtn>
              {onMealOptions ? (
                <MealHeaderBtn
                  label={`${m.label} options: copy, save as meal, clear`}
                  onPress={() => onMealOptions(m.key)}
                  testID={`fuel-meal-more-${m.key}`}
                >
                  <IconMore
                    size={16}
                    strokeWidth={1.75}
                    color={NEUTRAL_HEX.text2}
                  />
                </MealHeaderBtn>
              ) : null}
            </View>
            {m.macroLine ? (
              <Text
                fontFamily="$mono"
                fontSize={11.5}
                color="$text3"
                fontVariant={["tabular-nums"]}
                marginTop={2}
                testID={`fuel-meal-macros-${m.key}`}
              >
                {m.macroLine}
              </Text>
            ) : null}
            {m.rows.map((row) => (
              <MealRow
                key={row.id}
                row={row}
                slot={m.slot}
                onPressRow={onPressRow}
                onDeleteEntry={onDeleteEntry}
              />
            ))}
            {(m.ghostRows ?? []).map((ghost) => (
              <GhostRow
                key={ghost.planMealId}
                ghost={ghost}
                slot={m.slot}
                onLogGhost={onLogGhost}
              />
            ))}
            {empty && m.copyLabel && onCopyYesterday ? (
              <View marginTop={8}>
                <Chip
                  label={m.copyLabel}
                  icon={
                    <Copy
                      size={14}
                      strokeWidth={1.75}
                      color={NEUTRAL_HEX.text2}
                    />
                  }
                  onPress={() => onCopyYesterday(m.key)}
                  testID={`fuel-meal-copy-${m.key}`}
                />
              </View>
            ) : null}
            {empty && m.note ? (
              <Text
                fontFamily="$body"
                fontSize={13}
                lineHeight={18}
                color="$text3"
                marginTop={6}
                testID={`fuel-meal-note-${m.key}`}
              >
                {m.note}
              </Text>
            ) : null}
          </View>
        );
      })}
      {onEditMeals ? (
        <View marginTop={16}>
          <Chip
            label="Add or edit meals"
            icon={
              <IconPlus
                size={14}
                strokeWidth={1.75}
                color={NEUTRAL_HEX.text2}
              />
            }
            onPress={onEditMeals}
            height={40}
            testID="fuel-edit-meals"
          />
        </View>
      ) : null}
    </View>
  );
}

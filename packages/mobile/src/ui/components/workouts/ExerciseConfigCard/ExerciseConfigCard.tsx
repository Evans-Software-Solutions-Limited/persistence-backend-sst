import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { Pressable, useWindowDimensions } from "react-native";

import { IconBtn, RepRange } from "@/ui/components/foundation";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  IconAlert,
  IconChevronD,
  IconChevronUp,
  IconMinus,
  IconPlus,
  IconTrash,
  IconX,
} from "@/ui/components/icons";
import {
  numberColumn,
  STACK_FROM,
} from "@/ui/components/workouts/numberColumn";
import {
  SupersetClose,
  SupersetHeader,
  SupersetSide,
} from "@/ui/components/workouts/SupersetMark";
import {
  MAX_SETS,
  prescriptionSummary,
  type SetRepRange,
} from "@/domain/services/setTargets.service";
import type { SetRangePatch } from "@/ui/hooks/useWorkoutForm";
import { parseTypedInteger } from "@/shared/utils/typed-number";
import { useT } from "@/ui/hooks/useT";

/**
 * <ExerciseConfigCard> — one exercise in Create / Edit workout, with the
 * shared set editor (PER-139, canvas C5f; the same editor the coach uses
 * through `?ctx=coach`).
 *
 * Expanded: Set 1, 2, 3… each with its own rep range, `[8] – [10]` (the
 * pre-PER-139 `RepRange` fields, now per set; the same number in both is an
 * exact target), then Add set, "Same reps for all" and Rest. Collapsed:
 * "3 sets · 8–10, 10–12, 12". The prescription has no weight; last time's
 * weights show as a hint only.
 *
 * An exercise saved with only the old range (`set_reps` null) shows its
 * range on every set ("8–12") and is left exactly as saved until a set's
 * reps change, which turns it into per-set ranges (the reducer's job).
 *
 * Supersets: the set count and rest are shared, so a member after the lead
 * shows the lead's rest, can't add or remove sets, and reads "Inherited from
 * superset"; each member still sets its own reps per set.
 *
 * Flat since PER-261 (canvas FW2): no box, a line under each exercise, one
 * line down the side of a superset, and red lines above and below an exercise
 * Save can't accept.
 */

interface ExerciseConfigCardProps {
  readonly exercise: any; // the form row (`WorkoutFormExercise`)
  readonly index: number;
  readonly onRemove: () => void;
  /** Rest (and any other single field): `("rest_seconds", 90)`. */
  readonly onConfigChange: (field: string, value: number) => void;
  readonly isSupersetStart?: boolean;
  readonly isSupersetEnd?: boolean;
  readonly supersetGroupNumber?: number;
  /**
   * Display letter (A/B/C…) for the superset group, assigned by the parent in
   * appearance order so the badge matches the detail screen's centred pill.
   * Falls back to the raw group number if absent.
   */
  readonly supersetLetter?: string;

  readonly supersetLeadExercise?: any;
  /** Expanded shows the set editor; collapsed shows the summary line. */
  readonly expanded?: boolean;
  readonly onToggleExpanded?: () => void;
  /**
   * A set's bottom (`min`) or top (`max`) changed. Typed values arrive as
   * numbers (an emptied bottom as 0, so Save can flag it); an emptied top
   * arrives as `max: null`, which makes the set an exact number again.
   */
  readonly onSetRange?: (setIndex: number, patch: SetRangePatch) => void;
  readonly onAddSet?: () => void;
  readonly onRemoveSet?: (setIndex: number) => void;
  readonly onSameRepsForAll?: () => void;
  /** "Last time 92.5 kg × 8, 6, 6, 5", or nothing for a first time. */
  readonly lastTimeHint?: string | null;
  /** Save's message for this exercise (sets or reps out of range). */
  readonly error?: string | null;
}

const REST_STEP_SECONDS = 15;

/** 150 → "2:30". */
export function formatRest(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function ExerciseConfigCard({
  exercise,
  index,
  onRemove,
  onConfigChange,
  isSupersetStart = false,
  isSupersetEnd = false,
  supersetGroupNumber,
  supersetLetter,
  supersetLeadExercise,
  expanded = true,
  onToggleExpanded,
  onSetRange,
  onAddSet,
  onRemoveSet,
  onSameRepsForAll,
  lastTimeHint,
  error,
}: ExerciseConfigCardProps) {
  const t = useT();
  const { color, pick } = usePalette();
  const isInSuperset =
    isSupersetStart ||
    isSupersetEnd ||
    (exercise.superset_group !== undefined && exercise.superset_group !== null);
  const shouldDisableSharedFields = isInSuperset && !isSupersetStart;

  const setRanges: SetRepRange[] | null = Array.isArray(exercise.set_reps)
    ? exercise.set_reps
    : null;
  const setCount = setRanges
    ? setRanges.length
    : Math.max(1, Number(exercise.target_sets) || 1);
  const restVal: number = shouldDisableSharedFields
    ? (supersetLeadExercise?.rest_seconds ?? exercise.rest_seconds)
    : exercise.rest_seconds;
  const summary = prescriptionSummary({
    setRanges,
    targetSets: setCount,
    targetRepsMin: exercise.target_reps_min,
    targetRepsMax: exercise.target_reps_max,
  });
  const name: string = exercise.exercise_name;

  /** A set's range (an old range shows on every set). */
  const rangeAt = (i: number): SetRepRange =>
    setRanges?.[i] ?? {
      min: Number(exercise.target_reps_min) || 0,
      max: Number(exercise.target_reps_max) || 0,
    };
  const toNumber = (text: string): number | null => {
    if (text.trim() === "") return null;
    return parseTypedInteger(text) ?? 0;
  };

  const { fontScale } = useWindowDimensions();
  /** Larger text: "Set 1" on one line, its reps on the next (canvas FW4c). */
  const stacked = fontScale >= STACK_FROM;
  const startsSuperset = isInSuperset && isSupersetStart;
  const endsSuperset = isInSuperset && isSupersetEnd;

  const renderSet = (i: number) => {
    const range = rangeAt(i);
    const setLabel = (
      <Text
        fontFamily="$mono"
        fontWeight="600"
        fontSize={12.5}
        lineHeight={18}
        color="$text2"
        minWidth={44}
      >
        {t("train:workout.card.set", { number: i + 1 })}
      </Text>
    );
    const reps = (
      <>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={16}
          color="$text3"
          flex={1}
        >
          {t("train:workout.card.reps")}
        </Text>
        <View
          flexDirection="row"
          width={Math.round(112 * Math.min(Math.max(fontScale, 1), 1.6))}
        >
          <RepRange
            label={null}
            min={range.min}
            max={range.max}
            // Typing commits each number as it lands; an emptied
            // field commits on blur (bottom → 0 for Save to flag,
            // top → exact number).
            onMin={(text) => {
              const n = toNumber(text);
              if (n !== null) onSetRange?.(i, { min: n });
            }}
            onMax={(text) => {
              const n = toNumber(text);
              if (n !== null) onSetRange?.(i, { max: n });
            }}
            onMinBlur={(text) => {
              if (toNumber(text) === null) {
                onSetRange?.(i, { min: 0 });
              }
            }}
            onMaxBlur={(text) => {
              if (toNumber(text) === null) {
                onSetRange?.(i, { max: null });
              }
            }}
            minTestID={`set-${i}-min`}
            maxTestID={`set-${i}-max`}
            // On their own line they sit just under the remove button.
            tapRoomAbove={stacked ? (STACKED_ROW - TOUCH) / 2 : undefined}
            minAccessibilityLabel={t("train:workout.card.repsFrom", {
              number: i + 1,
            })}
            maxAccessibilityLabel={t("train:workout.card.repsTo", {
              number: i + 1,
            })}
          />
        </View>
      </>
    );
    const canRemove = setCount > 1 && !shouldDisableSharedFields;
    const remove = canRemove ? (
      <IconBtn
        icon={<IconX size={12} strokeWidth={2.5} />}
        tone="ghost"
        size={TOUCH}
        onPress={() => onRemoveSet?.(i)}
        accessibilityLabel={t("train:workout.card.removeSet", {
          number: i + 1,
        })}
        testID={`set-${i}-remove`}
      />
    ) : null;
    return (
      <View
        key={i}
        borderTopWidth={1}
        borderColor="$border"
        testID={`set-row-${i}`}
      >
        <View
          flexDirection="row"
          alignItems="center"
          gap={8}
          minHeight={stacked ? STACKED_ROW : TOUCH}
          marginRight={canRemove ? -ICON_INSET : 0}
        >
          {setLabel}
          {stacked ? <View flex={1} /> : reps}
          {remove}
        </View>
        {stacked ? (
          <View
            flexDirection="row"
            alignItems="center"
            gap={8}
            paddingBottom={12}
          >
            {reps}
          </View>
        ) : null}
      </View>
    );
  };

  const card = (
    <View
      paddingTop={6}
      paddingBottom={expanded ? 9 : 6}
      {...(error
        ? {
            // Red lines instead of a red box. The top one covers the line of
            // the exercise before.
            marginTop: -1,
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: "$errorLine",
          }
        : {
            // The last of a superset ends in the superset's own line.
            borderBottomWidth: endsSuperset ? 0 : 1,
            borderColor: isInSuperset ? "$border2" : "$border3",
          })}
      testID="exercise-card"
    >
      <View
        flexDirection="row"
        alignItems="center"
        minHeight={52}
        marginRight={-ICON_INSET}
      >
        <Text
          fontFamily="$mono"
          fontWeight="700"
          fontSize={14}
          lineHeight={20}
          color={isInSuperset ? "$primaryText" : "$text3"}
          minWidth={numberColumn(fontScale)}
        >
          {index + 1}
        </Text>
        <Pressable
          style={{ flex: 1, minHeight: TOUCH, justifyContent: "center" }}
          onPress={onToggleExpanded}
          disabled={!onToggleExpanded}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${name}, ${summary}`}
          accessibilityHint={
            expanded
              ? t("train:workout.card.hidesSets")
              : t("train:workout.card.showsSets")
          }
          testID="exercise-header"
        >
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={16}
            lineHeight={21}
            color="$text"
          >
            {name}
          </Text>
          {!expanded ? (
            <Text
              fontFamily="$mono"
              fontSize={12}
              lineHeight={16}
              color="$text3"
              marginTop={2}
              testID="set-summary"
            >
              {summary}
            </Text>
          ) : null}
        </Pressable>
        {onToggleExpanded ? (
          <IconBtn
            icon={
              expanded ? (
                <IconChevronUp size={16} />
              ) : (
                <IconChevronD size={16} />
              )
            }
            tone="ghost"
            size={TOUCH}
            onPress={onToggleExpanded}
            accessibilityLabel={
              expanded
                ? t("train:workout.card.collapse", { name })
                : t("train:workout.card.expand", { name })
            }
            testID="toggle-button"
          />
        ) : null}
        <IconBtn
          icon={<IconTrash size={16} />}
          tone="ghost"
          size={TOUCH}
          onPress={onRemove}
          accessibilityLabel={t("train:workout.card.removeExercise")}
          testID="remove-button"
        />
      </View>

      {expanded ? (
        <View>
          {lastTimeHint ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              color="$text3"
              paddingBottom={8}
              testID="last-time-hint"
            >
              {lastTimeHint}
            </Text>
          ) : null}

          {Array.from({ length: setCount }, (_, i) => renderSet(i))}

          <View
            flexDirection="row"
            alignItems="center"
            columnGap={6}
            flexWrap="wrap"
            paddingTop={3}
            borderTopWidth={1}
            borderColor="$border"
          >
            <Chip
              label={t("train:workout.card.addSet")}
              icon={
                <IconPlus
                  size={12}
                  strokeWidth={2.5}
                  color={color.$primaryText}
                />
              }
              disabled={shouldDisableSharedFields || setCount >= MAX_SETS}
              onPress={onAddSet}
              testID="add-set"
            />
            <Chip
              label={t("train:workout.card.sameReps")}
              disabled={setCount < 2}
              onPress={onSameRepsForAll}
              testID="same-reps"
            />
            <View flex={1} />
            <View
              flexDirection="row"
              alignItems="center"
              marginRight={-REST_INSET}
              opacity={shouldDisableSharedFields ? 0.55 : 1}
            >
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={16}
                color="$text3"
                marginRight={4 - REST_INSET}
              >
                {t("train:workout.card.rest")}
              </Text>
              <RestStep
                icon={<IconMinus size={11} strokeWidth={2.5} />}
                disabled={shouldDisableSharedFields || restVal <= 0}
                onPress={() =>
                  onConfigChange(
                    "rest_seconds",
                    Math.max(0, exercise.rest_seconds - REST_STEP_SECONDS),
                  )
                }
                label={t("train:workout.card.lessRest")}
                testID="rest-dec"
              />
              <Text
                fontFamily="$mono"
                fontWeight="600"
                fontSize={13}
                lineHeight={18}
                color="$text"
                minWidth={34}
                marginHorizontal={4 - REST_INSET}
                textAlign="center"
                pointerEvents="none"
                testID="rest-value"
              >
                {formatRest(restVal)}
              </Text>
              <RestStep
                icon={<IconPlus size={11} strokeWidth={2.5} />}
                disabled={shouldDisableSharedFields}
                onPress={() =>
                  onConfigChange(
                    "rest_seconds",
                    exercise.rest_seconds + REST_STEP_SECONDS,
                  )
                }
                label={t("train:workout.card.moreRest")}
                testID="rest-inc"
              />
            </View>
          </View>

          {shouldDisableSharedFields ? (
            <Text
              fontFamily="$body"
              fontSize={9.5}
              lineHeight={13}
              color={pick("$text4", "$text3")}
              textAlign="right"
              paddingBottom={3}
            >
              {t("train:workout.card.inherited")}
            </Text>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <View
          flexDirection="row"
          alignItems="center"
          gap={6}
          paddingTop={expanded ? 0 : 6}
          paddingBottom={expanded ? 5 : 2}
        >
          <IconAlert size={14} color={color.$errorText} />
          <Text
            flex={1}
            fontFamily="$body"
            fontWeight="500"
            fontSize={12.5}
            lineHeight={17}
            color="$errorText"
            testID="exercise-error"
          >
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );

  if (!isInSuperset) return card;
  // Each member draws its own piece of the line down the side; the editor
  // stacks them with no gap, so the pieces read as one line.
  return (
    <View
      {...(endsSuperset
        ? { paddingBottom: 16, borderBottomWidth: 1, borderColor: "$border3" }
        : null)}
    >
      {startsSuperset ? (
        <View paddingTop={16} paddingBottom={4}>
          <SupersetHeader
            label={t("train:workout.card.supersetPill", {
              letter: supersetLetter ?? supersetGroupNumber,
            })}
          />
        </View>
      ) : null}
      <SupersetSide testID="superset-side">{card}</SupersetSide>
      {endsSuperset ? (
        <View paddingTop={4}>
          <SupersetClose />
        </View>
      ) : null}
    </View>
  );
}

/** Every control's box is at least this big, however small it is drawn. */
const TOUCH = 44;
/** "Set 1" and its remove button, when the reps are on the next line. */
const STACKED_ROW = 48;
/** How far a 44pt icon box reaches past the edge, to line its icon up. */
const ICON_INSET = 10;
const REST_SIZE = 26;
/** The clear space around a rest button inside its 44pt box. */
const REST_INSET = (TOUCH - REST_SIZE) / 2;

/** Less or more rest: a 26pt circle in a 44pt box. */
function RestStep({
  icon,
  label,
  disabled,
  onPress,
  testID,
}: {
  icon: ReactNode;
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: false }}
      testID={testID}
      style={({ pressed }) => ({
        width: TOUCH,
        height: TOUCH,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <IconBtn icon={icon} tone="neutral" size={REST_SIZE} />
    </Pressable>
  );
}

/** A small pill button (canvas `.chip`): Add set, Same reps for all. */
function Chip({
  label,
  icon,
  disabled = false,
  onPress,
  testID,
}: {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      testID={testID}
      style={{ minHeight: TOUCH, justifyContent: "center" }}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={5}
        minHeight={30}
        paddingVertical={4}
        paddingHorizontal={11}
        borderRadius={9999}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface3"
        opacity={disabled ? 0.45 : 1}
      >
        {icon}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={12}
          lineHeight={16}
          color="$text2"
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

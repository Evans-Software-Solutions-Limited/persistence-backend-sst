/**
 * ActiveSupersetExerciseRow — the per-peer mini-row inside one
 * `SET N` block of `ActiveSupersetRow`.
 *
 * Ported 1:1 from `persistence-mobile/components/workouts/
 * ActiveSupersetRow/ActiveSupersetExerciseRow.tsx`. Four columns on a
 * row: exercise name (with swap + remove icons gated to setNumber=1
 * by the parent), previous-set chip, reps input, weight input.
 *
 * The parent `ActiveSupersetRow` finds the matching `ExerciseSet` per
 * (peer, setNumber) and passes it in as `currentSet`; this row stays
 * a presentation primitive and forwards `onUpdateSet` patches up.
 *
 * Spec: persistence-mobile/components/workouts/ActiveSupersetRow
 *       specs/05-active-session/requirements.md STORY-005
 */

import React, { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type TextInputInstance,
} from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { focusNextInput } from "@/ui/components/foundation/KeyboardToolbar";
import { useLanguage, useT } from "@/ui/hooks/useT";
import { IconSwap, IconTrash } from "@/ui/components/icons";
import { GEIST_MONO_FAMILY } from "@/ui/theme/fonts";
import { color } from "@/ui/theme/tokens";
import type { ExerciseSet } from "@/domain/models/session";
import {
  weightInUnit,
  weightInputToKg,
  exceedsSetWeightMax,
  weightToInputText,
  plainNumber,
  type WeightUnit,
} from "@/shared/utils";
import { parseTypedInteger } from "@/shared/utils/typed-number";

export type ActiveSupersetExerciseRowProps = {
  exerciseName: string;
  sessionExerciseId: string;
  setNumber: number;
  currentSet?: ExerciseSet;
  previousSet?: { weightKg: number; reps: number };
  /**
   * Display-unit preference for the previous-set chip AND the weight input,
   * which shows and accepts the weight in this unit and stores kg (PER-98).
   * Defaults to "kg".
   */
  weightUnit?: WeightUnit;
  onUpdateSet: (patch: Partial<Pick<ExerciseSet, "weightKg" | "reps">>) => void;
  onFillPrevious: () => void;
  showSwap?: boolean;
  onSwap?: () => void;
  showRemove?: boolean;
  onRemove?: () => void;
  /** The weight field is the last input on screen: Done closes the keyboard. */
  lastField?: boolean;
};

export function ActiveSupersetExerciseRow({
  exerciseName,
  sessionExerciseId,
  setNumber,
  currentSet,
  previousSet,
  weightUnit = "kg",
  onUpdateSet,
  onFillPrevious,
  showSwap = false,
  onSwap,
  showRemove = false,
  onRemove,
  lastField = false,
}: ActiveSupersetExerciseRowProps) {
  const t = useT();
  const language = useLanguage();
  const writtenIn = useRef(language);
  const weightInputRef = useRef<TextInputInstance | null>(null);
  const [repsValue, setRepsValue] = useState(
    currentSet?.reps != null ? plainNumber(currentSet.reps) : "",
  );
  // Shown and typed in the display unit, stored in kg (PER-98).
  const [weightValue, setWeightValue] = useState(() =>
    weightToInputText(currentSet?.weightKg ?? null, weightUnit),
  );

  // Reset local state when the underlying set data changes (e.g. after
  // tapping the previous-set chip to fill values, or after a paired
  // remove renumbers the surviving sets).
  useEffect(() => {
    setRepsValue(currentSet?.reps != null ? plainNumber(currentSet.reps) : "");
    // Text written in the other language is never kept: "1.125" reads as 1125
    // in German.
    const sameLanguage = writtenIn.current === language;
    writtenIn.current = language;
    const storedKg = currentSet?.weightKg ?? null;
    setWeightValue((current) =>
      sameLanguage && weightInputToKg(current, weightUnit) === storedKg
        ? current
        : weightToInputText(storedKg, weightUnit),
    );
  }, [currentSet?.reps, currentSet?.weightKg, weightUnit, language]);

  const handleRepsChange = (text: string) => {
    setRepsValue(text);
    if (text === "") {
      onUpdateSet({ reps: null });
      return;
    }
    const parsed = parseTypedInteger(text);
    if (parsed !== null) onUpdateSet({ reps: parsed });
  };

  const handleWeightChange = (text: string) => {
    const kg = weightInputToKg(text, weightUnit);
    // Same cap as SetLogger: refuse a keystroke past what can be stored.
    if (kg !== null && exceedsSetWeightMax(kg)) return;
    setWeightValue(text);
    if (text === "") {
      onUpdateSet({ weightKg: null });
      return;
    }
    if (kg !== null) onUpdateSet({ weightKg: kg });
  };

  return (
    <View
      style={styles.row}
      testID={`superset-row-${sessionExerciseId}-${setNumber}`}
    >
      <View style={[styles.column, styles.columnExercise]}>
        <Text
          style={styles.exerciseName}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {exerciseName}
        </Text>
        {showSwap && onSwap && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("train:session.superset.swap", {
              name: exerciseName,
            })}
            onPress={onSwap}
            style={styles.swapButton}
            testID={`superset-row-${sessionExerciseId}-swap`}
          >
            <IconSwap size={15} color={color.$text3} />
          </TouchableOpacity>
        )}
        {showRemove && onRemove && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("train:session.superset.removeExercise", {
              name: exerciseName,
            })}
            onPress={onRemove}
            style={styles.removeButton}
            testID={`superset-row-${sessionExerciseId}-remove-exercise`}
          >
            <IconTrash size={15} color={color.$error} />
          </TouchableOpacity>
        )}
      </View>

      <View style={[styles.column, styles.columnPrevious]}>
        {previousSet ? (
          <TouchableOpacity
            onPress={onFillPrevious}
            testID={`superset-row-${sessionExerciseId}-${setNumber}-previous`}
          >
            <Text
              style={styles.previousText}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {t("train:session.set.previous", {
                reps: previousSet.reps,
                weight: plainNumber(
                  weightInUnit(previousSet.weightKg, weightUnit),
                ),
                unit: weightUnit,
              })}
            </Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.previousPlaceholder}>-</Text>
        )}
      </View>

      <TextInput
        style={[styles.input, styles.column, styles.columnReps]}
        value={repsValue}
        onChangeText={handleRepsChange}
        keyboardType="number-pad"
        returnKeyType="next"
        // Keep the keyboard up across the reps → weight hop (see SetLogger).
        blurOnSubmit={false}
        onSubmitEditing={() => weightInputRef.current?.focus()}
        selectTextOnFocus
        placeholder="-"
        placeholderTextColor={color.$text4}
        testID={`superset-row-${sessionExerciseId}-${setNumber}-reps`}
      />

      <TextInput
        ref={weightInputRef}
        style={[styles.input, styles.column, styles.columnWeight]}
        value={weightValue}
        onChangeText={handleWeightChange}
        keyboardType="decimal-pad"
        // Next goes on to the next peer's reps in this set, then the next set;
        // the last field on screen has Done, which closes the keyboard.
        returnKeyType={lastField ? "done" : "next"}
        blurOnSubmit={lastField}
        onSubmitEditing={lastField ? undefined : focusNextInput}
        selectTextOnFocus
        placeholder="-"
        placeholderTextColor={color.$text4}
        testID={`superset-row-${sessionExerciseId}-${setNumber}-weight`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: color.$border,
  },
  column: {
    justifyContent: "center",
  },
  columnExercise: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flex: 3,
  },
  exerciseName: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text,
    flex: 1,
    flexShrink: 1,
    textAlign: "left",
  },
  swapButton: { padding: 4 },
  removeButton: { padding: 4 },
  columnPrevious: {
    flex: 2.5,
    alignItems: "center",
  },
  previousText: {
    fontFamily: GEIST_MONO_FAMILY,
    fontSize: 12,
    fontWeight: "600",
    color: color.$primary,
    textAlign: "center",
  },
  previousPlaceholder: {
    fontFamily: GEIST_MONO_FAMILY,
    fontSize: 12,
    color: color.$text4,
    textAlign: "center",
  },
  input: {
    backgroundColor: color.$surface2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: color.$border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontFamily: GEIST_MONO_FAMILY,
    fontSize: 13,
    color: color.$text,
    textAlign: "center",
  },
  // Fixed-width fields (not greedy flex) — same fix as the normal set row, so
  // the inputs don't balloon and the exercise/PREV columns keep their room.
  columnReps: { width: 62 },
  columnWeight: { width: 62 },
});

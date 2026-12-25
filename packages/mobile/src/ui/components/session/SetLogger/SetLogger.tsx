/**
 * SetLogger — single-set entry row, 1:1 port of legacy
 * `persistence-mobile/components/workouts/ActiveSetRow/ActiveSetRow.tsx`.
 *
 * Layout: SET # | Previous (tap-to-fill) | reps | kg | trash. Trash is
 * always visible (legacy `:94-99`) — there is no Mark-Complete affordance
 * in legacy and the V2 redesign that gated trash behind isCompleted is
 * removed. RPE input is also removed; legacy has only reps + weight.
 *
 * Spec: persistence-mobile/components/workouts/ActiveSetRow/ActiveSetRow.tsx
 */

import React, { useEffect, useRef, useState } from "react";
import {
  Text,
  TouchableOpacity,
  View,
  type TextInputInstance,
} from "react-native";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { focusNextInput } from "@/ui/components/foundation/KeyboardToolbar";
import { useT } from "@/ui/hooks/useT";
import { useStyles } from "./styles";
import { IconX } from "@/ui/components/icons";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import type { ExerciseSet } from "@/domain/models/session";
import {
  weightInUnit,
  weightInputToKg,
  exceedsSetWeightMax,
  weightToInputText,
  plainNumber,
  type WeightUnit,
} from "@/shared/utils";
import {
  activityDistanceFromMeters,
  activityDistanceToMeters,
  formatDurationInput,
  jumpDistanceFromMeters,
  jumpDistanceToMeters,
  parseDurationInput,
} from "@/shared/utils/activityUnits";
import {
  parseTypedInteger,
  parseTypedNumber,
} from "@/shared/utils/typed-number";

/** Delivery of a set logged for someone else (PER-60 partner view). */
export type SetSyncState = "saved" | "sending" | "notsent" | "none";

const useSyncDotColours = themed(({ color, pick }) => ({
  saved: color.$successLine,
  sending: color.$primaryLine,
  notsent: color.$emberLine,
  none: pick(color.$surface3, color.$controlLine),
}));

const SYNC_LABEL = {
  saved: "train:session.set.saved",
  sending: "train:session.set.sending",
  notsent: "train:session.set.notSent",
  none: "train:session.set.notLogged",
} as const;

export type SetLoggerProps = {
  readOnly?: boolean;
  hideRemove?: boolean;
  /** Draws the canvas status dot beside the set number. Absent on your own sets. */
  syncState?: SetSyncState;
  /** Called when reps or weight loses focus. */
  onCommit?: () => void;
  set: ExerciseSet;
  /** 1-based display position. */
  setNumber: number;
  /**
   * The set's target reps ("8–10", "10"), shown as the reps field's
   * placeholder. A hint only: it is never typed in or saved (Brad, 11 Dec).
   */
  targetReps?: string;
  /** Weight + reps from the previous set on the same exercise (for quick-fill). */
  previous: { weightKg: number; reps: number } | null;
  /**
   * Display-unit preference for the previous-set chip AND the weight input,
   * which shows and accepts the weight in this unit and stores kg (PER-98:
   * the column header already said LB while the field read and wrote kg).
   * Defaults to "kg".
   */
  weightUnit?: WeightUnit;
  preferredUnits?: "metric" | "imperial";
  trackingMode?: "strength" | "cardio" | "plyometric";
  onChange: (
    patch: Partial<
      Pick<
        ExerciseSet,
        "weightKg" | "reps" | "durationSeconds" | "distanceMeters"
      >
    >,
  ) => void;
  onRemove: () => void;
  onFillPrevious: () => void;
  /**
   * This set's second field is the last input on screen: its key reads Done
   * and closes the keyboard instead of Next (there is nothing to move on to).
   */
  lastField?: boolean;
};

const toInputString = (n: number | null): string =>
  n == null ? "" : plainNumber(n);

export function SetLogger(props: SetLoggerProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const syncDotColours = useSyncDotColours();
  const weightUnit = props.weightUnit ?? "kg";
  const preferredUnits = props.preferredUnits ?? "metric";
  const trackingMode = props.trackingMode ?? "strength";
  const [reps, setReps] = useState(toInputString(props.set.reps));
  const [weightText, setWeightText] = useState(() =>
    weightToInputText(props.set.weightKg, weightUnit),
  );
  const [duration, setDuration] = useState(
    formatDurationInput(props.set.durationSeconds),
  );
  const [distance, setDistance] = useState(() => {
    if (props.set.distanceMeters == null) return "";
    const value =
      trackingMode === "plyometric"
        ? jumpDistanceFromMeters(props.set.distanceMeters, preferredUnits)
        : activityDistanceFromMeters(props.set.distanceMeters, preferredUnits);
    return plainNumber(Number(value.toFixed(2)));
  });
  useRewriteNumbers((again) => {
    setWeightText(again);
    setDistance(again);
  });
  const weightInputRef = useRef<TextInputInstance | null>(null);
  const durationInputFocusedRef = useRef(false);
  const distanceInputFocusedRef = useRef(false);

  useEffect(() => {
    setReps(toInputString(props.set.reps));
    // Keep what the user is typing ("100.") when it already means the
    // stored kg; otherwise show the stored weight in the display unit.
    setWeightText((current) =>
      weightInputToKg(current, weightUnit) === props.set.weightKg
        ? current
        : weightToInputText(props.set.weightKg, weightUnit),
    );
  }, [props.set.reps, props.set.weightKg, weightUnit]);

  useEffect(() => {
    // Commands echo each valid keystroke back through SQLite. Do not replace
    // the user's in-progress text (for example `2`, `25:3`, `1.`) with that
    // canonical echo while the field is focused; canonicalise on blur instead.
    if (!durationInputFocusedRef.current) {
      setDuration(formatDurationInput(props.set.durationSeconds));
    }
    if (distanceInputFocusedRef.current) return;
    if (props.set.distanceMeters == null) {
      setDistance("");
    } else {
      const value =
        trackingMode === "plyometric"
          ? jumpDistanceFromMeters(props.set.distanceMeters, preferredUnits)
          : activityDistanceFromMeters(
              props.set.distanceMeters,
              preferredUnits,
            );
      setDistance(plainNumber(Number(value.toFixed(2))));
    }
  }, [
    preferredUnits,
    props.set.distanceMeters,
    props.set.durationSeconds,
    trackingMode,
  ]);

  const handleRepsChange = (text: string) => {
    setReps(text);
    if (text === "") return props.onChange({ reps: null });
    const n = parseTypedInteger(text);
    if (n !== null) props.onChange({ reps: n });
  };

  const handleWeightChange = (text: string) => {
    const kg = weightInputToKg(text, weightUnit);
    // Refuse a keystroke that takes the weight past what can be stored, the
    // way a max length would: the field keeps its last valid value.
    if (kg !== null && exceedsSetWeightMax(kg)) return;
    setWeightText(text);
    if (text === "") return props.onChange({ weightKg: null });
    if (kg !== null) props.onChange({ weightKg: kg });
  };

  const handleDurationChange = (text: string) => {
    setDuration(text);
    if (text === "") return props.onChange({ durationSeconds: null });
    const seconds = parseDurationInput(text);
    props.onChange({ durationSeconds: seconds });
  };

  const handleDistanceChange = (text: string) => {
    setDistance(text);
    if (text === "") return props.onChange({ distanceMeters: null });
    const value = parseTypedNumber(text);
    if (value === null || value < 0)
      return props.onChange({ distanceMeters: null });
    props.onChange({
      distanceMeters:
        trackingMode === "plyometric"
          ? jumpDistanceToMeters(value, preferredUnits)
          : activityDistanceToMeters(value, preferredUnits),
    });
  };

  return (
    <View style={styles.row} testID={`set-logger-${props.set.id}`}>
      {props.syncState ? (
        <View style={[styles.setNumber, styles.setNumberWithDot]}>
          <View
            style={[
              styles.syncDot,
              { backgroundColor: syncDotColours[props.syncState] },
            ]}
            accessibilityRole="image"
            accessibilityLabel={t(SYNC_LABEL[props.syncState])}
            testID={`set-logger-sync-${props.syncState}`}
          />
          <Text style={styles.setNumberText}>{props.setNumber}</Text>
        </View>
      ) : (
        <Text style={styles.setNumber}>{props.setNumber}</Text>
      )}

      {props.previous ? (
        <TouchableOpacity
          disabled={props.readOnly}
          onPress={props.readOnly ? undefined : props.onFillPrevious}
          style={styles.previousContainer}
          testID="set-logger-fill-previous"
        >
          <Text
            style={styles.previousText}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {t("train:session.set.previous", {
              reps: props.previous.reps,
              weight: plainNumber(
                weightInUnit(props.previous.weightKg, weightUnit),
              ),
              unit: weightUnit,
            })}
          </Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.previousDisabled}>—</Text>
      )}

      <TextInput
        editable={!props.readOnly}
        style={[styles.input, styles.repsInput]}
        value={trackingMode === "cardio" ? duration : reps}
        onChangeText={
          props.readOnly
            ? undefined
            : trackingMode === "cardio"
              ? handleDurationChange
              : handleRepsChange
        }
        keyboardType={
          trackingMode === "cardio" ? "numbers-and-punctuation" : "number-pad"
        }
        placeholder={
          trackingMode === "cardio"
            ? t("train:session.set.duration")
            : props.targetReps
        }
        placeholderTextColor={color.$placeholder}
        // Typing over a pre-filled number replaces it instead of appending.
        selectTextOnFocus
        onFocus={() => {
          durationInputFocusedRef.current = trackingMode === "cardio";
        }}
        onBlur={() => {
          durationInputFocusedRef.current = false;
          props.onCommit?.();
          if (trackingMode === "cardio") {
            setDuration(formatDurationInput(props.set.durationSeconds));
          }
        }}
        returnKeyType="next"
        // `blurOnSubmit={false}` keeps the keyboard open across the
        // reps → weight focus hop. The default is `true` for single-
        // line TextInputs, which blurs the field on submit BEFORE the
        // onSubmitEditing callback transfers focus — iOS sees a no-
        // focused-input window and dismisses the keyboard, then re-
        // shows it when the weight input gains focus, producing a
        // visible content jump-down-and-back-up.
        blurOnSubmit={false}
        onSubmitEditing={() => weightInputRef.current?.focus()}
        testID={
          trackingMode === "cardio" ? "set-logger-duration" : "set-logger-reps"
        }
      />

      <TextInput
        editable={!props.readOnly}
        ref={weightInputRef}
        style={[styles.input, styles.weightInput]}
        value={trackingMode === "strength" ? weightText : distance}
        onChangeText={
          props.readOnly
            ? undefined
            : trackingMode === "strength"
              ? handleWeightChange
              : handleDistanceChange
        }
        keyboardType="decimal-pad"
        selectTextOnFocus
        onFocus={() => {
          distanceInputFocusedRef.current = trackingMode !== "strength";
        }}
        onBlur={() => {
          distanceInputFocusedRef.current = false;
          props.onCommit?.();
          if (trackingMode === "strength") return;
          if (props.set.distanceMeters == null) {
            setDistance("");
            return;
          }
          const value =
            trackingMode === "plyometric"
              ? jumpDistanceFromMeters(props.set.distanceMeters, preferredUnits)
              : activityDistanceFromMeters(
                  props.set.distanceMeters,
                  preferredUnits,
                );
          setDistance(plainNumber(Number(value.toFixed(2))));
        }}
        // Next carries on to the next set's reps (then the next exercise),
        // which lives in another SetLogger, so focus moves through the
        // keyboard controller rather than a ref. The keyboard stays up for
        // the hop; Done on the last field on screen (or a tap elsewhere, or
        // the iOS < 26 toolbar's Done) closes it, and every value is already
        // saved by `onChange` as it is typed.
        returnKeyType={props.lastField ? "done" : "next"}
        blurOnSubmit={props.lastField === true}
        onSubmitEditing={props.lastField ? undefined : focusNextInput}
        testID={
          trackingMode === "strength"
            ? "set-logger-weight"
            : "set-logger-distance"
        }
      />

      <View style={styles.trashContainer}>
        {!props.readOnly && !props.hideRemove && (
          <TouchableOpacity
            onPress={props.onRemove}
            testID="set-logger-remove"
            accessibilityLabel={t("train:session.set.remove")}
          >
            <IconX size={12} color={color.$errorText} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

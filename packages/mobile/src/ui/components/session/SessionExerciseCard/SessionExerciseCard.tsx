/**
 * SessionExerciseCard — exercise header + column-header strip + list
 * of SetLogger rows + "ADD NEW SET" / "START {N}S REST" buttons. (M3,
 * Story-002 / Story-003 / Story-004.)
 *
 * 1:1 port of legacy
 * `persistence-mobile/components/workouts/ActiveExerciseRow/ActiveExerciseRow.tsx`.
 * NOT a card — the legacy row is flush in the parent ScrollView with no
 * background, padding, or shadow. The V2 ExerciseProgress pill and
 * QuickFillSuggestion banner are also dropped (legacy has neither — the
 * per-row `Previous` cell tap-to-fill in SetLogger is the only quick-fill
 * affordance).
 *
 * Spec: persistence-mobile/components/workouts/ActiveExerciseRow/ActiveExerciseRow.tsx
 */

import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { SetLogger, type SetSyncState } from "../SetLogger";
import { styles } from "./styles";
import {
  IconDumbbell,
  IconNote,
  IconPlus,
  IconSwap,
  IconTimer,
  IconTrash,
} from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import type { ExerciseSet, SessionExercise } from "@/domain/models/session";
import type { WeightUnit } from "@/shared/utils";
import { formatDurationInput } from "@/shared/utils/activityUnits";
import { setCountLabel } from "@/domain/services/setTargets.service";

export type SessionExerciseCardProps = {
  exercise: SessionExercise;
  /**
   * Cross-session "Previous" hints keyed by setNumber. Populated by the
   * container from the local recent-sets cache. An entry exists only for
   * setNumbers the user has logged before — missing setNumbers render
   * an em-dash. Mirrors legacy `previousSets[]` from user history.
   */
  previousSetsBySetNumber: Record<number, { weightKg: number; reps: number }>;
  /**
   * Display-unit preference for the previous-set chips + the weight
   * column header. The per-set weight TextInput itself is unaffected — it's
   * an input surface (writes kg), not a display label. Defaults to "kg".
   */
  weightUnit?: WeightUnit;
  preferredUnits?: "metric" | "imperial";
  category?: string;
  /** Optional thumbnail URL. A barbell-outline placeholder renders when missing. */
  exerciseImageUrl?: string;
  /**
   * Workout-template metadata. The "{N} sets × {min}-{max} reps" caption
   * renders only when both `targetSets` and `targetRepsMin` are present
   * (Quick Start sessions have no template — caption hidden).
   */
  targetSets?: number;
  targetRepsMin?: number;
  targetRepsMax?: number;
  /**
   * Reps per set (PER-139), one label a set ("10" or a range "8–10").
   * When present the caption reads "3 sets · 8–10, 10, 10 reps" instead
   * of the exercise's range.
   */
  targetSetReps?: readonly string[];
  targetDurationSeconds?: number;
  /** Used to label the START {N}S REST button. */
  restSeconds: number;
  onLogSet: () => void;
  onUpdateSet: (
    setId: string,
    patch: Partial<
      Pick<
        ExerciseSet,
        "weightKg" | "reps" | "rpe" | "durationSeconds" | "distanceMeters"
      >
    >,
  ) => void;
  onRemoveSet: (setId: string) => void;
  onOpenNotes: () => void;
  onSubstitute: () => void;
  onRemoveExercise: () => void;
  /** Absent: the name is not a link (a partner's exercise). */
  onTapExercise?: () => void;
  onStartRest: () => void;
  onSkip?: () => void;
  /**
   * Someone else's exercise (PER-60 partner view): no notes, substitute,
   * remove, rest or per-set remove, which act on your own workout only.
   */
  partner?: boolean;
  /** Partner view without fill-in: values shown, nothing editable or added. */
  readOnly?: boolean;
  /** Replaces the "{N} sets × reps" caption. */
  caption?: string;
  /** Partner rows: delivery state per set id. */
  syncStateBySetId?: Readonly<Record<string, SetSyncState>>;
  onCommitSet?: (setId: string) => void;
  /**
   * This card is the last on screen, so its last set's second field is the
   * screen's last input (Done instead of Next).
   */
  lastOnScreen?: boolean;
};

const formatRepsLabel = (
  min: number | undefined,
  max: number | undefined,
): string | null => {
  if (min == null) return null;
  if (max == null || min === max) return `${min} reps`;
  return `${min}-${max} reps`;
};

export function SessionExerciseCard(props: SessionExerciseCardProps) {
  const weightUnit = props.weightUnit ?? "kg";
  const trackingMode =
    props.category === "cardio"
      ? "cardio"
      : props.category === "plyometric"
        ? "plyometric"
        : "strength";
  const repsLabel = formatRepsLabel(props.targetRepsMin, props.targetRepsMax);
  const targetLabel =
    trackingMode === "cardio" && props.targetDurationSeconds != null
      ? formatDurationInput(props.targetDurationSeconds)
      : repsLabel;
  const perSet =
    trackingMode !== "cardio" &&
    props.targetSetReps &&
    props.targetSetReps.length > 0
      ? props.targetSetReps
      : null;
  // The reps field's placeholder: the set's own target, else the exercise's
  // range. Never a value — targets are hints (Brad, 11 Dec).
  const targetRepsFor = (idx: number): string | undefined => {
    if (trackingMode === "cardio") return undefined;
    if (perSet) return perSet[idx];
    if (props.targetRepsMin == null) return undefined;
    return props.targetRepsMax == null ||
      props.targetRepsMax === props.targetRepsMin
      ? `${props.targetRepsMin}`
      : `${props.targetRepsMin}–${props.targetRepsMax}`;
  };
  const hasDescription =
    props.caption != null ||
    perSet != null ||
    (props.targetSets != null && targetLabel != null);
  const hasNotes =
    props.exercise.notes != null && props.exercise.notes.length > 0;

  const title = (
    <>
      <View style={styles.exerciseTitleRow}>
        <Text style={styles.exerciseName} numberOfLines={2}>
          {props.exercise.exerciseName}
        </Text>
      </View>
      {hasDescription && (
        <View style={styles.exerciseTitleRow}>
          <Text style={styles.exerciseDescription} numberOfLines={2}>
            {props.caption ??
              (perSet
                ? `${setCountLabel(perSet.length)} · ${perSet.join(", ")} reps`
                : `${props.targetSets} ${props.targetSets === 1 ? "set" : "sets"} × ${targetLabel}`)}
          </Text>
        </View>
      )}
    </>
  );

  return (
    <View
      style={styles.exerciseRow}
      testID={`session-exercise-${props.exercise.id}`}
    >
      <View style={styles.exerciseHeader}>
        {props.exerciseImageUrl ? (
          <Image
            source={{ uri: props.exerciseImageUrl }}
            style={styles.exerciseImage}
            contentFit="cover"
            transition={200}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.iconTile}>
            <IconDumbbell size={14} color={color.$primary} />
          </View>
        )}

        {props.onTapExercise ? (
          <TouchableOpacity
            onPress={props.onTapExercise}
            style={styles.exerciseInfo}
            testID="session-exercise-tap"
            accessibilityLabel={`Open ${props.exercise.exerciseName} details`}
          >
            {title}
          </TouchableOpacity>
        ) : (
          <View style={styles.exerciseInfo}>{title}</View>
        )}

        {!props.partner && (
          <View style={styles.exerciseActions}>
            <TouchableOpacity
              onPress={props.onOpenNotes}
              style={styles.actionButton}
              testID="session-exercise-notes"
              accessibilityLabel={hasNotes ? "Edit notes" : "Add notes"}
            >
              <IconNote
                size={15}
                color={hasNotes ? color.$primary : color.$text3}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={props.onSubstitute}
              style={styles.actionButton}
              testID="session-exercise-substitute"
              accessibilityLabel="Substitute exercise"
            >
              <IconSwap size={15} color={color.$text3} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={props.onRemoveExercise}
              style={styles.actionButton}
              testID="session-exercise-remove"
              accessibilityLabel="Remove exercise"
            >
              <IconTrash size={15} color={color.$error} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.columnHeaders}>
        <Text style={[styles.columnHeader, styles.columnHeaderSet]}>SET</Text>
        <Text style={[styles.columnHeader, styles.columnHeaderPrevious]}>
          PREV
        </Text>
        <Text style={[styles.columnHeader, styles.columnHeaderReps]}>
          {trackingMode === "cardio" ? "TIME" : "REPS"}
        </Text>
        <Text style={[styles.columnHeader, styles.columnHeaderKg]}>
          {trackingMode === "strength"
            ? weightUnit.toUpperCase()
            : trackingMode === "cardio"
              ? props.preferredUnits === "imperial"
                ? "MI"
                : "KM"
              : props.preferredUnits === "imperial"
                ? "IN"
                : "CM"}
        </Text>
        <View style={styles.columnHeaderSpacer} />
      </View>

      <View>
        {props.exercise.sets.map((set, idx) => {
          // Per-set "Previous" chip = the user's most recent value for
          // this setNumber on this exercise (cross-session, sourced
          // from the recent-sets cache). Mirrors legacy
          // ActiveSetRow + previousSets[] keyed on setNumber. No
          // sibling-set fallback — legacy doesn't do that either.
          const previousForSet =
            props.previousSetsBySetNumber[set.setNumber] ?? null;
          return (
            <SetLogger
              key={set.id}
              readOnly={props.readOnly}
              hideRemove={props.partner}
              syncState={props.syncStateBySetId?.[set.id]}
              onCommit={
                props.onCommitSet
                  ? () => props.onCommitSet?.(set.id)
                  : undefined
              }
              set={set}
              setNumber={idx + 1}
              targetReps={targetRepsFor(idx)}
              previous={previousForSet}
              weightUnit={weightUnit}
              preferredUnits={props.preferredUnits}
              trackingMode={trackingMode}
              onChange={(patch) => props.onUpdateSet(set.id, patch)}
              onRemove={() => props.onRemoveSet(set.id)}
              lastField={
                props.lastOnScreen === true &&
                idx === props.exercise.sets.length - 1
              }
              onFillPrevious={() => {
                if (previousForSet) {
                  props.onUpdateSet(set.id, {
                    weightKg: previousForSet.weightKg,
                    reps: previousForSet.reps,
                  });
                }
              }}
            />
          );
        })}

        {props.onSkip && !props.partner && (
          <TouchableOpacity
            onPress={props.onSkip}
            accessibilityLabel={
              props.exercise.skipped ? "Resume exercise" : "Skip exercise"
            }
          >
            <Text style={styles.footerButtonText}>
              {props.exercise.skipped ? "SKIPPED · RESUME" : "SKIP EXERCISE"}
            </Text>
          </TouchableOpacity>
        )}
        {!props.readOnly && (
          <View style={styles.buttonsContainer}>
            <TouchableOpacity
              onPress={props.onLogSet}
              style={styles.footerButton}
              testID="session-exercise-add-set"
              accessibilityLabel="Add a new set"
            >
              <IconPlus size={12} color={color.$primary} strokeWidth={2.5} />
              <Text style={styles.footerButtonText}>ADD SET</Text>
            </TouchableOpacity>
            {!props.partner && (
              <TouchableOpacity
                onPress={props.onStartRest}
                style={styles.footerButton}
                testID="session-exercise-start-rest"
                accessibilityLabel={`Start ${props.restSeconds} second rest timer`}
              >
                <IconTimer size={12} color={color.$primary} />
                <Text style={styles.footerButtonText}>
                  {props.restSeconds}S REST
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

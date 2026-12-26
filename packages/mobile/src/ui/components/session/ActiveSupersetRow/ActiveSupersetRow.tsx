/**
 * ActiveSupersetRow — interleaved per-setNumber view of two-or-more
 * peers sharing a `supersetGroup`. Replaces the earlier `SupersetGroupCard`
 * which stacked full per-exercise cards vertically.
 *
 * Ported 1:1 from `persistence-mobile/components/workouts/
 * ActiveSupersetRow/ActiveSupersetRow.tsx`. For each setNumber the
 * block contains:
 *   - "SET N" header + timer + edit-notes + (trash if more than one set)
 *   - column-headers strip (Exercise / Previous / Reps / Kg)
 *   - one mini-row per peer (`ActiveSupersetExerciseRow`)
 *   - "Add Exercise to Superset" link (setNumber === 1 only)
 *
 * Bottom: a single uppercase ADD SET button. Swap + remove icons on
 * each peer are gated to setNumber === 1 (legacy parity).
 *
 * The notes popover is OWNED BY THE CONTAINER, not this row — V2
 * lifts popover state up so the same `ExerciseNotesPopover` instance
 * serves both per-exercise and per-superset notes and there is no
 * second popover instance fighting with the first. Tapping the
 * edit-notes icon for a setNumber calls `onOpenSupersetNotes(N)` and
 * the container takes it from there with the title "Superset Set N".
 *
 * Spec: persistence-mobile/components/workouts/ActiveSupersetRow
 *       specs/05-active-session/requirements.md STORY-005
 */

import React, { useMemo } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { ActiveSupersetExerciseRow } from "./ActiveSupersetExerciseRow";
import {
  IconNote,
  IconPlus,
  IconTimer,
  IconTrash,
} from "@/ui/components/icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import type { ExerciseSet, SessionExercise } from "@/domain/models/session";
import type { SessionExerciseTemplate } from "@/ui/presenters/ActiveSessionPresenter";
import type { WeightUnit } from "@/shared/utils";

export type ActiveSupersetRowProps = {
  supersetGroup: number;
  exercises: SessionExercise[];
  /**
   * Cross-session "Previous" hint per (sessionExerciseId, setNumber)
   * — same shape the regular SessionExerciseCard receives.
   */
  previousSetsByExercise: Record<
    string,
    Record<number, { weightKg: number; reps: number }>
  >;
  /**
   * Display-unit preference for the previous-set chips + the weight column
   * header. Peer weight TextInputs are unaffected — inputs write kg
   * regardless of display unit. Defaults to "kg".
   */
  weightUnit?: WeightUnit;
  templateByExercise: Record<string, SessionExerciseTemplate>;
  /** Add row N to every peer at once (paired logging). */
  onLogSupersetSet: (sessionExerciseIds: readonly string[]) => void;
  onUpdateSet: (
    sessionExerciseId: string,
    setId: string,
    patch: Partial<Pick<ExerciseSet, "weightKg" | "reps" | "rpe">>,
  ) => void;
  /** Drop the Nth set from every peer (paired removal + renumber). */
  onRemoveSupersetSet: (
    sessionExerciseIds: readonly string[],
    setNumber: number,
  ) => void;
  /** Start the rest timer using the lead peer's `restSeconds`. */
  onStartRest: (sessionExerciseId: string) => void;
  /** Open the substitute picker for a single peer. Gated to setNumber === 1. */
  onSubstitute: (sessionExerciseId: string) => void;
  /** Remove a single peer from the superset. Gated to setNumber === 1. */
  onRemoveExercise: (sessionExerciseId: string) => void;
  /** Open the container-owned notes popover, titled "Superset Set N". */
  onOpenSupersetNotes: (
    sessionExerciseIds: readonly string[],
    setNumber: number,
  ) => void;
  /** Open the picker for adding another exercise into this superset group. */
  onAddExerciseToSuperset: (supersetGroup: number) => void;
  /**
   * This superset is the last card on screen, so its last round's last
   * weight field is the screen's last input (Done instead of Next).
   */
  lastOnScreen?: boolean;
};

const DEFAULT_TEMPLATE: SessionExerciseTemplate = { restSeconds: 90 };

export function ActiveSupersetRow(props: ActiveSupersetRowProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  const weightUnit = props.weightUnit ?? "kg";
  const leadExercise = props.exercises[0];
  const leadTemplate =
    (leadExercise && props.templateByExercise[leadExercise.id]) ??
    DEFAULT_TEMPLATE;

  const repRange = useMemo(() => {
    // Reps per set (PER-139): "10, 8, 8 reps" from the lead's targets.
    const perSet = leadTemplate.targetSetReps;
    if (perSet && perSet.length > 0)
      return t("train:session.card.reps", { reps: perSet.join(", ") });
    const min = leadTemplate.targetRepsMin;
    const max = leadTemplate.targetRepsMax;
    if (min == null || max == null) return null;
    if (min === max) return t("train:session.card.reps", { reps: min });
    return t("train:session.card.reps", { reps: `${min}-${max}` });
  }, [leadTemplate, t]);

  const setNumbers = useMemo(() => {
    const maxSetsFromExercises = props.exercises.reduce(
      (max, ex) => Math.max(max, ex.sets.length),
      0,
    );
    const totalSets = Math.max(maxSetsFromExercises, 1);
    return Array.from({ length: totalSets }, (_, idx) => idx + 1);
  }, [props.exercises]);

  const exerciseIds = useMemo(
    () => props.exercises.map((ex) => ex.id),
    [props.exercises],
  );

  const supersetHasNotes = useMemo(
    () =>
      props.exercises.some(
        (ex) => ex.notes != null && ex.notes.trim().length > 0,
      ),
    [props.exercises],
  );

  return (
    <View
      style={styles.wrapper}
      testID={`superset-group-${props.supersetGroup}`}
    >
      <View style={styles.supersetConnector}>
        <View style={styles.supersetLineStart} />
        <View style={styles.supersetBadge}>
          <Text style={styles.supersetBadgeText}>
            {repRange
              ? t("train:session.superset.badgeReps", {
                  count: setNumbers.length,
                  reps: repRange.toUpperCase(),
                })
              : t("train:session.superset.badge", { count: setNumbers.length })}
          </Text>
        </View>
        <View style={styles.supersetLineContinue} />
      </View>

      <View style={styles.supersetContent}>
        {setNumbers.map((setNumber) => {
          const canRemoveSet = setNumbers.length > 1;
          return (
            <View
              key={`superset-${props.supersetGroup}-set-${setNumber}`}
              style={styles.setBlock}
            >
              <View style={styles.setHeader}>
                <Text style={styles.setHeaderText}>
                  {t("train:session.superset.set", { number: setNumber })}
                </Text>
                <View style={styles.setHeaderActions}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t("train:session.superset.startRest", {
                      number: setNumber,
                    })}
                    onPress={() => {
                      if (leadExercise) props.onStartRest(leadExercise.id);
                    }}
                    style={styles.actionButton}
                    testID={`superset-${props.supersetGroup}-set-${setNumber}-rest`}
                  >
                    <IconTimer size={16} color={color.$primaryText} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t("train:session.superset.editNotes", {
                      number: setNumber,
                    })}
                    onPress={() =>
                      props.onOpenSupersetNotes(exerciseIds, setNumber)
                    }
                    style={styles.actionButton}
                    testID={`superset-${props.supersetGroup}-set-${setNumber}-notes`}
                  >
                    <IconNote
                      size={16}
                      color={
                        supersetHasNotes ? color.$primaryText : color.$text3
                      }
                    />
                  </TouchableOpacity>
                  {canRemoveSet && (
                    <TouchableOpacity
                      style={styles.removeSetButton}
                      onPress={() =>
                        props.onRemoveSupersetSet(exerciseIds, setNumber)
                      }
                      accessibilityRole="button"
                      accessibilityLabel={t(
                        "train:session.superset.removeSet",
                        {
                          number: setNumber,
                          superset: props.supersetGroup,
                        },
                      )}
                      testID={`superset-${props.supersetGroup}-set-${setNumber}-remove`}
                    >
                      <IconTrash size={16} color={color.$errorText} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.columnHeaders}>
                <Text
                  style={[styles.columnHeader, styles.columnHeaderExercise]}
                >
                  {t("train:session.superset.exercise")}
                </Text>
                <Text
                  style={[styles.columnHeader, styles.columnHeaderPrevious]}
                >
                  {t("train:session.superset.previous")}
                </Text>
                <Text style={[styles.columnHeader, styles.columnHeaderReps]}>
                  {t("train:session.superset.reps")}
                </Text>
                <Text style={[styles.columnHeader, styles.columnHeaderWeight]}>
                  {weightUnit}
                </Text>
              </View>

              <View style={styles.setExercises}>
                {props.exercises.map((peer, peerIndex) => {
                  const currentSet = peer.sets.find(
                    (s) => s.setNumber === setNumber,
                  );
                  const previousSet =
                    props.previousSetsByExercise[peer.id]?.[setNumber];
                  return (
                    <ActiveSupersetExerciseRow
                      key={`${peer.id}-${setNumber}`}
                      exerciseName={peer.exerciseName}
                      sessionExerciseId={peer.id}
                      setNumber={setNumber}
                      currentSet={currentSet}
                      previousSet={previousSet}
                      weightUnit={weightUnit}
                      onUpdateSet={(patch) => {
                        if (currentSet)
                          props.onUpdateSet(peer.id, currentSet.id, patch);
                      }}
                      onFillPrevious={() => {
                        if (currentSet && previousSet) {
                          props.onUpdateSet(peer.id, currentSet.id, {
                            reps: previousSet.reps,
                            weightKg: previousSet.weightKg,
                          });
                        }
                      }}
                      showSwap={setNumber === 1}
                      onSwap={() => props.onSubstitute(peer.id)}
                      showRemove={setNumber === 1}
                      onRemove={() => props.onRemoveExercise(peer.id)}
                      lastField={
                        props.lastOnScreen === true &&
                        setNumber === setNumbers[setNumbers.length - 1] &&
                        peerIndex === props.exercises.length - 1
                      }
                    />
                  );
                })}
              </View>

              {setNumber === 1 && (
                <View style={styles.addExerciseToSupersetContainer}>
                  <TouchableOpacity
                    onPress={() =>
                      props.onAddExerciseToSuperset(props.supersetGroup)
                    }
                    style={styles.addExerciseToSupersetButton}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      "train:session.superset.addExerciseSpoken",
                    )}
                    testID={`superset-${props.supersetGroup}-add-exercise`}
                  >
                    <IconPlus
                      size={16}
                      color={color.$primaryText}
                      strokeWidth={2.5}
                    />
                    <Text style={styles.addExerciseToSupersetText}>
                      {t("train:session.superset.addExercise")}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </View>

      <View style={styles.buttonsContainer}>
        <TouchableOpacity
          onPress={() => props.onLogSupersetSet(exerciseIds)}
          style={styles.button}
          accessibilityRole="button"
          accessibilityHint={t("train:session.superset.addSetHint")}
          testID={`superset-${props.supersetGroup}-add-set`}
        >
          <IconPlus size={16} color={color.$primaryText} strokeWidth={2.5} />
          <Text style={styles.buttonText}>
            {t("train:session.card.addSet")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  wrapper: {
    marginBottom: 24,
    gap: 8,
  },
  supersetContent: {
    gap: 16,
    borderLeftWidth: 2,
    borderLeftColor: color.$primaryLine,
  },
  setBlock: {
    gap: 8,
  },
  setHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  setHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  setHeaderText: {
    fontSize: 16,
    lineHeight: 24,
    color: color.$primaryText,
    fontWeight: "700",
  },
  actionButton: { padding: 4 },
  removeSetButton: { padding: 4 },
  setExercises: { gap: 4 },
  buttonsContainer: {
    flexDirection: "row",
    justifyContent: "center",
    marginHorizontal: 8,
  },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
  addExerciseToSupersetContainer: {
    marginTop: 16,
    marginHorizontal: 8,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: color.$border,
  },
  addExerciseToSupersetButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
  addExerciseToSupersetText: {
    fontSize: 16,
    lineHeight: 24,
    color: color.$primaryText,
    fontWeight: "600",
  },
  buttonText: {
    fontSize: 12,
    lineHeight: 16,
    color: color.$primaryText,
    fontWeight: "600",
  },
  supersetConnector: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    borderLeftWidth: 2,
    // Without an explicit color, RN defaults to black — leaves a 2pt
    // black segment at the top of the rail before `supersetContent`'s
    // cyan border picks up below. Match `supersetContent.borderLeftColor`.
    borderLeftColor: color.$primaryLine,
  },
  supersetLineStart: {
    height: 2,
    flex: 0,
    width: 0,
    backgroundColor: color.$primaryLine,
  },
  supersetLineContinue: {
    height: 2,
    flex: 1,
    backgroundColor: color.$primaryLine,
  },
  supersetBadge: {
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  supersetBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    color: color.$primaryInk,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  columnHeaders: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: color.$border,
    // Must match `ActiveSupersetExerciseRow.row.gap` (Spacing.sm) so
    // the four flex columns line up under their headers — same flex
    // ratios + same gap = identical column positions. Was `xs`,
    // which subtly offset every header label.
    gap: 8,
  },
  columnHeader: {
    fontSize: 12,
    lineHeight: 16,
    color: color.$text3,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  columnHeaderExercise: { flex: 3 },
  // `flex: 2.5` mirrors `columnPrevious` on `ActiveSupersetExerciseRow`
  // — without it the "Previous" header collapsed to text-width while the
  // data column claimed 2.5 flex units, throwing every header off by
  // ~30% of the row width. The legacy row + header use the same flex
  // ratios; this lines them up.
  columnHeaderPrevious: { flex: 2.5, textAlign: "center" },
  columnHeaderReps: { flex: 1, textAlign: "center" },
  columnHeaderWeight: { flex: 1, textAlign: "center" },
}));

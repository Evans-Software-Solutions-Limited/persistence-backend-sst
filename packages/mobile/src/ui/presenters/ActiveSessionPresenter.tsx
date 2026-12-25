/**
 * ActiveSessionPresenter — full-screen session UI. (M3, Stories
 * 002 + 005 + 007.)
 *
 * Ported 1:1 from `persistence-mobile/components/workouts/ActiveWorkoutScreen`
 * — vertical list with all exercises stacked, flush header at
 * top (no top-bar chrome), "+ Add Exercise" link below the list,
 * Discard / Complete buttons at the very bottom. Substituted exercises
 * render in place — sets stay visible and the source list mirrors what
 * gets flushed in the bulk-record payload (Story-004 AC).
 *
 * The Discard button delegates to the container, which fires a native
 * `Alert.alert` ("Cancel Workout", "Are you sure...", Cancel + Discard)
 * matching legacy `ActiveWorkoutModal.handleDiscardWorkout`. NO
 * confirmation Popover, NO routed Summary screen for discard. The
 * Summary screen is save-only.
 *
 * `RestTimerDisplay` overlays the bottom when active.
 *
 * Spec: specs/05-active-session/requirements.md STORY-002, STORY-005, STORY-007
 *       persistence-mobile/components/workouts/ActiveWorkoutScreen
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import {
  focusNextInput,
  keyboardToolbarBottomOffset,
  KeyboardToolbar,
} from "@/ui/components/foundation/KeyboardToolbar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clearHomeIndicator } from "@/ui/components/foundation/clearHomeIndicator";
import { ActiveSupersetRow } from "@/ui/components/session/ActiveSupersetRow";
import { RestTimerDisplay } from "@/ui/components/session/RestTimerDisplay";
import { SessionExerciseCard } from "@/ui/components/session/SessionExerciseCard";
import {
  CompactReorderRow,
  compactReorderRowHeight,
} from "@/ui/components/workouts/CompactReorderRow";
import { ReorderableList } from "@/ui/components/workouts/ReorderableList";
import {
  ReorderButton,
  ReorderModeBar,
} from "@/ui/components/workouts/ReorderControls";
import { SessionHeader } from "@/ui/components/session/SessionHeader";
import { buildReorderBlocks } from "@/domain/services/workout.service";
import { TrainerBannerPresenter } from "@/ui/presenters/TrainerBannerPresenter";
import { Btn } from "@/ui/components/foundation/Btn";
import { IconCheck } from "@/ui/components/icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { color } from "@/ui/theme/tokens";
import type { ExerciseSet, SessionExercise } from "@/domain/models/session";
import type { WeightUnit } from "@/shared/utils";
import { localDayISO } from "@/shared/utils/date";
import { DatePickerField } from "@/ui/components/DatePickerField";
import { format, isValid, parseISO } from "date-fns";
import { useT } from "@/ui/hooks/useT";
import { parseTypedInteger } from "@/shared/utils/typed-number";

/**
 * Per-exercise template metadata threaded from the container's
 * `useWorkout` lookup. `restSeconds` is required (defaults to a
 * sensible global at the container if no template); the rest are
 * optional and drive the legacy "{N} sets × {min}-{max} reps" caption
 * + thumbnail when present.
 */
export type SessionExerciseTemplate = {
  category?: string;
  imageUrl?: string;
  targetSets?: number;
  targetRepsMin?: number;
  targetRepsMax?: number;
  /** Reps per set from the workout (PER-139), as labels: `["8–10", "10", "10"]`. */
  targetSetReps?: readonly string[];
  targetDurationSeconds?: number;
  restSeconds: number;
};

export function retrospectiveDayValue(completedAt: string): string {
  const completed = parseISO(completedAt);
  return isValid(completed) ? format(completed, "yyyy-MM-dd") : "";
}

export type ActiveSessionPresenterProps = {
  /** Reviewed 40pt Together row; absent while the release gate is disabled. */
  togetherRow?: ReactNode;
  /**
   * A partner's workout picked on the Together strip (PER-60 row 2). It
   * replaces your exercise list and the Finish button; the header and strip
   * stay where they are, so your own avatar is the way back.
   */
  partnerView?: ReactNode;
  /** One phone (PER-254, canvas A8): Finish stays under a partner's sets too. */
  finishWithPartner?: boolean;
  sessionName: string;
  startedAt: string;
  exercises: SessionExercise[];
  /**
   * Cross-session "Previous" hint per `(sessionExerciseId, setNumber)`,
   * populated by the container from the local recent-sets cache. Mirrors
   * legacy `user_history.recent_sets`. Empty inner map for exercises the
   * user has never logged before — SetLogger renders an em-dash for
   * unmatched setNumbers.
   */
  previousSetsByExercise: Record<
    string,
    Record<number, { weightKg: number; reps: number }>
  >;
  /**
   * Display-unit preference for the previous-set chips + weight column
   * headers. Weight TextInputs are unaffected — inputs write kg regardless
   * of display unit. Defaults to "kg".
   */
  weightUnit?: WeightUnit;
  preferredUnits?: "metric" | "imperial";
  /**
   * Map of `sessionExerciseId → template metadata`. Container builds it
   * from `useWorkout`; missing entries fall back to a default
   * `restSeconds` and skip the description caption.
   */
  templateByExercise: Record<string, SessionExerciseTemplate>;
  restTimer: {
    isActive: boolean;
    remainingSeconds: number;
    totalSeconds: number;
    progress: number;
    onSkip: () => void;
    onDismiss: () => void;
  };
  onLogSet: (sessionExerciseId: string) => void;
  onUpdateSet: (
    sessionExerciseId: string,
    setId: string,
    patch: Partial<
      Pick<
        ExerciseSet,
        "weightKg" | "reps" | "rpe" | "durationSeconds" | "distanceMeters"
      >
    >,
  ) => void;
  onRemoveSet: (sessionExerciseId: string, setId: string) => void;
  onOpenNotes: (sessionExerciseId: string) => void;
  onSubstitute: (sessionExerciseId: string) => void;
  onRemoveExercise: (sessionExerciseId: string) => void;
  onMoveExercise?: (sessionExerciseId: string, direction: -1 | 1) => void;
  onReorderExercise?: (sessionExerciseId: string, toPosition: number) => void;
  onTapExercise: (exerciseId: string) => void;
  onAddExercise: () => void;
  /**
   * Add an empty set to every exercise in a superset group at the
   * same setNumber. Container delegates to `addSupersetSetCommand`
   * so paired logging stays in sync (Story-005 AC).
   */
  onLogSupersetSet: (sessionExerciseIds: readonly string[]) => void;
  /**
   * Drop the Nth set from every peer in a superset group. Container
   * delegates to `removeSupersetSetCommand` (renumbers survivors so
   * the bulk-record flush stays a contiguous 1..n).
   */
  onRemoveSupersetSet: (
    sessionExerciseIds: readonly string[],
    setNumber: number,
  ) => void;
  /**
   * Open the container-owned notes popover keyed to a set inside a
   * superset group. Title shows "Superset Set N"; the saved note is
   * written to every peer (legacy parity — per-set notes are
   * cosmetic, the storage is shared per superset).
   */
  onOpenSupersetNotes: (
    sessionExerciseIds: readonly string[],
    setNumber: number,
  ) => void;
  /**
   * Open the picker filtered for adding another exercise into the
   * given superset group (legacy "Add Exercise to Superset" link).
   */
  onAddExerciseToSuperset: (supersetGroup: number) => void;
  /**
   * Start the rest timer for the given exercise (legacy `START NS REST`
   * button). User-tap-driven — no auto-fire on set completion.
   */
  onStartRest: (sessionExerciseId: string) => void;
  onSkipExercise?: (sessionExerciseId: string) => void;
  /**
   * Coach on-behalf context (M8 / `10-trainer-features`). Defaults undefined —
   * the trainer banner renders only when `withClient` is present (STORY-004
   * AC 4.6); athletes never see it. Wired by M8.
   */
  withClient?: { initials: string; name: string };
  retroactive?: boolean;
  activityEnvironment?: "indoor" | "outdoor" | null;
  locationName?: string;
  retrospectiveCompletedAt?: string | null;
  retrospectiveDurationSeconds?: number;
  onActivityEnvironmentChange?: (value: "indoor" | "outdoor" | null) => void;
  onLocationNameChange?: (value: string) => void;
  onRetrospectiveDateChange?: (value: string) => void;
  onRetrospectiveDurationChange?: (seconds: number) => void;
  /** Leave the session running and go back to the app (header chevron-down). */
  onMinimize: () => void;
  /**
   * End the session WITHOUT completing it (header "End" pill → end-confirm).
   * Wired to the cancel/discard flow — "progress won't be saved as a
   * completed workout". The styled end-confirm dialog lands in 05.4; until
   * then this routes through the container's existing discard confirmation.
   */
  onDiscard: () => void;
  /** Complete + save the session (sticky "Finish Workout" CTA). */
  onFinish: () => void;
};

const DEFAULT_TEMPLATE: SessionExerciseTemplate = { restSeconds: 90 };

type DisplayItem =
  | { kind: "exercise"; exercise: SessionExercise }
  | {
      kind: "superset";
      supersetGroup: number;
      exercises: SessionExercise[];
    };

/**
 * Group consecutive exercises sharing the same `supersetGroup` into a
 * single `superset` display item. Mirrors legacy `ActiveWorkoutScreen`
 * lines 83-113. Each `supersetGroup` is rendered exactly once even
 * if the group's exercises are interleaved with non-superset rows.
 */
function buildDisplayItems(exercises: SessionExercise[]): DisplayItem[] {
  const sorted = [...exercises].sort((a, b) => a.sortOrder - b.sortOrder);
  const usedGroups = new Set<number>();
  const items: DisplayItem[] = [];
  for (const ex of sorted) {
    const group = ex.supersetGroup;
    if (group != null) {
      if (usedGroups.has(group)) continue;
      const peers = sorted.filter(
        (candidate) => candidate.supersetGroup === group,
      );
      if (
        peers.some(
          (peer) =>
            peer.category === "cardio" || peer.category === "plyometric",
        )
      ) {
        // Metric-based rows need the dedicated logger rather than the
        // strength-only compact superset table.
        items.push({ kind: "exercise", exercise: ex });
        continue;
      }
      usedGroups.add(group);
      // A "superset" of one is rendered as a plain exercise card.
      if (peers.length < 2) {
        items.push({ kind: "exercise", exercise: ex });
        continue;
      }
      items.push({ kind: "superset", supersetGroup: group, exercises: peers });
      continue;
    }
    items.push({ kind: "exercise", exercise: ex });
  }
  return items;
}

export function ActiveSessionPresenter(props: ActiveSessionPresenterProps) {
  const t = useT();
  const flatStyles = useFlatStyles();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const reorderRowHeight = compactReorderRowHeight(
    useWindowDimensions().fontScale,
  );
  const weightUnit = props.weightUnit ?? "kg";
  const orderedExercises = useMemo(
    () => [...props.exercises].sort((a, b) => a.sortOrder - b.sortOrder),
    [props.exercises],
  );
  const displayItems = useMemo(
    () => buildDisplayItems(props.exercises),
    [props.exercises],
  );
  const hasCardio = Object.values(props.templateByExercise).some(
    (template) => template.category === "cardio",
  );
  const today = localDayISO(new Date());

  /**
   * Reorder mode (PER-67, Brad 10 Nov 2026). The Reorder button above the
   * exercises swaps the cards for one compact row per block with a drag
   * handle; Done swaps them back. Outside the mode nothing on a card can
   * start a drag. UI-only state: the order itself lives in the session.
   */
  const [isReordering, setIsReordering] = useState(false);

  /**
   * Reorder rows are NOT the display items.
   *
   * `buildDisplayItems` splits a superset containing a cardio or plyometric
   * exercise into individual rows, because those need the metric logger rather
   * than the strength table. The reorder command groups purely by
   * `supersetGroup`. Deriving the drag rows from the display items therefore
   * handed the command an index from a different index space: past the end it
   * silently no-oped, and inside it the row landed after the wrong exercise.
   * `buildReorderBlocks` is the command's own grouping, shared.
   */
  const rows = useMemo(
    () =>
      buildReorderBlocks(orderedExercises).map((block) => ({
        id:
          block[0].supersetGroup != null
            ? `superset-${block[0].supersetGroup}`
            : block[0].id,
        exercises: block,
      })),
    [orderedExercises],
  );

  // Counts BLOCKS, not display rows: a session of one cardio-bearing superset
  // renders two cards but is a single block, so there is nothing to move.
  const canReorder = rows.length > 1 && props.onReorderExercise !== undefined;

  // Leave the mode if there stops being anything to reorder (an exercise
  // removed elsewhere, a partner tab opened).
  const showReorder = isReordering && canReorder && !props.partnerView;
  useEffect(() => {
    if (isReordering && !(canReorder && !props.partnerView)) {
      setIsReordering(false);
    }
  }, [isReordering, canReorder, props.partnerView]);

  /**
   * Commit a drop. `toIndex` is a BLOCK index — a superset moves as one — and
   * `onReorderExercise` takes that block's lead exercise.
   */
  const handleReorder = (movedId: string, toIndex: number) => {
    const moved = rows.find((row) => row.id === movedId);
    const lead = moved?.exercises[0];
    if (!lead) return;
    props.onReorderExercise?.(lead.id, toIndex);
    const label =
      moved.exercises.length > 1
        ? t("train:session.list.supersetStarting", {
            name: lead.exerciseName,
          })
        : lead.exerciseName;
    void AccessibilityInfo.announceForAccessibility(
      t("train:session.list.moved", {
        label,
        position: toIndex + 1,
        total: rows.length,
      }),
    );
  };

  /**
   * The display items that belong to each drag block.
   *
   * A block is what MOVES (`buildReorderBlocks`, shared with the command); a
   * display item is what RENDERS (`buildDisplayItems`, which splits a superset
   * containing a cardio or plyometric exercise into separate rows so they get
   * the metric logger instead of the strength table). So a block can render
   * more than one card, and all of them travel together.
   */
  const displayItemsByBlock = useMemo(() => {
    const byBlock = new Map<string, DisplayItem[]>();
    displayItems.forEach((item) => {
      const leadId =
        item.kind === "exercise" ? item.exercise.id : item.exercises[0].id;
      const block = rows.find((row) =>
        row.exercises.some((exercise) => exercise.id === leadId),
      );
      if (!block) return;
      const existing = byBlock.get(block.id);
      if (existing) existing.push(item);
      else byBlock.set(block.id, [item]);
    });
    return byBlock;
  }, [displayItems, rows]);

  const displayItemsOfBlock = (blockId: string) =>
    displayItemsByBlock.get(blockId) ?? [];

  /**
   * The card drawn last on screen: its last set's last field is the screen's
   * last input, so that key reads Done (closes the keyboard) instead of Next.
   */
  const lastBlockItems =
    rows.length > 0 ? displayItemsOfBlock(rows[rows.length - 1].id) : [];
  const lastDisplayItem = lastBlockItems[lastBlockItems.length - 1];

  /** One display item: an exercise card or a superset. */
  const renderDisplayItem = (item: DisplayItem) => {
    const lastOnScreen = item === lastDisplayItem;
    if (item.kind === "exercise") {
      const ex = item.exercise;
      const template = props.templateByExercise[ex.id] ?? DEFAULT_TEMPLATE;
      return (
        <SessionExerciseCard
          key={ex.id}
          exercise={ex}
          previousSetsBySetNumber={props.previousSetsByExercise[ex.id] ?? {}}
          weightUnit={weightUnit}
          preferredUnits={props.preferredUnits}
          category={template.category}
          exerciseImageUrl={template.imageUrl}
          targetSets={template.targetSets}
          targetRepsMin={template.targetRepsMin}
          targetRepsMax={template.targetRepsMax}
          targetSetReps={template.targetSetReps}
          targetDurationSeconds={template.targetDurationSeconds}
          restSeconds={template.restSeconds}
          onLogSet={() => props.onLogSet(ex.id)}
          onUpdateSet={(setId, patch) => props.onUpdateSet(ex.id, setId, patch)}
          onRemoveSet={(setId) => props.onRemoveSet(ex.id, setId)}
          onOpenNotes={() => props.onOpenNotes(ex.id)}
          onSubstitute={() => props.onSubstitute(ex.id)}
          onRemoveExercise={() => props.onRemoveExercise(ex.id)}
          onTapExercise={() => props.onTapExercise(ex.exerciseId)}
          onStartRest={() => props.onStartRest(ex.id)}
          lastOnScreen={lastOnScreen}
          onSkip={
            props.onSkipExercise
              ? () => props.onSkipExercise!(ex.id)
              : undefined
          }
        />
      );
    }
    return (
      <ActiveSupersetRow
        key={`superset-${item.supersetGroup}`}
        supersetGroup={item.supersetGroup}
        exercises={item.exercises}
        previousSetsByExercise={props.previousSetsByExercise}
        weightUnit={weightUnit}
        templateByExercise={props.templateByExercise}
        onLogSupersetSet={props.onLogSupersetSet}
        onUpdateSet={props.onUpdateSet}
        onRemoveSupersetSet={props.onRemoveSupersetSet}
        onStartRest={props.onStartRest}
        onSubstitute={props.onSubstitute}
        onRemoveExercise={props.onRemoveExercise}
        onOpenSupersetNotes={props.onOpenSupersetNotes}
        onAddExerciseToSuperset={props.onAddExerciseToSuperset}
        lastOnScreen={lastOnScreen}
      />
    );
  };

  return (
    <View
      style={[styles.container, { paddingTop: insets.top }]}
      testID="active-session-screen"
    >
      {/* Reordering has its own bar with Done. */}
      {showReorder && !props.partnerView ? null : (
        <SessionHeader
          startedAt={props.startedAt}
          sessionName={props.sessionName}
          onMinimize={props.onMinimize}
          onEnd={props.onDiscard}
        />
      )}
      {/* SetLogger TextInputs sit inside the ScrollView; without an
          explicit KeyboardAvoidingView wrapper the keyboard slides over
          the active weight/reps field and the user can't see what they're
          typing. Same pattern as WorkoutCreator/Editor. */}
      <KeyboardAvoider style={styles.keyboardAvoider}>
        {props.partnerView ? (
          <KeyboardAwareScroll
            testID="active-session-partner-list"
            style={styles.scroll}
            contentContainerStyle={[
              styles.partnerContent,
              props.finishWithPartner && {
                paddingBottom:
                  styles.scrollContent.paddingBottom +
                  clearHomeIndicator(FINISH_BOTTOM, insets.bottom) -
                  FINISH_BOTTOM,
              },
            ]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            bottomOffset={keyboardToolbarBottomOffset()}
          >
            {props.togetherRow}
            {props.partnerView}
          </KeyboardAwareScroll>
        ) : showReorder ? (
          <View style={styles.reorderMode} testID="active-session-reorder">
            <View style={flatStyles.reorderBar}>
              <ReorderModeBar onDone={() => setIsReordering(false)} />
            </View>
            <ReorderableList
              testID="active-session-reorder-list"
              style={styles.reorderList}
              contentContainerStyle={styles.reorderContent}
              rowHeight={reorderRowHeight}
              data={rows}
              onReorder={handleReorder}
              renderRow={(row, { index, wrapHandle, lifted, covering }) => (
                <CompactReorderRow
                  exerciseNames={row.exercises.map(
                    (exercise) => exercise.exerciseName,
                  )}
                  position={index + 1}
                  total={rows.length}
                  onMove={
                    props.onMoveExercise
                      ? (direction) =>
                          props.onMoveExercise?.(row.exercises[0].id, direction)
                      : undefined
                  }
                  wrapHandle={wrapHandle}
                  lifted={lifted}
                  covering={covering}
                />
              )}
            />
          </View>
        ) : (
          <KeyboardAwareScroll
            testID="active-session-list"
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom:
                  styles.scrollContent.paddingBottom +
                  clearHomeIndicator(FINISH_BOTTOM, insets.bottom) -
                  FINISH_BOTTOM,
              },
            ]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            bottomOffset={keyboardToolbarBottomOffset()}
          >
            <>
              {props.togetherRow}
              {props.withClient && (
                <TrainerBannerPresenter
                  withClient={props.withClient}
                  retroactive={props.retroactive}
                />
              )}
              {(hasCardio || props.retroactive) && (
                <View
                  style={flatStyles.activityMeta}
                  testID="session-activity-meta"
                >
                  {props.retroactive &&
                  props.retrospectiveCompletedAt &&
                  props.onRetrospectiveDateChange ? (
                    <>
                      <DatePickerField
                        label={t("train:session.list.date")}
                        value={retrospectiveDayValue(
                          props.retrospectiveCompletedAt,
                        )}
                        maximumDate={today}
                        allowClear={false}
                        onChange={props.onRetrospectiveDateChange}
                        testID="retrospective-workout-date"
                      />
                      <View style={flatStyles.metaField}>
                        <Text style={flatStyles.metaLabel}>
                          {t("train:session.list.duration")}
                        </Text>
                        <TextInput
                          style={flatStyles.metaInput}
                          value={String(
                            Math.max(
                              1,
                              Math.round(
                                (props.retrospectiveDurationSeconds ?? 3600) /
                                  60,
                              ),
                            ),
                          )}
                          keyboardType="number-pad"
                          selectTextOnFocus
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={focusNextInput}
                          onChangeText={(value) => {
                            const minutes = parseTypedInteger(value) ?? 0;
                            if (minutes > 0 && minutes <= 24 * 60)
                              props.onRetrospectiveDurationChange?.(
                                minutes * 60,
                              );
                          }}
                          maxLength={4}
                          testID="retrospective-workout-duration"
                        />
                      </View>
                    </>
                  ) : null}
                  {hasCardio ? (
                    <>
                      <View style={flatStyles.metaField}>
                        <Text style={flatStyles.metaLabel}>
                          {t("train:session.list.environment")}
                        </Text>
                        <View style={flatStyles.environmentRow}>
                          {(["indoor", "outdoor"] as const).map((value) => (
                            <TouchableOpacity
                              key={value}
                              style={[
                                flatStyles.environmentButton,
                                props.activityEnvironment === value &&
                                  flatStyles.environmentButtonActive,
                              ]}
                              onPress={() =>
                                props.onActivityEnvironmentChange?.(value)
                              }
                              testID={`session-environment-${value}`}
                            >
                              <Text style={flatStyles.environmentText}>
                                {value === "indoor"
                                  ? t("train:session.list.indoor")
                                  : t("train:session.list.outdoor")}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                      <View style={flatStyles.metaField}>
                        <Text style={flatStyles.metaLabel}>
                          {t("train:session.list.location")}
                        </Text>
                        <TextInput
                          style={flatStyles.metaInput}
                          value={props.locationName ?? ""}
                          onChangeText={props.onLocationNameChange}
                          placeholder={t(
                            "train:session.list.locationPlaceholder",
                          )}
                          placeholderTextColor={palette.color.$text3}
                          maxLength={120}
                          testID="session-location"
                        />
                      </View>
                    </>
                  ) : null}
                </View>
              )}
            </>
            {canReorder ? (
              <View style={styles.reorderButtonRow}>
                <ReorderButton onPress={() => setIsReordering(true)} />
              </View>
            ) : null}
            <View>
              {rows.map((row, index) => (
                <View key={row.id} testID={`active-session-block-${index + 1}`}>
                  {displayItemsOfBlock(row.id).map((item) =>
                    renderDisplayItem(item),
                  )}
                </View>
              ))}
            </View>
            {orderedExercises.length > 0 ? (
              <View
                style={styles.addExerciseSection}
                testID="active-session-add-exercise-row"
              >
                <View style={styles.divider} />
                <TouchableOpacity
                  onPress={props.onAddExercise}
                  style={styles.addExerciseLink}
                  testID="active-session-add-exercise"
                  accessibilityLabel={t("train:session.list.addExerciseSpoken")}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={20}
                    color={color.$primary}
                  />
                  <Text style={styles.addExerciseText}>
                    {t("train:session.list.addExercise")}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyWrap} testID="active-session-empty">
                <Text style={styles.emptyTitle}>
                  {t("train:session.list.emptyTitle")}
                </Text>
                <Text style={styles.emptyBody}>
                  {t("train:session.list.emptyBody")}
                </Text>
                <TouchableOpacity
                  onPress={props.onAddExercise}
                  style={styles.emptyAddButton}
                  testID="active-session-empty-add"
                  accessibilityLabel={t("train:session.list.addExerciseSpoken")}
                >
                  <Ionicons name="add" size={18} color={color.$primaryInk} />
                  <Text style={styles.emptyAddLabel}>
                    {t("train:session.list.addExerciseEmpty")}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </KeyboardAwareScroll>
        )}
      </KeyboardAvoider>

      {/* Sticky Finish CTA — floats above the content per the prototype
          (`active-workout.jsx:110–112`). Discard moved to the header "End"
          pill (STORY-002). */}
      {(!props.partnerView || props.finishWithPartner) && (
        <View
          style={[
            styles.finishContainer,
            // Clear the home indicator (safe-area audit, Brad 15 Dec).
            { bottom: clearHomeIndicator(FINISH_BOTTOM, insets.bottom) },
          ]}
          pointerEvents="box-none"
          testID="active-session-finish-bar"
        >
          <Btn
            full
            variant="filled"
            tone="primary"
            size="lg"
            icon={<IconCheck size={16} color={color.$primaryInk} />}
            onPress={props.onFinish}
            testID="active-session-finish"
            accessibilityLabel={t("train:session.list.finishSpoken")}
          >
            {t("train:session.list.finish")}
          </Btn>
        </View>
      )}

      <RestTimerDisplay
        isActive={props.restTimer.isActive}
        remainingSeconds={props.restTimer.remainingSeconds}
        totalSeconds={props.restTimer.totalSeconds}
        progress={props.restTimer.progress}
        onSkip={props.restTimer.onSkip}
        onDismiss={props.restTimer.onDismiss}
      />

      {/* Prev / Next / Done above the keyboard on iOS < 26 only, where the
          reps and weight pads have no return key (Brad, 11 Dec). iOS 26+ and
          Android show the fields' own Next / Done key, so it draws nothing
          there (Brad, 15 Dec). Last child, so it draws over the Finish CTA
          while the keyboard is up. */}
      <KeyboardToolbar />
    </View>
  );
}

/**
 * The Finish CTA's gap above the bottom edge (the prototype's 24pt) where
 * there is no home indicator; above the indicator otherwise.
 */
const FINISH_BOTTOM = 24;

/** The details box and the reorder bar: flat, and in both modes (PER-261). */
const useFlatStyles = themedStyles(({ color }) => ({
  reorderBar: {
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  activityMeta: {
    marginBottom: 2,
    paddingBottom: 18,
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  metaField: { gap: 6 },
  metaLabel: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: color.$text3,
  },
  metaInput: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: color.$border,
    backgroundColor: color.$surface2,
    color: color.$text,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  environmentRow: { flexDirection: "row", gap: 8 },
  environmentButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: color.$border,
    backgroundColor: color.$surface2,
  },
  environmentButtonActive: {
    borderColor: color.$primaryLine,
    backgroundColor: color.$primaryDim,
  },
  environmentText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
    color: color.$text2,
  },
}));

// Styles ported from legacy ActiveWorkoutScreen — same paddings,
// borders, button geometry. Workouts-legacy theme keeps the colour
// palette identical to the V1 app.
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardAvoider: { flex: 1 },
  scroll: { flex: 1 },
  reorderContent: {
    // Nothing above the rows: the reorder list's drag maths assumes the rows
    // start at the top of its scroller. The bottom clearance is for the
    // floating Finish CTA.
    paddingBottom: 100,
    paddingHorizontal: 16,
  },
  /** To the screen's edges, or it would cut off the lifted row's shadow. */
  reorderList: { flex: 1, marginHorizontal: -16 },
  scrollContent: {
    padding: 16,
    // Clear the floating "Finish Workout" CTA (52pt + 24pt offset + breathing
    // room) so the last exercise's actions aren't hidden behind it.
    paddingBottom: 100,
    gap: 16,
  },
  // Same insets as the list so the header and strip do not move between tabs;
  // no Finish button to clear.
  partnerContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  reorderMode: {
    flex: 1,
    paddingHorizontal: 16,
  },
  reorderButtonRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: -8,
  },
  dragPlaceholder: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.$primary,
    backgroundColor: color.$primaryDim,
  },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
    color: color.$text,
    marginBottom: 8,
  },
  emptyBody: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text2,
    textAlign: "center",
    marginBottom: 16,
  },
  emptyAddButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.$primary,
    paddingHorizontal: 24,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 4,
  },
  emptyAddLabel: {
    fontSize: 16,
    lineHeight: 24,
    color: color.$primaryInk,
    fontWeight: "600",
  },
  addExerciseSection: {
    marginVertical: 24,
  },
  divider: {
    height: 1,
    backgroundColor: color.$surface3,
    marginBottom: 16,
  },
  addExerciseLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
  },
  addExerciseText: {
    fontSize: 16,
    lineHeight: 24,
    color: color.$primary,
    fontWeight: "600",
  },
  finishContainer: {
    position: "absolute",
    bottom: FINISH_BOTTOM,
    left: 16,
    right: 16,
  },
});

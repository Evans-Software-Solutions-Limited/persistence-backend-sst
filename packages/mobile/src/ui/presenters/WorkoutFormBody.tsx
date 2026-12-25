import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  Switch,
  useWindowDimensions,
  View as RNView,
} from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import {
  focusNextInput,
  keyboardToolbarBottomOffset,
  KeyboardToolbar,
} from "@/ui/components/foundation/KeyboardToolbar";
import {
  CompactReorderRow,
  compactReorderRowHeight,
} from "@/ui/components/workouts/CompactReorderRow";
import { ReorderableList } from "@/ui/components/workouts/ReorderableList";
import {
  ReorderButton,
  ReorderModeBar,
} from "@/ui/components/workouts/ReorderControls";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddExercisePopover } from "@/ui/components/workouts/AddExercisePopover";
import { ExerciseConfigCard } from "@/ui/components/workouts/ExerciseConfigCard";
import { buildSupersetLetterMap } from "@/ui/presenters/supersetLetters";
import {
  workoutSaveErrors,
  type WorkoutSaveErrors,
} from "@/ui/forms/workoutForms";
import type {
  SetRangePatch,
  WorkoutFormExercise,
  WorkoutFormState,
} from "@/ui/hooks/useWorkoutForm";
import { Btn, Field } from "@/ui/components/foundation";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  IconDumbbell,
  IconLogout,
  IconPlus,
  IconUser,
  IconUsers,
} from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

/**
 * <WorkoutFormBody> — the shared creator/editor form body (v3 restyle onto
 * the foundation kit + ~/Downloads/handoff/design-source/screens/
 * workout-creator.jsx). Editor === creator (design.md § 9): both screens are
 * this same body, differing only in header title / back testID / save label
 * / owner-toggle copy / editing flag, which the two thin presenters
 * (`WorkoutCreatorPresenter`, `WorkoutEditorPresenter`) pass in.
 *
 * VISUAL LAYER ONLY — every prop, testID, and business-logic branch here
 * mirrors the pre-restyle presenters exactly (CLUSTER6_BRIEF #4a). The
 * editor's `isLoading` / `loadError` early-return screens live in
 * `WorkoutEditorPresenter` itself (this body only renders once the workout
 * is ready to edit).
 *
 * OUT OF SCOPE (flagged, not built — see CLUSTER6_BRIEF report):
 *  - Drag-to-reorder (no reorder logic in `useWorkoutForm`).
 *  - Delete-workout + confirm modal (no `onDelete` prop / endpoint).
 *  - The prototype's Save button dims/disables when the form is invalid —
 *    NOT ported: the existing tested flow relies on tapping Save while
 *    invalid to set `hasAttemptedSubmit` and surface the inline errors, so
 *    disabling on invalid would silently break that (Save only disables
 *    while `isSubmitting`, matching pre-restyle behaviour).
 */

/**
 * v1 launch: "Public" is removed as a user-selectable option — the app ships
 * no discovery UI and no moderation tooling for stranger-facing content, so
 * we don't expose it (Apple Guideline 1.2 de-risk). Users may only choose
 * Private or Friends. Public sharing returns WITH moderation in a later
 * update.
 *
 * The `visibility` type union still includes "public" (backend + seeded
 * template workouts — `createdBy IS NULL` — rely on it), so `VISIBILITY_ICON`
 * keeps the "public" key and an already-public workout renders read-only via
 * `PUBLIC_READONLY_OPTION` below.
 */
const VISIBILITY_OPTIONS = [
  {
    value: "private",
    labelKey: "train:workoutForm.visibility.private",
    hintKey: "train:workoutForm.visibility.privateHint",
  },
  {
    value: "friends",
    labelKey: "train:workoutForm.visibility.friends",
    hintKey: "train:workoutForm.visibility.friendsHint",
  },
] as const;

/**
 * Shown (read-only) only when editing a workout whose visibility is ALREADY
 * "public" — e.g. a legacy or seeded one. It surfaces the current value
 * without offering re-selection: the chip is disabled, so tapping Private or
 * Friends moves the workout off public one-way and the chip then disappears.
 */
const PUBLIC_READONLY_OPTION = {
  value: "public",
  labelKey: "train:workoutForm.visibility.public",
  hintKey: "train:workoutForm.visibility.publicHint",
} as const;

const VISIBILITY_ICON: Record<
  WorkoutFormState["visibility"],
  React.ComponentType<{ size?: number; color?: string }>
> = {
  private: IconLogout,
  friends: IconUsers,
  public: IconUser,
};

/**
 * The set editor (PER-139, canvas C5f) — shared by Create and Edit workout
 * (and the coach through `?ctx=coach`). Optional so a caller that doesn't
 * wire it still renders the cards.
 */
export type WorkoutSetEditorProps = {
  /** A set's reps or rep range changed (see `ExerciseConfigCard`). */
  readonly onSetRange?: (
    exerciseId: string,
    setIndex: number,
    patch: SetRangePatch,
  ) => void;
  readonly onAddSet?: (exerciseId: string) => void;
  readonly onRemoveSet?: (exerciseId: string, setIndex: number) => void;
  readonly onSameRepsForAll?: (exerciseId: string) => void;
  /** "Last time 92.5 kg × 8, 6, 6, 5", keyed by library `exercise_id`. */
  readonly lastTimeHints?: Readonly<Record<string, string>>;
  /**
   * Form exercise ids that start collapsed (the editor's loaded plan reads
   * "3 sets · 12, 10, 10"); everything else, e.g. a newly added exercise,
   * starts open.
   */
  readonly collapsedByDefault?: ReadonlySet<string>;
  /**
   * Save's schema messages (react-hook-form, `ui/forms/workoutForms.ts`),
   * shown once Save has been tried.
   */
  readonly saveErrors?: WorkoutSaveErrors;
};

export type WorkoutFormBodyProps = WorkoutSetEditorProps & {
  readonly formState: WorkoutFormState;
  readonly isSubmitting: boolean;
  readonly hasAttemptedSubmit: boolean;
  readonly submitError: string | null;
  readonly pickerVisible: boolean;
  readonly isCoachContext: boolean;
  readonly onSetName: (value: string) => void;
  readonly onSetDescription: (value: string) => void;
  readonly onSetVisibility: (value: WorkoutFormState["visibility"]) => void;
  readonly onSetShowInOwnerLibrary: (value: boolean) => void;
  readonly onAddExerciseTap: () => void;
  readonly onClosePicker: () => void;
  readonly onAddExercises: (exercises: any[]) => void;
  readonly onAddSuperset: (exercises: any[]) => void;
  readonly onRemoveExercise: (exerciseId: string) => void;
  readonly onExerciseConfigChange: (
    exerciseId: string,
    field: string,
    value: number,
  ) => void;
  readonly onMoveExercise?: (exerciseId: string, direction: -1 | 1) => void;
  readonly onReorderExercise?: (exerciseId: string, toPosition: number) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;

  /** "Create Workout" / "Edit Workout" — kept verbatim (container tests assert it). */
  readonly headerTitle: string;
  /** "creator-back-button" / "editor-back-button". */
  readonly backTestID: string;
  /** "Save workout" / "Update workout". */
  readonly saveLabel: string;
  /** Owner-visibility toggle subtitle copy (creator vs editor differ slightly). */
  readonly ownerToggleSub: string;
};

export function WorkoutFormBody({
  formState,
  isSubmitting,
  hasAttemptedSubmit,
  submitError,
  pickerVisible,
  isCoachContext,
  onSetName,
  onSetDescription,
  onSetVisibility,
  onSetShowInOwnerLibrary,
  onAddExerciseTap,
  onClosePicker,
  onAddExercises,
  onAddSuperset,
  onRemoveExercise,
  onExerciseConfigChange,
  onMoveExercise,
  onReorderExercise,
  onSubmit,
  onCancel,
  headerTitle,
  backTestID,
  saveLabel,
  ownerToggleSub,
  onSetRange,
  onAddSet,
  onRemoveSet,
  onSameRepsForAll,
  lastTimeHints,
  collapsedByDefault,
  saveErrors,
}: WorkoutFormBodyProps) {
  const t = useT();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const reorderRowHeight = compactReorderRowHeight(
    useWindowDimensions().fontScale,
  );
  const exercises = formState.exercises;
  /** Cards the user has opened or closed; the rest follow `collapsedByDefault`. */
  const [expandedOverrides, setExpandedOverrides] = useState<
    Record<string, boolean>
  >({});
  const isExpanded = (id: string) =>
    expandedOverrides[id] ?? !collapsedByDefault?.has(id);
  const toggleExpanded = (id: string) =>
    setExpandedOverrides((prev) => ({ ...prev, [id]: !isExpanded(id) }));
  /**
   * Reorder mode (PER-67, Brad 10 Nov 2026): the Reorder button beside the
   * Exercises heading swaps the cards for compact rows with drag handles;
   * Done swaps them back. Nothing on a card starts a drag.
   */
  const [isReordering, setIsReordering] = useState(false);
  const supersetLetters = buildSupersetLetterMap(
    exercises.map((ex) => ex.superset_group),
  );
  /**
   * Reorder mode is entered and left DELIBERATELY — by the Reorder control
   * below, or by holding a card's grip — and never by the drag gesture.
   *
   * `react-native-draggable-flatlist` measures the dragged cell when a drag
   * begins and animates from those measurements, so it wants a list whose
   * geometry is settled and uniform (its own example is fixed-height rows).
   * This editor was dragging full exercise cards of wildly different heights,
   * which is why reordering from part-way down the list fought the finger.
   * Collapsing to fixed rows FIRST means the library measures a list that is
   * already uniform, and `getItemLayout` then describes it exactly.
   */

  const reorderBlocks: WorkoutFormExercise[][] = [];
  const seenReorderGroups = new Set<number>();
  for (const exercise of exercises) {
    if (exercise.superset_group == null) reorderBlocks.push([exercise]);
    else if (!seenReorderGroups.has(exercise.superset_group)) {
      seenReorderGroups.add(exercise.superset_group);
      reorderBlocks.push(
        exercises.filter(
          (candidate) => candidate.superset_group === exercise.superset_group,
        ),
      );
    }
  }
  // Save's schema messages (react-hook-form's schema), once Save has been
  // tried; worked out here when the container doesn't pass them.
  const errors = saveErrors ?? workoutSaveErrors(formState);
  const nameError = hasAttemptedSubmit ? (errors.name ?? null) : null;

  // Only Private/Friends are user-selectable (v1 — see VISIBILITY_OPTIONS).
  // When editing an already-public workout, append a disabled read-only
  // "Public" chip so the current value stays visible without re-selection.
  const visibilityOptions =
    formState.visibility === "public"
      ? [...VISIBILITY_OPTIONS, PUBLIC_READONLY_OPTION]
      : VISIBILITY_OPTIONS;

  // Mirrors the session presenter: without a commit callback every drop would
  // be swallowed by `onReorderExercise?.(…)`, so there is no mode to offer.
  const canReorder =
    reorderBlocks.length > 1 && onReorderExercise !== undefined;
  const rows = reorderBlocks.map((block) => ({ id: block[0].id, block }));
  const showReorder = isReordering && canReorder;
  useEffect(() => {
    if (isReordering && !canReorder) setIsReordering(false);
  }, [isReordering, canReorder]);

  /** Commit a drop. The mode stays open for further moves until Done. */
  const handleReorder = (movedId: string, toIndex: number) => {
    const moved = rows.find((row) => row.id === movedId);
    const lead = moved?.block[0];
    if (!lead) return;
    onReorderExercise?.(lead.id, toIndex);
    const at = { position: toIndex + 1, total: rows.length };
    void AccessibilityInfo.announceForAccessibility(
      moved.block.length > 1
        ? t("train:workout.reorder.movedSuperset", {
            name: lead.exercise_name,
            ...at,
          })
        : t("train:workout.reorder.moved", {
            label: lead.exercise_name,
            ...at,
          }),
    );
  };

  /** One block: a standalone exercise, or every member of a superset. */
  const renderBlock = (block: WorkoutFormExercise[]) => {
    return (
      <View key={block[0].id}>
        {block.map((exercise) => {
          const index = exercises.indexOf(exercise);
          const hasSupersetGroup = exercise.superset_group !== null;
          const supersetExercises = hasSupersetGroup ? block : [];
          const isSupersetStart =
            hasSupersetGroup && supersetExercises[0]?.id === exercise.id;
          const isSupersetEnd =
            hasSupersetGroup && supersetExercises.at(-1)?.id === exercise.id;

          return (
            <View key={exercise.id}>
              <ExerciseConfigCard
                exercise={exercise}
                index={index}
                onRemove={() => onRemoveExercise(exercise.id)}
                onConfigChange={(field, value) =>
                  onExerciseConfigChange(exercise.id, field, value)
                }
                isSupersetStart={isSupersetStart}
                isSupersetEnd={isSupersetEnd}
                supersetGroupNumber={exercise.superset_group ?? undefined}
                supersetLetter={
                  exercise.superset_group !== null
                    ? supersetLetters.get(exercise.superset_group)
                    : undefined
                }
                supersetLeadExercise={supersetExercises[0]}
                expanded={isExpanded(exercise.id)}
                onToggleExpanded={() => toggleExpanded(exercise.id)}
                onSetRange={(setIndex, patch) =>
                  onSetRange?.(exercise.id, setIndex, patch)
                }
                onAddSet={() => onAddSet?.(exercise.id)}
                onRemoveSet={(setIndex) => onRemoveSet?.(exercise.id, setIndex)}
                onSameRepsForAll={() => onSameRepsForAll?.(exercise.id)}
                lastTimeHint={lastTimeHints?.[exercise.exercise_id] ?? null}
                error={
                  hasAttemptedSubmit ? (errors.byExercise[index] ?? null) : null
                }
              />
            </View>
          );
        })}
      </View>
    );
  };

  /** Everything above the exercise rows; it scrolls with them. */
  const formHeader = (
    <View gap={18} paddingTop={6}>
      <Field label={t("train:workoutForm.name")} required>
        <TextInput
          value={formState.name}
          onChangeText={onSetName}
          placeholder={t("train:workoutForm.namePlaceholder")}
          placeholderTextColor={color.$placeholder}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={focusNextInput}
          testID="workout-name-input"
          style={{
            backgroundColor: color.$surface2,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: nameError ? color.$errorLine : color.$border,
            paddingHorizontal: 14,
            paddingVertical: 12,
            color: color.$text,
            fontFamily: "Geist",
            fontSize: 15,
            fontWeight: "600",
          }}
        />
        {nameError ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$errorText"
            marginTop={4}
          >
            {nameError}
          </Text>
        ) : null}
      </Field>

      <Field label={t("train:workoutForm.description")} optional>
        <TextInput
          value={formState.description}
          onChangeText={onSetDescription}
          placeholder={t("train:workoutForm.descriptionPlaceholder")}
          placeholderTextColor={color.$placeholder}
          multiline
          numberOfLines={3}
          testID="workout-description-input"
          style={{
            backgroundColor: color.$surface2,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: color.$border,
            paddingHorizontal: 14,
            paddingVertical: 12,
            minHeight: 72,
            textAlignVertical: "top",
            color: color.$text,
            fontFamily: "Geist",
            fontSize: 13.5,
            fontWeight: "400",
            lineHeight: 20,
          }}
        />
      </Field>

      <Field label={t("train:workoutForm.visibility.label")}>
        <View flexDirection="row" gap={6}>
          {visibilityOptions.map((opt) => {
            const selected = formState.visibility === opt.value;
            const Icon = VISIBILITY_ICON[opt.value];
            // The read-only "Public" chip (legacy/seeded workouts)
            // is disabled — it shows the current value but can't be
            // (re-)selected. See PUBLIC_READONLY_OPTION.
            const readOnly = opt.value === "public";
            return (
              <Pressable
                key={opt.value}
                onPress={
                  readOnly ? undefined : () => onSetVisibility(opt.value)
                }
                disabled={readOnly}
                testID={`visibility-${opt.value}`}
                style={({ pressed }) => ({
                  flex: 1,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <View
                  alignItems="center"
                  gap={4}
                  paddingVertical={11}
                  paddingHorizontal={6}
                  borderRadius={12}
                  borderWidth={1}
                  borderColor={selected ? "$primaryLine" : "$border"}
                  backgroundColor={selected ? "$primaryDim" : "$surface2"}
                >
                  <Icon
                    size={14}
                    color={selected ? color.$primaryText : color.$text2}
                  />
                  <Text
                    fontFamily="$display"
                    fontWeight="600"
                    fontSize={12.5}
                    color={selected ? "$primaryText" : "$text2"}
                  >
                    {t(opt.labelKey)}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize={10.5}
                    lineHeight={13}
                    color={selected ? "$primaryText" : "$text3"}
                  >
                    {t(opt.hintKey)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Field>

      {isCoachContext ? (
        <View
          flexDirection="row"
          alignItems="center"
          gap={12}
          paddingVertical={14}
          borderTopWidth={1}
          borderBottomWidth={1}
          borderColor="$border2"
          testID="owner-library-row"
        >
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={15}
              lineHeight={20}
              color="$text"
            >
              {t("train:workoutForm.showInMine")}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={12.5}
              lineHeight={17}
              color="$text3"
              marginTop={2}
            >
              {ownerToggleSub}
            </Text>
          </View>
          <Switch
            value={formState.showInOwnerLibrary}
            onValueChange={onSetShowInOwnerLibrary}
            trackColor={{
              false: pick(color.$surface3, color.$controlLine),
              true: color.$primary,
            }}
            testID="show-in-owner-library-toggle"
          />
        </View>
      ) : null}
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        minHeight={44}
        // 10 under the fields, inside this column's gap of 18.
        marginTop={-8}
        borderBottomWidth={1}
        borderColor="$border3"
        testID="exercises-heading"
      >
        <Text
          fontFamily="$display"
          fontSize={10.5}
          fontWeight="600"
          letterSpacing={1.7}
          textTransform="uppercase"
          color="$text3"
        >
          {t("train:workoutForm.exercisesCount", {
            number: exercises.length,
          })}
        </Text>
        {canReorder ? (
          // Its words line up with the edge, not its padding.
          <View marginRight={-12}>
            <ReorderButton onPress={() => setIsReordering(true)} />
          </View>
        ) : null}
      </View>
    </View>
  );

  /** Everything below the rows. */
  const formFooter = (
    <View>
      <Pressable
        onPress={onAddExerciseTap}
        testID="add-exercise-button"
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={8}
          minHeight={56}
        >
          <IconPlus size={18} strokeWidth={2.5} color={color.$primaryText} />
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={15}
            lineHeight={20}
            color="$primaryText"
          >
            {t("train:workoutForm.addExercise")}
          </Text>
        </View>
      </Pressable>

      {submitError ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$errorText"
          marginTop={10}
        >
          {submitError}
        </Text>
      ) : null}
    </View>
  );

  /** Shown instead of the rows when there is nothing to configure yet. */
  const emptyExercises = (
    <View alignItems="center" paddingVertical={32} gap={8}>
      <IconDumbbell
        size={40}
        color={hasAttemptedSubmit ? color.$errorText : color.$text4}
      />
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={16}
        color={hasAttemptedSubmit ? "$errorText" : "$text"}
      >
        {hasAttemptedSubmit
          ? (errors.exercises ?? t("train:workoutForm.noExercises"))
          : t("train:workoutForm.noExercises")}
      </Text>
      <Text fontFamily="$body" fontSize={13} color="$text3" textAlign="center">
        {t("train:workoutForm.noExercisesHint")}
      </Text>
    </View>
  );

  return (
    <>
      <View
        style={{
          flex: 1,
          paddingBottom: insets.bottom,
        }}
      >
        <ScreenShell
          testID="workout-form-screen"
          template="sheet"
          title={headerTitle}
          onClose={onCancel}
          closeLabel={t("cancel")}
          closeTestID={backTestID}
        >
          <KeyboardAvoider style={{ flex: 1 }}>
            {showReorder ? (
              <RNView
                style={{ flex: 1, paddingHorizontal: 16 }}
                testID="workout-form-reorder"
              >
                <RNView
                  style={{
                    borderBottomWidth: 1,
                    borderBottomColor: color.$border2,
                  }}
                >
                  <ReorderModeBar onDone={() => setIsReordering(false)} />
                </RNView>
                <ReorderableList
                  testID="workout-form-reorder-list"
                  // To the screen's edges, or the scroller would cut off the
                  // lifted row's sides and shadow.
                  style={{ marginHorizontal: -16 }}
                  contentContainerStyle={{
                    paddingHorizontal: 16,
                    paddingBottom: 24,
                  }}
                  rowHeight={reorderRowHeight}
                  data={rows}
                  onReorder={handleReorder}
                  renderRow={(row, { index, wrapHandle, lifted, covering }) => (
                    <CompactReorderRow
                      exerciseNames={row.block.map(
                        (exercise) => exercise.exercise_name,
                      )}
                      position={index + 1}
                      total={rows.length}
                      onMove={
                        onMoveExercise
                          ? (direction) =>
                              onMoveExercise(row.block[0].id, direction)
                          : undefined
                      }
                      wrapHandle={wrapHandle}
                      lifted={lifted}
                      covering={covering}
                    />
                  )}
                />
              </RNView>
            ) : (
              <KeyboardAwareScroll
                testID="workout-form-scroll"
                style={{ flex: 1, paddingHorizontal: 16 }}
                contentContainerStyle={{ paddingBottom: 24 }}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                bottomOffset={keyboardToolbarBottomOffset()}
              >
                {formHeader}
                {rows.map((row) => renderBlock(row.block))}
                {exercises.length === 0 ? emptyExercises : null}
                {formFooter}
              </KeyboardAwareScroll>
            )}
          </KeyboardAvoider>

          <View
            flexDirection="row"
            alignItems="center"
            gap={10}
            padding={16}
            borderTopWidth={1}
            borderColor="$border2"
            backgroundColor="$bg"
            testID="workout-form-actions"
          >
            <View flex={1}>
              <Btn
                variant="outline"
                tone="primary"
                size="lg"
                full
                onPress={onCancel}
              >
                {t("cancel")}
              </Btn>
            </View>
            <View flex={1.6}>
              <Btn
                variant="filled"
                tone="primary"
                size="lg"
                full
                grows
                onPress={onSubmit}
                disabled={isSubmitting}
                testID="save-workout-button"
              >
                {isSubmitting ? t("train:workoutForm.saving") : saveLabel}
              </Btn>
            </View>
          </View>
        </ScreenShell>

        {/* Prev / Next / Done above the keyboard, so the per-set rep
            fields (number pads, no return key on iOS) can be walked
            without tapping off (Brad, 11 Dec). */}
        <KeyboardToolbar />
      </View>

      <AddExercisePopover
        visible={pickerVisible}
        onClose={onClosePicker}
        onAddExercises={onAddExercises}
        onAddSuperset={onAddSuperset}
        existingExerciseIds={exercises.map((ex) => ex.exercise_id)}
      />
    </>
  );
}

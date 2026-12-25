import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import { IconEdit, IconMessage } from "@/ui/components/icons";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import type {
  Workout,
  WorkoutExercise,
  WorkoutHistory,
} from "@/domain/models/workout";
import type { WorkoutVariationSummary } from "@/domain/models/loadout";
import type { ApiError } from "@/shared/errors";
import type { WeightUnit } from "@/shared/utils";
import {
  formatMinutesFromSeconds,
  formatRelativeDay,
  formatShortDate,
  formatVolumeKg,
} from "@/ui/presenters/workoutDetailFormat";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { t as translate } from "@persistence/i18n";
import {
  ScrollView,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clearHomeIndicator } from "@/ui/components/foundation/clearHomeIndicator";
import {
  SupersetClose,
  SupersetHeader,
  SupersetSide,
} from "@/ui/components/workouts/SupersetMark";
import { numberColumn } from "@/ui/components/workouts/numberColumn";
import { LoadoutEntryCard } from "@/ui/presenters/loadout/LoadoutEntryCard";
import { SavedSetupsSection } from "@/ui/presenters/loadout/SavedSetupsSection";
import {
  setCountLabel,
  setTargetLabels,
} from "@/domain/services/setTargets.service";
import { useT } from "@/ui/hooks/useT";
import { referenceName } from "@/shared/utils";

/**
 * Pure presenter for the workout-detail SCREEN, ported 1:1 from the v3
 * prototype (`workout-detail.jsx`). Full-screen modal route at
 * `/(app)/workouts/[id]`.
 *
 * Flat since PER-261 (canvas FW1): no boxes, only lines between sections.
 *   - Sticky header: back · title · owner edit button.
 *   - HERO: equipment·WORKOUT eyebrow, name, description, a 3-stat row
 *     (DURATION / EXERCISES / TOTAL SETS), the muscles as one line of text.
 *   - HISTORY block (fed by `useWorkoutHistory`): LAST DONE / COMPLETED × /
 *     AVG TIME + a last-session recap. Rendered only when the user has
 *     completed this workout ≥1×; never zeros-as-data (a quiet "Not done yet"
 *     otherwise).
 *   - THE PLAN: one row per exercise (numbered). A superset keeps its letter
 *     pill, and one line down its left side joins its members.
 *   - Start CTA + tap-exercise → exercise detail (unchanged behaviour).
 *
 * Spec: specs/milestones/WORKOUT-AUTHORING-V2/design.md § 10; STORY-005/008
 *       (legacy STORY-007 ACs 7.1, 7.2, 7.4 preserved)
 */

interface WorkoutDetailPresenterProps {
  readonly workout: Workout | null;
  readonly history: WorkoutHistory | null;
  readonly isHistoryLoading: boolean;
  /** Distinct muscle labels for the hero line (derived; container-supplied). */
  readonly muscles: readonly string[];
  /** Dominant equipment label for the eyebrow, or null → just "WORKOUT". */
  readonly equipmentLabel: string | null;
  readonly isOwner: boolean;
  readonly isLoading: boolean;
  readonly error: ApiError | null;
  /** Display-unit preference for the history volume stat. Defaults to "kg". */
  readonly weightUnit?: WeightUnit;
  readonly onClose: () => void;
  readonly onEdit: () => void;
  readonly onStartWorkout: (workoutId: string) => void;
  readonly togetherEntry?: React.ReactNode;
  readonly onExercisePress: (exerciseId: string) => void;

  // ── Loadout (spec-21 T-2.2 / T-2.8) ────────────────────────────────────────
  //
  // Rendered only for the OWNER. AC-1.2 makes a stranger's public workout
  // adaptable, but the variation is saved under the parent as a new workout the
  // ADAPTER owns, and offering that from someone else's detail screen with no
  // surface to find the result on afterwards is a flow with no ending. The
  // owner's screen is where "Saved setups" lives, so it is where the entry
  // point belongs.
  /** Hides the whole Loadout block — e.g. on a workout the viewer doesn't own. */
  readonly showLoadout?: boolean;
  /** From `useLoadoutGate`. Locked still renders — the paywall is the pitch. */
  readonly loadoutLocked?: boolean;
  /** Subscription still resolving — render neither padlock nor a live entry. */
  readonly loadoutPending?: boolean;
  readonly loadoutMode?: "adapt" | "readapt";
  readonly loadoutLinkedGymAvailable?: boolean;
  readonly loadoutGymUpdated?: boolean;
  readonly loadoutVariations?: readonly WorkoutVariationSummary[];
  readonly onOpenLoadout?: () => void;
  readonly onOpenVariation?: (variationId: string) => void;

  /** PER-262 (C15h): ask the coach who gave them this workout, in chat. */
  readonly askCoach?: { label: string; onPress: () => void } | null;
  /** PER-262 (C15g): "Changed by Ellie", by exercise id. */
  readonly changedBy?: ReadonlyMap<string, string>;
}

const NOTHING_CHANGED: ReadonlyMap<string, string> = new Map();
const SUPERSET_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
const MAX_MUSCLES = 5;
/** Three columns stay on one line each: a long word shrinks, never breaks. */
const ONE_LINE = {
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
  minimumFontScale: 0.45,
} as const;

type PlanBlock =
  | { kind: "single"; exercise: WorkoutExercise; number: number }
  | {
      kind: "superset";
      letter: string;
      exercises: WorkoutExercise[];
      restSeconds: number | null;
    };

/** Group the flat exercise list into contiguous superset runs + singles. */
function buildPlan(exercises: readonly WorkoutExercise[]): PlanBlock[] {
  const sorted = [...exercises].sort((a, b) => a.sortOrder - b.sortOrder);
  const blocks: PlanBlock[] = [];
  let singleNo = 0;
  let supersetNo = 0;
  let i = 0;
  while (i < sorted.length) {
    const ex = sorted[i];
    if (ex.supersetGroup === null) {
      blocks.push({ kind: "single", exercise: ex, number: ++singleNo });
      i += 1;
      continue;
    }
    // Gather the contiguous run sharing this superset group.
    const group = ex.supersetGroup;
    const members: WorkoutExercise[] = [];
    while (i < sorted.length && sorted[i].supersetGroup === group) {
      members.push(sorted[i]);
      i += 1;
    }
    if (members.length === 1) {
      // A lone superset member renders as a plain single (mirrors the
      // creator's auto-ungroup so a solo group never shows a connector).
      blocks.push({ kind: "single", exercise: members[0], number: ++singleNo });
    } else {
      blocks.push({
        kind: "superset",
        letter: SUPERSET_LETTERS[supersetNo] ?? `${supersetNo + 1}`,
        exercises: members,
        restSeconds: members[0].restSeconds,
      });
      supersetNo += 1;
    }
  }
  return blocks;
}

function repsLabel(ex: WorkoutExercise): string {
  // Reps per set (PER-139): "3 sets · 10, 8, 8 reps", or with ranges
  // "3 sets · 8–10, 10–12, 12 reps". Without them the
  // original "3 sets × 8–10 reps" line is unchanged.
  const perSet = setTargetLabels(ex);
  if (perSet) {
    return translate("train:workout.detail.perSetReps", {
      sets: setCountLabel(perSet.length),
      reps: perSet.join(", "),
    });
  }
  const sets = ex.targetSets ?? 0;
  const reps =
    ex.targetRepsMin === ex.targetRepsMax
      ? `${ex.targetRepsMin}`
      : `${ex.targetRepsMin}–${ex.targetRepsMax}`;
  return translate("train:workout.detail.setsByReps", { count: sets, reps });
}

export function WorkoutDetailPresenter({
  workout,
  history,
  isHistoryLoading,
  muscles,
  equipmentLabel,
  isOwner,
  isLoading,
  error,
  weightUnit = "kg",
  onClose,
  onEdit,
  onStartWorkout,
  togetherEntry,
  onExercisePress,
  showLoadout = false,
  loadoutLocked = false,
  loadoutPending = false,
  loadoutMode = "adapt",
  loadoutLinkedGymAvailable = true,
  loadoutGymUpdated = false,
  loadoutVariations = [],
  onOpenLoadout,
  onOpenVariation,
  askCoach = null,
  changedBy = NOTHING_CHANGED,
}: WorkoutDetailPresenterProps) {
  const styles = useStyles();
  const { color } = usePalette();
  // The Start footer's bottom padding, clear of the home indicator (safe-area
  // audit, Brad 15 Dec); the scroll grows by the same amount to clear it.
  const t = useT();
  const insets = useSafeAreaInsets();
  const footerPad = clearHomeIndicator(FOOTER_BOTTOM, insets.bottom);
  return (
    <ScreenShell
      template="pushed"
      title={workout?.name ?? t("train:workout.fallbackName")}
      onBack={onClose}
      backLabel={t("close")}
      backTestID="workout-detail-back"
      action={
        workout && isOwner ? (
          <HeaderIconButton
            icon={IconEdit}
            label={t("train:workout.editWorkout")}
            onPress={onEdit}
            testID="workout-detail-edit"
          />
        ) : undefined
      }
    >
      {isLoading && !workout ? (
        <View style={styles.loadingContainer} testID="workout-detail-loading">
          <PLogoDrawLoader />
          <Text style={styles.loadingText}>
            {t("train:workout.detail.loading")}
          </Text>
        </View>
      ) : error && !workout ? (
        <View style={styles.errorContainer} testID="workout-detail-error">
          <Ionicons
            name="alert-circle-outline"
            size={48}
            color={color.$errorText}
          />
          <Text style={styles.errorTitle}>
            {t("train:workout.failedToLoadOne")}
          </Text>
          <Text style={styles.errorMessage}>{error.message}</Text>
        </View>
      ) : workout ? (
        <>
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom:
                  SCROLL_BOTTOM +
                  footerPad -
                  FOOTER_BOTTOM +
                  (askCoach ? ASK_HEIGHT + ASK_GAP : 0),
              },
              togetherEntry ? styles.scrollContentWithTogether : undefined,
            ]}
            showsVerticalScrollIndicator={false}
          >
            <HeroCard
              workout={workout}
              muscles={muscles}
              equipmentLabel={equipmentLabel}
            />

            <HistoryBlock
              history={history}
              isLoading={isHistoryLoading}
              weightUnit={weightUnit}
            />

            {showLoadout && onOpenLoadout ? (
              <LoadoutEntryCard
                locked={loadoutLocked}
                pending={loadoutPending}
                mode={loadoutMode}
                linkedGymAvailable={loadoutLinkedGymAvailable}
                gymUpdated={loadoutGymUpdated}
                onPress={onOpenLoadout}
              />
            ) : null}

            {showLoadout && onOpenVariation ? (
              <SavedSetupsSection
                variations={loadoutVariations}
                onOpenVariation={onOpenVariation}
              />
            ) : null}

            <PlanSection
              exercises={workout.exercises}
              changedBy={changedBy}
              onExercisePress={onExercisePress}
            />

            {isOwner && (
              <View style={styles.ownerNote}>
                <Ionicons
                  name="information-circle-outline"
                  size={14}
                  color={color.$text3}
                />
                <Text style={styles.ownerNoteText}>
                  {t("train:workout.detail.ownerNote")}
                </Text>
              </View>
            )}
          </ScrollView>

          <View
            testID="workout-detail-footer"
            style={[
              styles.footer,
              togetherEntry ? styles.togetherFooter : undefined,
            ]}
          >
            {togetherEntry}
            <View
              style={[styles.footerActions, { paddingBottom: footerPad }]}
              testID="workout-detail-footer-actions"
            >
              <TouchableOpacity
                style={styles.startButton}
                onPress={() => onStartWorkout(workout.id)}
                testID="workout-detail-start"
              >
                <Ionicons name="play" size={18} color={color.$primaryInk} />
                <Text style={styles.startButtonText}>
                  {t("train:workout.startWorkout")}
                </Text>
              </TouchableOpacity>
              {askCoach ? (
                <TouchableOpacity
                  style={styles.askButton}
                  onPress={askCoach.onPress}
                  accessibilityRole="button"
                  testID="workout-detail-ask-coach"
                >
                  <IconMessage size={17} color={color.$text} />
                  <Text style={styles.askButtonText}>{askCoach.label}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </>
      ) : null}
    </ScreenShell>
  );
}

function HeroCard({
  workout,
  muscles,
  equipmentLabel,
}: {
  workout: Workout;
  muscles: readonly string[];
  equipmentLabel: string | null;
}) {
  const styles = useStyles();
  const t = useT();
  const description = useCoachText()({
    original: workout.description ?? "",
    translation: workout.translations?.description,
  });
  const exerciseCount = workout.exercises.length;
  const totalSets = workout.exercises.reduce(
    (sum, we) => sum + (we.targetSets ?? 0),
    0,
  );
  const eyebrow = equipmentLabel
    ? t("train:workout.detail.equipmentEyebrow", {
        equipment: referenceName("equipment", equipmentLabel).toUpperCase(),
      })
    : t("train:workout.detail.eyebrow");
  const shownMuscles = muscles
    .slice(0, MAX_MUSCLES)
    .map((m) => referenceName("muscleGroup", m));
  const stats: readonly { value: number; unit?: string; label: string }[] = [
    {
      value: workout.estimatedDurationMinutes,
      unit: t("train:workout.detail.minUnit"),
      label: t("train:workout.detail.duration"),
    },
    { value: exerciseCount, label: t("train:workout.detail.exercises") },
    { value: totalSets, label: t("train:workout.detail.totalSets") },
  ];

  return (
    <View style={styles.hero} testID="workout-detail-hero">
      <Text style={styles.heroEyebrow} testID="workout-detail-eyebrow">
        {eyebrow}
      </Text>
      <Text style={styles.heroName}>{workout.name}</Text>

      {workout.description ? (
        <CoachText shown={description} authorName={null}>
          <Text style={styles.heroDescription}>{description.texts[0]}</Text>
        </CoachText>
      ) : null}

      <View style={styles.statRow}>
        {stats.map((s, i) => (
          <View key={s.label} style={[styles.cell, i > 0 && styles.cellLine]}>
            <View style={styles.statValueRow}>
              <Text style={styles.statValue} {...ONE_LINE}>
                {s.value}
              </Text>
              {s.unit ? <Text style={styles.statUnit}>{s.unit}</Text> : null}
            </View>
            <Text style={styles.cellLabel} {...ONE_LINE}>
              {s.label}
            </Text>
          </View>
        ))}
      </View>

      {shownMuscles.length > 0 && (
        <Text style={styles.muscles} testID="workout-detail-muscles">
          {shownMuscles.join(" · ")}
        </Text>
      )}
    </View>
  );
}

function HistoryBlock({
  history,
  isLoading,
  weightUnit,
}: {
  history: WorkoutHistory | null;
  isLoading: boolean;
  weightUnit: WeightUnit;
}) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  // While the (online-direct) history fetch is in flight, render nothing so
  // the "Not done yet" line doesn't flash before real stats arrive.
  if (isLoading) return null;

  if (!history || history.completedCount <= 0) {
    return (
      <View style={styles.notDoneRow} testID="workout-detail-history-empty">
        <Ionicons name="time-outline" size={13} color={color.$text3} />
        <Text style={styles.notDoneText}>
          {t("train:workout.detail.notDone")}
        </Text>
      </View>
    );
  }

  const lastDone = formatRelativeDay(history.lastCompletedAt) ?? "—";
  const avgTime = formatMinutesFromSeconds(history.avgDurationSeconds) ?? "—";
  const last = history.lastSession;
  const lastDate = last ? formatShortDate(last.completedAt) : null;
  const lastMinutes = last
    ? formatMinutesFromSeconds(last.durationSeconds)
    : null;

  const cells: readonly {
    value: string;
    label: string;
    primary?: boolean;
  }[] = [
    {
      value: lastDone,
      label: t("train:workout.detail.lastDone"),
      primary: true,
    },
    {
      value: `${history.completedCount}×`,
      label: t("train:workout.detail.completed"),
    },
    { value: avgTime, label: t("train:workout.detail.avgTime") },
  ];

  return (
    <View style={styles.history} testID="workout-detail-history">
      <View style={styles.historyStatRow}>
        {cells.map((c, i) => (
          <View key={c.label} style={[styles.cell, i > 0 && styles.cellLine]}>
            <Text
              style={[
                styles.historyValue,
                c.primary && styles.historyValuePrimary,
              ]}
              {...ONE_LINE}
            >
              {c.value}
            </Text>
            <Text style={styles.cellLabel} {...ONE_LINE}>
              {c.label}
            </Text>
          </View>
        ))}
      </View>

      {last && (lastDate || lastMinutes) && (
        <View style={styles.historyFooter}>
          <Ionicons name="trending-up" size={12} color={color.$successText} />
          <Text style={styles.historyFooterText}>
            {t("train:workout.detail.lastSession")}
            {lastDate ? ` · ${lastDate}` : ""}
            {` · `}
            <Text style={styles.historyFooterVolume}>
              {formatVolumeKg(last.totalVolumeKg, weightUnit)}
            </Text>
            {lastMinutes
              ? ` · ${t("train:workout.detail.footerMinutes", { time: lastMinutes })}`
              : ""}
          </Text>
        </View>
      )}
    </View>
  );
}

function PlanSection({
  exercises,
  changedBy,
  onExercisePress,
}: {
  exercises: readonly WorkoutExercise[];
  changedBy: ReadonlyMap<string, string>;
  onExercisePress: (exerciseId: string) => void;
}) {
  const styles = useStyles();
  const t = useT();
  const blocks = buildPlan(exercises);
  return (
    <View style={styles.planSection}>
      <View style={styles.planHeader}>
        <Text style={styles.planEyebrow}>{t("train:workout.detail.plan")}</Text>
        <Text style={styles.planCount}>
          {t("train:workout.detail.blocks", { count: blocks.length })}
        </Text>
      </View>
      <View>
        {blocks.map((block, idx) =>
          block.kind === "single" ? (
            <ExerciseRow
              key={block.exercise.id}
              exercise={block.exercise}
              tag={`${block.number}`}
              changed={changedBy.get(block.exercise.exerciseId)}
              // A superset marks its own start and end.
              lineAbove={blocks[idx - 1]?.kind === "superset"}
              lineBelow={blocks[idx + 1]?.kind !== "superset"}
              onPress={() => onExercisePress(block.exercise.exerciseId)}
            />
          ) : (
            <SupersetBlockRow
              key={`ss-${idx}`}
              letter={block.letter}
              exercises={block.exercises}
              restSeconds={block.restSeconds}
              changedBy={changedBy}
              onExercisePress={onExercisePress}
            />
          ),
        )}
      </View>
    </View>
  );
}

/** An exercise's name and targets, and who changed it (C15g). */
function ExerciseInfo({
  exercise,
  changed,
}: {
  exercise: WorkoutExercise;
  changed: string | undefined;
}) {
  const styles = useStyles();
  const t = useT();
  const words = (
    <>
      <Text style={styles.exerciseName}>
        {exercise.exercise?.name ?? t("train:workout.exerciseFallback")}
      </Text>
      <Text style={styles.exerciseDetails}>{repsLabel(exercise)}</Text>
    </>
  );
  if (!changed) return <View style={styles.exerciseInfo}>{words}</View>;
  // The tag goes under the name when the two don't fit side by side.
  return (
    <View style={[styles.exerciseInfo, styles.changedRow]}>
      <View style={styles.changedWords}>{words}</View>
      <View
        style={styles.changedPill}
        testID={`workout-detail-changed-${exercise.exerciseId}`}
      >
        <Text style={styles.changedPillText}>{changed}</Text>
      </View>
    </View>
  );
}

/** One exercise of the plan: its number (or A1, A2), its words, a chevron. */
function ExerciseRow({
  exercise,
  tag,
  inSuperset = false,
  changed,
  lineAbove = false,
  lineBelow,
  onPress,
}: {
  exercise: WorkoutExercise;
  tag: string;
  inSuperset?: boolean;
  changed: string | undefined;
  lineAbove?: boolean;
  lineBelow: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { color } = usePalette();
  const { fontScale } = useWindowDimensions();
  return (
    <TouchableOpacity
      style={[
        styles.exerciseRow,
        lineAbove && styles.lineAbove,
        lineBelow && styles.lineBelow,
      ]}
      onPress={onPress}
      testID={`workout-detail-exercise-${exercise.exerciseId}`}
      activeOpacity={0.85}
    >
      <Text
        style={[
          styles.exerciseTag,
          inSuperset && styles.exerciseTagSuperset,
          { minWidth: numberColumn(fontScale) },
        ]}
      >
        {tag}
      </Text>
      <ExerciseInfo exercise={exercise} changed={changed} />
      <Ionicons name="chevron-forward" size={18} color={color.$text3} />
    </TouchableOpacity>
  );
}

function SupersetBlockRow({
  letter,
  exercises,
  restSeconds,
  changedBy,
  onExercisePress,
}: {
  letter: string;
  exercises: readonly WorkoutExercise[];
  restSeconds: number | null;
  changedBy: ReadonlyMap<string, string>;
  onExercisePress: (exerciseId: string) => void;
}) {
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.superset} testID={`workout-detail-superset-${letter}`}>
      <SupersetHeader label={t("train:workout.detail.superset", { letter })} />
      <SupersetSide
        style={styles.supersetMembers}
        testID={`workout-detail-superset-${letter}-line`}
      >
        {exercises.map((ex, i) => (
          <ExerciseRow
            key={ex.id}
            exercise={ex}
            tag={`${letter}${i + 1}`}
            inSuperset
            changed={changedBy.get(ex.exerciseId)}
            lineBelow={i < exercises.length - 1}
            onPress={() => onExercisePress(ex.exerciseId)}
          />
        ))}
      </SupersetSide>
      <SupersetClose
        label={
          restSeconds != null
            ? t("train:workout.detail.backToBackRest", { seconds: restSeconds })
            : t("train:workout.detail.backToBack")
        }
      />
    </View>
  );
}

/** The Start footer's designed bottom padding (no home indicator). */
const FOOTER_BOTTOM = 18;
/** The scroll's bottom padding that clears that footer. */
const SCROLL_BOTTOM = 104;
/** "Ask Ellie about this", and the space between it and Start (C15h). */
const ASK_HEIGHT = 46;
const ASK_GAP = 10;

const useStyles = themedStyles(({ color, wash, pick }) => ({
  scrollContent: {
    padding: 16,
    paddingBottom: SCROLL_BOTTOM,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text2,
    marginTop: 16,
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
    color: color.$text,
    marginTop: 16,
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text2,
    textAlign: "center",
  },
  // HERO
  hero: {
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 15,
    letterSpacing: 2,
    color: color.$primaryText,
  },
  heroName: {
    fontSize: 34,
    fontWeight: "800",
    lineHeight: 40,
    letterSpacing: -1,
    color: color.$text,
    marginTop: 4,
  },
  heroDescription: {
    fontWeight: "400",
    fontSize: 13,
    lineHeight: 19,
    color: color.$text2,
    marginTop: 8,
  },
  statRow: {
    flexDirection: "row",
    marginTop: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: color.$border2,
  },
  /** One of three columns, in the stats and in the history. */
  cell: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  cellLine: {
    paddingLeft: 14,
    borderLeftWidth: 1,
    borderLeftColor: color.$border2,
  },
  cellLabel: {
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 14,
    letterSpacing: 1.2,
    color: color.$text3,
  },
  statValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 3,
  },
  statValue: {
    flexShrink: 1,
    fontFamily: "Geist Mono",
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 26,
    letterSpacing: -0.5,
    color: color.$text,
  },
  statUnit: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: "500",
    color: color.$text3,
  },
  muscles: {
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: color.$border2,
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
    color: color.$text2,
  },
  // HISTORY
  history: {
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  historyStatRow: {
    flexDirection: "row",
  },
  historyValue: {
    fontFamily: "Geist Mono",
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 22,
    letterSpacing: -0.5,
    color: color.$text,
  },
  historyValuePrimary: {
    color: color.$primaryText,
  },
  historyFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  historyFooterText: {
    fontWeight: "400",
    lineHeight: 18,
    fontSize: 12,
    color: color.$text3,
    flex: 1,
  },
  historyFooterVolume: {
    color: color.$text2,
    fontWeight: "600",
  },
  notDoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  notDoneText: {
    fontWeight: "400",
    lineHeight: 18,
    fontSize: 12,
    color: color.$text3,
  },
  // PLAN
  planSection: {
    marginTop: 26,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingBottom: 4,
  },
  planEyebrow: {
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 15,
    letterSpacing: 2,
    color: color.$text3,
  },
  planCount: {
    fontSize: 12,
    lineHeight: 16,
    color: color.$text3,
  },
  exerciseRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 64,
    paddingVertical: 9,
  },
  lineAbove: {
    borderTopWidth: 1,
    borderTopColor: color.$border2,
  },
  lineBelow: {
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  exerciseTag: {
    fontFamily: "Geist Mono",
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
    color: color.$text3,
  },
  exerciseTagSuperset: {
    color: color.$primaryText,
  },
  exerciseInfo: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
  },
  exerciseName: {
    fontSize: 16,
    lineHeight: 22,
    color: color.$text,
    fontWeight: "600",
  },
  exerciseDetails: {
    fontWeight: "400",
    lineHeight: 17,
    fontSize: 12.5,
    color: color.$text3,
    marginTop: 2,
  },
  // CHANGED BY THE COACH (C15g)
  changedRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  changedWords: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 120,
  },
  changedPill: {
    minHeight: 22,
    maxWidth: "100%",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 11,
    backgroundColor: wash("accentTrainer", 0.14),
  },
  changedPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: color.$accentTrainerBright,
  },
  // SUPERSET
  superset: {
    paddingVertical: 14,
  },
  supersetMembers: {
    marginVertical: 6,
  },
  // OWNER NOTE + FOOTER
  ownerNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 14,
  },
  ownerNoteText: {
    fontWeight: "400",
    lineHeight: 18,
    fontSize: 12,
    color: color.$text3,
    flex: 1,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.$bg,
  },
  togetherFooter: {
    position: "relative",
    flexShrink: 0,
  },
  scrollContentWithTogether: {
    paddingBottom: 16,
  },
  footerActions: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: FOOTER_BOTTOM,
  },
  startButton: {
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    shadowColor: pick(color.$primary, color.$primaryLine),
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: pick(0.3, 0.135),
    shadowRadius: 8,
    elevation: 8,
  },
  askButton: {
    marginTop: ASK_GAP,
    minHeight: ASK_HEIGHT,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.$border3,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  askButtonText: {
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 18,
    color: color.$text,
    flexShrink: 1,
    textAlign: "center",
  },
  startButtonText: {
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 20,
    color: color.$primaryInk,
  },
}));

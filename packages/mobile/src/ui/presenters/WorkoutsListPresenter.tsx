import { Text, View } from "@tamagui/core";
import React, { useState, type RefObject } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";

import type { Workout } from "@/domain/models/workout";
import type { LibraryWorkout } from "@/domain/services/workoutLibrary.service";
import type { ApiError } from "@/shared/errors";
import { EmptyState } from "@/ui/components/EmptyState";
import { ErrorState } from "@/ui/components/ErrorState";
import {
  FlatRow,
  PlayButton,
  RowIcon,
  SectionHeading,
  ShowAllRow,
  type FlatTone,
} from "@/ui/components/composite/Flat";
import {
  IconBook,
  IconClock,
  IconDumbbell,
  IconPlus,
} from "@/ui/components/icons";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { WorkoutLimitIndicator } from "@/ui/components/workouts/WorkoutLimitIndicator";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * Pure presenter for Train › Library › Workouts (PER-247, canvas T4), under
 * the header and Library tabs that <TrainHubContainer> owns: Empty workout,
 * then Assigned, My workouts (Create in its heading) and Templates, each
 * shortened until "Show all".
 *
 * Log past workout isn't on the canvas; it keeps a row under Empty workout.
 * Edit and Delete open on a long press, for workouts the athlete owns
 * (AC 1.6), through `onLongPress`.
 */

/** How many rows show before "Show all" (as drawn). */
export const SHORT_LIST = { assigned: 2, mine: 2, templates: 1 };

export interface WorkoutsListPresenterProps {
  isInitialLoading: boolean;
  error: ApiError | null;
  isRefreshing: boolean;
  /** What coaches assigned, Next first. */
  assigned: LibraryWorkout[];
  /** "from Jordan", or null when they aren't all one coach's. */
  assignedFrom?: string | null;
  mine: LibraryWorkout[];
  /** Public defaults. */
  templates: LibraryWorkout[];
  userWorkoutLimit: number | undefined;
  isAtLimit: boolean;
  currentUserId?: string;
  onStartEmpty: () => void;
  onCreate: () => void;
  onLogPast: () => void;
  onUpgrade: () => void;
  onOpen: (workoutId: string) => void;
  onStart: (workoutId: string) => void;
  /** Owner-only long-press → Edit/Delete context menu. */
  onLongPress: (workout: Workout) => void;
  onRetry: () => void;
  onRefresh: () => void;
  /** Forwarded by the container for tab-press scroll-to-top. */
  scrollRef?: RefObject<ScrollViewInstance | null>;
}

export function WorkoutsListPresenter({
  isInitialLoading,
  error,
  isRefreshing,
  assigned,
  assignedFrom = null,
  mine,
  templates,
  userWorkoutLimit,
  isAtLimit,
  currentUserId,
  onStartEmpty,
  onCreate,
  onLogPast,
  onUpgrade,
  onOpen,
  onStart,
  onLongPress,
  onRetry,
  onRefresh,
  scrollRef,
}: WorkoutsListPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  // Blocking error ONLY when the cache is empty + refresh failed. A cached
  // user offline must always see their list (matches V2 behaviour).
  const cachedHasAnyWorkout =
    assigned.length > 0 || mine.length > 0 || templates.length > 0;
  if (error && !cachedHasAnyWorkout && !isInitialLoading) {
    return (
      <ErrorState
        title={t("train:workout.list.failed")}
        message={error.message}
        onRetry={onRetry}
      />
    );
  }

  if (isInitialLoading) {
    return (
      <View flex={1} alignItems="center" justifyContent="center">
        <PLogoDrawLoader />
        <Text fontFamily="$body" color="$text2" marginTop={16}>
          {t("train:workout.list.loading")}
        </Text>
      </View>
    );
  }

  const rows = { onOpen, onStart, onLongPress, currentUserId };
  return (
    <View flex={1}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: 140,
          gap: 14,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={color.$text3}
          />
        }
      >
        <View>
          <FlatRow
            first
            title={t("train:workout.list.empty")}
            detail={t("train:workout.list.emptyDetail")}
            leading={<RowIcon icon={IconPlus} />}
            trailing={
              <PlayButton
                label={t("train:workout.list.startEmpty")}
                onPress={onStartEmpty}
              />
            }
            testID="empty-workout-row"
          />
          <FlatRow
            title={t("train:workout.list.logPast")}
            leading={<RowIcon icon={IconClock} tone="neutral" />}
            onPress={onLogPast}
            testID="log-past-workout-cta"
          />
        </View>

        {isAtLimit && (
          <WorkoutLimitIndicator
            userWorkoutLimit={userWorkoutLimit}
            isLoadingUserRole={false}
            onUpgrade={onUpgrade}
          />
        )}

        {assigned.length > 0 && (
          <View gap={6} testID="workouts-assigned">
            <SectionHeading
              title={t("train:workout.list.assigned")}
              meta={
                assignedFrom
                  ? `${assignedFrom} · ${assigned.length}`
                  : assigned.length
              }
            />
            <WorkoutRows
              {...rows}
              items={assigned}
              short={SHORT_LIST.assigned}
              showAll={t("train:workout.list.showAllAssigned", {
                number: assigned.length,
              })}
              icon={IconDumbbell}
              tone="trainer"
              testID="workouts-assigned-all"
            />
          </View>
        )}

        <View gap={6} testID="workouts-mine">
          <SectionHeading
            title={t("train:workout.list.mine")}
            meta={mine.length}
            link={{
              label: t("train:workout.list.create"),
              onPress: onCreate,
              // At the free-tier cap nobody can create another; the limit card
              // above carries the way to upgrade.
              disabled: isAtLimit,
              accessibilityLabel: t("train:workout.list.createLabel"),
              testID: "create-workout-cta",
            }}
          />
          {mine.length === 0 ? (
            <EmptyState
              title={t("train:workout.list.noneTitle")}
              description={t("train:workout.list.noneBody")}
            />
          ) : (
            <WorkoutRows
              {...rows}
              items={mine}
              short={SHORT_LIST.mine}
              showAll={t("train:workout.list.showAllWorkouts", {
                number: mine.length,
              })}
              icon={IconDumbbell}
              testID="workouts-mine-all"
            />
          )}
        </View>

        {templates.length > 0 && (
          <View gap={6} testID="workouts-templates">
            <SectionHeading
              title={t("train:workout.list.templates")}
              meta={templates.length}
            />
            <WorkoutRows
              {...rows}
              items={templates}
              short={SHORT_LIST.templates}
              showAll={t("train:workout.list.showAllTemplates", {
                number: templates.length,
              })}
              icon={IconBook}
              testID="workouts-templates-all"
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/** One section's rows: the first few, then all of them once asked for. */
function WorkoutRows(p: {
  items: LibraryWorkout[];
  short: number;
  showAll: string;
  icon: typeof IconDumbbell;
  /** Violet for a coach's work; without one the icon is grey, play is cyan. */
  tone?: FlatTone;
  currentUserId?: string;
  onOpen: (workoutId: string) => void;
  onStart: (workoutId: string) => void;
  onLongPress: (workout: Workout) => void;
  testID: string;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? p.items : p.items.slice(0, p.short);
  return (
    <View>
      {shown.map(({ workout, detail }, i) => (
        <FlatRow
          key={workout.id}
          first={i === 0}
          title={workout.name}
          detail={detail}
          leading={<RowIcon icon={p.icon} tone={p.tone ?? "neutral"} />}
          trailing={
            <PlayButton
              label={t("train:workout.start", { name: workout.name })}
              tone={p.tone}
              onPress={() => p.onStart(workout.id)}
            />
          }
          onPress={() => p.onOpen(workout.id)}
          onLongPress={
            p.currentUserId !== undefined &&
            workout.createdBy === p.currentUserId
              ? () => p.onLongPress(workout)
              : undefined
          }
          testID={`workout-row-${workout.id}`}
        />
      ))}
      {shown.length < p.items.length ? (
        <ShowAllRow onPress={() => setAll(true)} testID={p.testID}>
          {p.showAll}
        </ShowAllRow>
      ) : null}
    </View>
  );
}

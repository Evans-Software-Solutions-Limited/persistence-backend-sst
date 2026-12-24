import { t } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { useCallback } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Exercise } from "@/domain/models/exercise";
import { Column, EmptyState, ErrorState, Skeleton } from "@/ui/components";
import {
  ExerciseFilterBar,
  type QuickFilterId,
} from "@/ui/components/ExerciseFilterBar";
import { PageButton } from "@/ui/components/composite/Flat";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { ExerciseCard } from "@/ui/components/exercises/ExerciseCard";
import { IconPlus } from "@/ui/components/icons";
import { NEUTRAL_HEX, toneHex } from "@/ui/components/foundation/tones";
import { useT } from "@/ui/hooks/useT";

/**
 * Pure presenter for the Train > Exercises segment — the headerless body
 * under <TrainHubContainer> (the hub owns the eyebrow/title + the Segmented
 * switcher).
 *
 * PER-247 (canvas T5): "Create exercise" as a soft button, search, the filter
 * chips, then flat rows between hairlines. The skeleton, stale line, empty and
 * error states are the ones it had.
 */

export type ExerciseListPresenterProps = {
  exercises: Exercise[];
  /** Whose exercises read MINE. */
  currentUserId?: string | null;
  searchInput: string;
  selectedQuickFilters: QuickFilterId[];
  hasAdvancedFilters: boolean;
  /** True iff any filter (quick, advanced, or search) is currently set. */
  hasAnyFilter: boolean;
  lastSyncedAt: string | null;
  isStale: boolean;
  isRefreshing: boolean;
  showSkeleton: boolean;
  loadError: string | null;
  onSearchChange: (text: string) => void;
  onToggleQuickFilter: (id: QuickFilterId) => void;
  onOpenFilterModal: () => void;
  onClearFilters: () => void;
  onRefresh: () => void;
  onSelectExercise: (id: string) => void;
  onCreateExercise: () => void;
  /** Long-press → destructive-delete Alert (AC 7.17). Optional. */
  onLongPressExercise?: (id: string) => void;
  /** Injectable clock for deterministic "Updated X ago" rendering in tests. */
  now?: () => number;
};

function describeSyncAge(
  lastSyncedAt: string | null,
  now: () => number,
): string {
  if (lastSyncedAt === null) return t("train:exercise.list.notSynced");
  const diffMs = now() - Date.parse(lastSyncedAt);
  if (Number.isNaN(diffMs) || diffMs < 0)
    return t("train:exercise.list.notSynced");
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return t("train:exercise.list.updatedNow");
  if (minutes < 60)
    return t("train:exercise.list.updatedMinutes", { number: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return t("train:exercise.list.updatedHours", { number: hours });
  const days = Math.floor(hours / 24);
  return t("train:exercise.list.updatedDays", { count: days });
}

function keyExtractor(exercise: Exercise): string {
  return exercise.id;
}

export function ExerciseListPresenter({
  exercises,
  currentUserId = null,
  searchInput,
  selectedQuickFilters,
  hasAdvancedFilters,
  hasAnyFilter,
  lastSyncedAt,
  isStale,
  isRefreshing,
  showSkeleton,
  loadError,
  onSearchChange,
  onToggleQuickFilter,
  onOpenFilterModal,
  onClearFilters,
  onRefresh,
  onSelectExercise,
  onCreateExercise,
  onLongPressExercise,
  now = Date.now,
}: ExerciseListPresenterProps) {
  const translate = useT();
  const insets = useSafeAreaInsets();

  const renderItem = useCallback(
    ({ item, index }: { item: Exercise; index: number }) => (
      <ExerciseCard
        exercise={item}
        onPress={onSelectExercise}
        onLongPress={onLongPressExercise}
        mine={currentUserId !== null && item.createdBy === currentUserId}
        first={index === 0}
        testID={`exercise-card-${item.id}`}
      />
    ),
    [onSelectExercise, onLongPressExercise, currentUserId],
  );

  const renderListEmpty = useCallback(() => {
    if (showSkeleton) {
      return (
        <Column gap="sm" testID="exercise-list-skeleton">
          <Skeleton variant="rect" height={96} />
          <Skeleton variant="rect" height={96} />
          <Skeleton variant="rect" height={96} />
          <Skeleton variant="rect" height={96} />
        </Column>
      );
    }
    if (loadError !== null) {
      return (
        <ErrorState
          title={translate("train:exercise.list.loadError")}
          message={loadError}
          onRetry={onRefresh}
          testID="exercise-list-error"
        />
      );
    }
    if (hasAnyFilter) {
      return (
        <EmptyState
          title={translate("train:exercise.list.nothing")}
          description={translate("train:exercise.list.nothingBody")}
          action={{
            label: translate("train:exercise.list.clearFilters"),
            onPress: onClearFilters,
          }}
          testID="exercise-list-empty-filtered"
        />
      );
    }
    return (
      <EmptyState
        title={translate("train:exercise.list.empty")}
        description={translate("train:exercise.list.emptyBody")}
        action={{
          label: translate("train:exercise.list.create"),
          onPress: onCreateExercise,
        }}
        testID="exercise-list-empty"
      />
    );
  }, [
    showSkeleton,
    loadError,
    hasAnyFilter,
    onRefresh,
    onClearFilters,
    onCreateExercise,
    translate,
  ]);

  return (
    <View flex={1} testID="exercise-list-screen">
      {/* One 12pt rhythm: create → search → chips → list (no stacked
          paddings, which left a tall gap above the chips). */}
      <View paddingHorizontal={16} paddingTop={8} paddingBottom={12} gap={12}>
        <PageButton
          look="soft"
          icon={IconPlus}
          onPress={onCreateExercise}
          testID="create-exercise-cta"
        >
          {translate("train:exercise.list.create")}
        </PageButton>
        <SearchBar
          tall
          testID="exercise-search"
          placeholder={translate("train:exercise.list.search")}
          value={searchInput}
          onChangeText={onSearchChange}
        />
      </View>

      <View paddingBottom={12}>
        <ExerciseFilterBar
          selectedQuickFilters={selectedQuickFilters}
          hasAdvancedFilters={hasAdvancedFilters}
          onToggleQuickFilter={onToggleQuickFilter}
          onOpenFilterModal={onOpenFilterModal}
          testID="exercise-filter-bar"
        />
      </View>

      {/* Inline stale strip — never obstructs content. */}
      {isStale && !showSkeleton && loadError === null && (
        <View
          paddingHorizontal={16}
          paddingBottom={8}
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
        >
          <View flexDirection="row" alignItems="center" gap={8}>
            <View
              width={6}
              height={6}
              borderRadius={9999}
              backgroundColor={toneHex("gold").base}
            />
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$text3"
              testID="exercise-list-stale-banner"
            >
              {describeSyncAge(lastSyncedAt, now)}
            </Text>
          </View>
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {translate("train:exercise.list.pull")}
          </Text>
        </View>
      )}

      <View flex={1}>
        {/* FlashList (spec-12.5): the exercise library can hold 2000+ rows, so
            it owns its own scroll and virtualises. FlashList v2 auto-measures
            row size (no estimatedItemSize) but does NOT honour `flexGrow` in
            contentContainerStyle, so it can't centre an empty/error state the
            way the legacy FlatList did. When there's nothing to virtualise we
            fall back to a ScrollView with `flexGrow:1` — this preserves the
            centred empty/error/skeleton layout AND pull-to-refresh (the empty
            copy literally says "Pull down to refresh"). */}
        {exercises.length === 0 ? (
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 48 + insets.bottom,
              flexGrow: 1,
            }}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                tintColor={NEUTRAL_HEX.text3}
                testID="exercise-list-refresh-control"
              />
            }
            showsVerticalScrollIndicator={false}
            testID="exercise-list"
          >
            {renderListEmpty()}
          </ScrollView>
        ) : (
          <FlashList
            data={exercises}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                tintColor={NEUTRAL_HEX.text3}
                testID="exercise-list-refresh-control"
              />
            }
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 48 + insets.bottom,
            }}
            showsVerticalScrollIndicator={false}
            testID="exercise-list"
          />
        )}
      </View>
    </View>
  );
}

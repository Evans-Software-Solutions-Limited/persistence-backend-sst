import { Stack, useRouter } from "expo-router";
import { useCallback, useMemo } from "react";
import { View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PageButton } from "../../../../src/ui/components/composite/Flat";
import { getExercisesQuery } from "../../../../src/application/queries/exercises.query";
import { useAdapters } from "../../../../src/ui/hooks/useAdapters";
import { useExerciseFilters } from "../../../../src/ui/hooks/useExerciseFilters";
import {
  ExerciseFiltersPendingProvider,
  useExerciseFiltersPending,
} from "../../../../src/ui/hooks/useExerciseFiltersPending";
import {
  HeaderBackButton,
  HeaderTextButton,
} from "../../../../src/ui/components/foundation";
import { StackHeader } from "../../../../src/ui/navigation/StackHeader";
import { useTrainSegment } from "../../../../src/ui/hooks/useTrainSegment";
import { usePalette } from "../../../../src/ui/theme/ColourMode";
import { screenBackgroundLayout } from "../../../../src/ui/components/ScreenBackground";
import { useT } from "../../../../src/ui/hooks/useT";

// PER-167: the shared canvas glow behind each filter page.
const SCREEN_LAYOUT = screenBackgroundLayout();

/**
 * Hierarchical filter modal shell (ported 1:1 from legacy).
 *
 * Layout:
 *   - Outer Stack (this file) — title + close + per-screen header labels.
 *   - Pending-state provider wraps the Stack so every axis screen reads
 *     the same draft.
 *   - Sticky Apply / Clear bar at the bottom sits OUTSIDE the Stack so
 *     it survives navigation between index / axis screens.
 *
 * The user flows:
 *   Section list → tap axis → detail screen (editing pending state) →
 *   back → section list shows updated count → Apply commits + dismisses.
 */
export default function FiltersLayout() {
  return (
    <ExerciseFiltersPendingProvider>
      <FiltersLayoutInner />
    </ExerciseFiltersPendingProvider>
  );
}

function FiltersLayoutInner() {
  const { color } = usePalette();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage } = useAdapters();
  const applied = useExerciseFilters();
  const pending = useExerciseFiltersPending();

  const onClose = useCallback(() => {
    router.back();
  }, [router]);

  const onApply = useCallback(() => {
    applied.applyAdvanced({
      muscleGroups: pending.muscleGroups,
      equipment: pending.equipment,
      difficulties: pending.difficulties,
    });
    // For the created-by axis we write back through the quick-filter toggle
    // API on the outer context, keeping a single source of truth on that
    // axis. If the committed createdBy differs from pending, flip it.
    const currentCreatedBy =
      applied.quickFilters.find((q) => q === "mine" || q === "system") ?? null;
    if (currentCreatedBy !== pending.createdBy) {
      // Clear whichever is currently selected first (toggle deselects).
      if (currentCreatedBy) applied.toggleQuickFilter(currentCreatedBy);
      if (pending.createdBy) applied.toggleQuickFilter(pending.createdBy);
    }
    // `dismissTo` — Apply must close the WHOLE modal and land the user
    // back on the exercise list with the new filter set applied,
    // regardless of which axis screen they were on when they tapped
    // Apply.
    //
    // Under the Option 3 IA the standalone Exercises tab is gone — the
    // exercises list lives inside the Train hub's Exercises segment. Seed
    // the segment so the user lands on Exercises (not Workouts), then
    // dismiss to the Train hub.
    //
    // Why not `back()` or `dismissAll()`:
    //   - `router.back()` only pops ONE screen. From an axis detail
    //     screen (muscles / equipment / difficulty / created-by) it
    //     pops back to the filter index instead of dismissing the
    //     modal — the user sees "Show N exercises" tap then lands on
    //     the filter index, never reaches the list.
    //   - `router.dismissAll()` is supposed to walk the whole modal
    //     stack but doesn't traverse the nested Stack inside this
    //     modal — empirically it leaves the user on the filter index
    //     too. Same symptom as `back()`.
    //
    // `dismissTo(href)` dismisses modals + pops screens until landing
    // at the target route. Robust regardless of nesting depth.
    useTrainSegment.getState().setSegment("Exercises");
    router.dismissTo("/(app)/(tabs)/train");
  }, [applied, pending, router]);

  // Live match count for the Apply button. Uses the same merge helper as the
  // committed memo so the modal's count matches what the user will see on
  // return (no drift between the displayed number and the actual filter set).
  const matchCount = useMemo(() => {
    const previewed = applied.previewFiltersWithAdvanced({
      muscleGroups: pending.muscleGroups,
      equipment: pending.equipment,
      difficulties: pending.difficulties,
    });
    // Override createdBy with pending (not the committed quick-filter) so the
    // count reflects the draft.
    const effective = pending.createdBy
      ? { ...previewed, createdBy: pending.createdBy }
      : (() => {
          // Strip committed createdBy if pending has cleared it.
          const copy = { ...previewed };
          delete copy.createdBy;
          return copy;
        })();
    return getExercisesQuery(storage, effective).exercises.length;
  }, [applied, pending, storage]);

  const anySelected =
    pending.selectionCounts.muscleGroups +
      pending.selectionCounts.equipment +
      pending.selectionCounts.difficulties +
      pending.selectionCounts.createdBy >
    0;

  return (
    <View flex={1} backgroundColor="$background">
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: color.$bg },
          // "Close" on the index, where going back dismisses the modal; "Back"
          // on the axis screens, which return to the index.
          header: ({ options, route }) => {
            const isIndex = route.name === "index";
            return (
              <StackHeader
                card
                title={options.title}
                leading={
                  <HeaderBackButton
                    kind={isIndex ? "close" : "back"}
                    label={t(
                      isIndex
                        ? "train:exercise.filters.close"
                        : "train:exercise.filters.back",
                    )}
                    onPress={onClose}
                    testID={isIndex ? "filters-close" : "filters-back"}
                  />
                }
                action={
                  <HeaderTextButton
                    label={t("train:exercise.filters.clear")}
                    accessibilityLabel={t("train:exercise.filters.clearAll")}
                    onPress={pending.clearAll}
                    disabled={!anySelected}
                    testID="filters-clear"
                  />
                }
              />
            );
          },
        }}
        screenLayout={SCREEN_LAYOUT}
      >
        <Stack.Screen
          name="index"
          options={{ title: t("train:screens.filters") }}
        />
        <Stack.Screen
          name="muscles"
          options={{ title: t("train:screens.muscleGroups") }}
        />
        <Stack.Screen
          name="equipment"
          options={{ title: t("train:screens.equipment") }}
        />
        <Stack.Screen
          name="difficulty"
          options={{ title: t("train:screens.difficulty") }}
        />
        <Stack.Screen
          name="created-by"
          options={{ title: t("train:screens.createdBy") }}
        />
      </Stack>

      {/* Sticky apply bar — lives outside the Stack so it persists across
          axis navigation (AC 7.12). Legacy parity: single Apply button in
          the sticky bar; Clear lives in the header (top-right). */}
      <View
        paddingHorizontal={16}
        paddingTop={12}
        paddingBottom={Math.max(insets.bottom, 16)}
        borderTopWidth={1}
        borderTopColor="$border"
        backgroundColor="$background"
        testID="filters-apply-bar"
      >
        <PageButton onPress={onApply} testID="filters-apply-button">
          {t("train:exercise.filters.show", { count: matchCount })}
        </PageButton>
      </View>
    </View>
  );
}

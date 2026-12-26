import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import {
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { AddExerciseListItem } from "./AddExerciseListItem";
import { useStyles } from "./styles";
import { useT } from "@/ui/hooks/useT";

interface AddExerciseListProps {
  readonly exercises: any[]; // Using any to match the original
  readonly selectedExerciseIds: string[];
  readonly onToggleExercise: (id: string) => void;
  readonly onExerciseInfo: (id: string) => void;
  readonly isLoading: boolean;
  readonly existingExerciseIds: string[];
  /**
   * The content style the popover's list area had as a ScrollView (the Add
   * popover centres its loader with `flexGrow: 1`; the superset one doesn't).
   * Used for the loading and empty states, which still render in one.
   */
  readonly contentContainerStyle?: StyleProp<ViewStyle>;
}

type RowProps = {
  readonly exercise: any;
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly onToggleExercise: (id: string) => void;
  readonly onExerciseInfo: (id: string) => void;
};

/**
 * spec-12.5 (T-12.5.2): a memoised row. It takes the stable list-level
 * callbacks and binds the id itself, so an unchanged row skips re-render
 * when another row is ticked or the parent re-renders.
 */
const AddExerciseRow = memo(function AddExerciseRow({
  exercise,
  isSelected,
  isDisabled,
  onToggleExercise,
  onExerciseInfo,
}: RowProps) {
  return (
    <AddExerciseListItem
      exercise={exercise}
      isSelected={isSelected}
      onToggle={() => onToggleExercise(exercise.id)}
      onInfo={() => onExerciseInfo(exercise.id)}
      isDisabled={isDisabled}
    />
  );
});

function keyExtractor(exercise: any): string {
  return exercise.id;
}

/**
 * The exercise picker list shared by the Add Exercises and Add to Superset
 * popovers.
 *
 * FlashList (spec-12.5, PER-163): this list is the whole exercise library
 * (2,000+ rows, each with a thumbnail), so it virtualises and owns its own
 * scroll, as the exercise library screen does. The popovers' search bar and
 * footer stay outside it, unchanged. FlashList v2 doesn't honour `flexGrow`
 * in its content style, so the loading and empty states render in the same
 * ScrollView as before to keep their layout.
 */
export function AddExerciseList({
  exercises,
  selectedExerciseIds,
  onToggleExercise,
  onExerciseInfo,
  isLoading,
  existingExerciseIds,
  contentContainerStyle,
}: AddExerciseListProps) {
  const t = useT();
  const styles = useStyles();
  const selected = useMemo(
    () => new Set(selectedExerciseIds),
    [selectedExerciseIds],
  );
  const existing = useMemo(
    () => new Set(existingExerciseIds),
    [existingExerciseIds],
  );

  // Stable identities for the memoised rows that still call the newest
  // handlers (the popovers pass plain functions, new each render).
  const toggleRef = useRef(onToggleExercise);
  const infoRef = useRef(onExerciseInfo);
  useEffect(() => {
    toggleRef.current = onToggleExercise;
    infoRef.current = onExerciseInfo;
  }, [onToggleExercise, onExerciseInfo]);
  const toggle = useCallback((id: string) => toggleRef.current(id), []);
  const info = useCallback((id: string) => infoRef.current(id), []);

  const renderItem = useCallback(
    ({ item }: { item: any }) => (
      <AddExerciseRow
        exercise={item}
        isSelected={selected.has(item.id)}
        isDisabled={existing.has(item.id)}
        onToggleExercise={toggle}
        onExerciseInfo={info}
      />
    ),
    [selected, existing, toggle, info],
  );

  if (isLoading || exercises.length === 0) {
    return (
      <ScrollView
        style={styles.modalScroll}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <View style={[styles.contentContainer, styles.loadingContainer]}>
            <PLogoDrawLoader />
          </View>
        ) : (
          <View style={styles.contentContainer}>
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>
                {t("train:workout.picker.none")}
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
    );
  }

  return (
    <View style={styles.modalScroll}>
      <FlashList
        data={exercises}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        extraData={renderItem}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

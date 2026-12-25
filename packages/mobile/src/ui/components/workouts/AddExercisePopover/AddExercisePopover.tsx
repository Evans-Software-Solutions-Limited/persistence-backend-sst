import { usePalette } from "@/ui/theme/ColourMode";
import { EXERCISE_TABLES } from "@/adapters/storage";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCacheRevision } from "@/ui/hooks/useCacheRevision";
import { useExerciseLibrary } from "@/ui/hooks/useExerciseLibrary";
import {
  getExercisesQuery,
  refreshExerciseCache,
} from "@/application/queries/exercises.query";
import {
  matchesExerciseName,
  tokenizeSearch,
} from "@/domain/services/exercise.service";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { TextInput } from "@/ui/components/foundation/TextInput";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { clearHomeIndicator } from "@/ui/components/foundation/clearHomeIndicator";
import { AddExerciseList } from "./AddExerciseList";
import { ExerciseDetailsModal } from "./ExerciseDetailsModal";
import { toPickerExerciseRow } from "./picker-row";
import { useStyles } from "./styles";
import { useT } from "@/ui/hooks/useT";

interface AddExercisePopoverProps {
  readonly visible: boolean;
  readonly onClose: () => void;

  readonly onAddExercises: (exercises: any[]) => void;

  readonly onAddSuperset: (exercises: any[]) => void;
  readonly existingExerciseIds?: string[];
}

// Container Component - Handles logic and state
function AddExercisePopoverContainer({
  visible,
  onClose,
  onAddExercises,
  onAddSuperset,
  existingExerciseIds = [],
}: AddExercisePopoverProps) {
  const router = useRouter();
  const { api, storage } = useAdapters();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedExerciseIds, setSelectedExerciseIds] = useState<string[]>([]);
  const [currentView, setCurrentView] = useState<"list" | "details">("list");

  const [selectedExercise, setSelectedExercise] = useState<any>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [cacheVersion, setCacheVersion] = useState(0);

  // Cache-first read of M0's exercise library. Filtering is local to
  // the picker — cheap substring match — to keep the popover responsive
  // without a refetch per keystroke.
  //
  // `storageRevision` / `libraryRevision` are what make a newly-created custom
  // exercise show up here. This popover is rendered unconditionally by
  // WorkoutFormBody (visibility is a prop, not a conditional mount), so it stays
  // mounted between opens and this memo would otherwise be captured once per
  // form mount — and the popover pushes `/exercises/create` itself, so the most
  // direct path to creating an exercise was also the one place it never appeared.
  const storageRevision = useCacheRevision(EXERCISE_TABLES);
  const libraryRevision = useExerciseLibrary((s) => s.revision);
  const cacheRead = useMemo(() => {
    void cacheVersion;
    void storageRevision;
    void libraryRevision;
    return getExercisesQuery(storage);
  }, [storage, cacheVersion, storageRevision, libraryRevision]);

  const enrichedExercises = useMemo(
    () => cacheRead.exercises.map((ex) => api.enrichExerciseLabels(ex)),
    [cacheRead.exercises, api],
  );

  // Full mapped list — used for selection lookups so a search filter
  // can't silently drop exercises the user already selected before
  // typing. `filteredRows` is the search-filtered subset rendered
  // by the inner list; selection resolution and detail drill-in
  // always go through `allRows`.
  const allRows = useMemo(
    () => enrichedExercises.map(toPickerExerciseRow),
    [enrichedExercises],
  );

  // Cap to 100 rendered rows — matches the legacy `useGetExercises({
  // limit: 100 })` ceiling and prevents the picker from rendering
  // 2k+ non-virtualised rows on a wide library, which made the modal
  // "take ages" to show selection feedback.
  const PICKER_DISPLAY_LIMIT = 100;

  // AND-match all tokens against the row name. Tokenising at this layer
  // gives the picker the same out-of-order + partial-word behaviour as
  // the main list — "press bench" finds "Bench Press" — without a
  // server round-trip on every keystroke (the picker stays cache-only
  // by design; see PICKER_DISPLAY_LIMIT comment below).
  const filteredRows = useMemo(() => {
    const tokens = tokenizeSearch(searchQuery);
    const matched =
      tokens.length === 0
        ? allRows
        : allRows.filter((ex) => matchesExerciseName(ex, tokens));
    return matched.slice(0, PICKER_DISPLAY_LIMIT);
  }, [allRows, searchQuery]);

  // One-shot refresh when stale, mirroring ExerciseListContainer. The
  // initial visit warms the cache; subsequent opens reuse it.
  const hasTriggeredRefreshRef = useRef(false);
  useEffect(() => {
    if (!visible) return;
    if (hasTriggeredRefreshRef.current) return;
    if (!cacheRead.isStale) return;
    hasTriggeredRefreshRef.current = true;
    setIsRefreshing(true);
    void refreshExerciseCache(api, storage).finally(() => {
      setCacheVersion((v) => v + 1);
      setIsRefreshing(false);
    });
  }, [visible, cacheRead.isStale, api, storage]);

  const showLoader = isRefreshing && enrichedExercises.length === 0;

  const toggleExerciseSelection = (exerciseId: string) => {
    setSelectedExerciseIds((prev) =>
      prev.includes(exerciseId)
        ? prev.filter((id) => id !== exerciseId)
        : [...prev, exerciseId],
    );
  };

  const handleExerciseInfo = (exerciseId: string) => {
    const exercise = allRows.find((ex) => ex.id === exerciseId);
    if (exercise) {
      setSelectedExercise(exercise);
      setCurrentView("details");
    }
  };

  const handleBackToList = () => {
    setCurrentView("list");
    setSelectedExercise(null);
  };

  const handleClose = useCallback(() => {
    setSearchQuery("");
    setSelectedExerciseIds([]);
    setCurrentView("list");
    setSelectedExercise(null);
    onClose();
  }, [onClose]);

  const handleCreateExercise = useCallback(() => {
    // Close the picker first so the full-screen creator isn't stacked behind an
    // open bottom-sheet; then route to the real creator (was a /coming-soon
    // dead-end). After creating, the user returns and can search their new
    // exercise to add it.
    handleClose();
    router.push("/(app)/exercises/create" as never);
  }, [router, handleClose]);

  // Resolve picks in the order the user tapped them. The previous
  // implementation used `allRows.filter(...)`, which returns rows in
  // *list* order (alphabetical) rather than *selection* order — picking
  // C-then-A-then-B silently became A, B, C on insert, which read as
  // "reverse order" to anyone who scanned bottom-up. A Map keyed on id
  // lets us iterate `selectedExerciseIds` (which is appended-on-tap, so
  // already in pick order) and pull each row by lookup.
  const resolveSelectionInPickOrder = useCallback(() => {
    const byId = new Map(allRows.map((ex) => [ex.id, ex]));
    return selectedExerciseIds
      .map((id) => byId.get(id))
      .filter((ex): ex is (typeof allRows)[number] => ex !== undefined);
  }, [allRows, selectedExerciseIds]);

  const handleAddExercisesClick = () => {
    onAddExercises(resolveSelectionInPickOrder());
    setSelectedExerciseIds([]);
  };

  const handleAddSupersetClick = () => {
    onAddSuperset(resolveSelectionInPickOrder());
    setSelectedExerciseIds([]);
  };

  return (
    <AddExercisePopoverPresenter
      visible={visible}
      onClose={handleClose}
      onAddExercises={handleAddExercisesClick}
      onAddSuperset={handleAddSupersetClick}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      exercises={filteredRows}
      selectedExerciseIds={selectedExerciseIds}
      onToggleExercise={toggleExerciseSelection}
      onExerciseInfo={handleExerciseInfo}
      onBackToList={handleBackToList}
      onCreateExercise={handleCreateExercise}
      currentView={currentView}
      selectedExercise={selectedExercise}
      isLoading={showLoader}
      existingExerciseIds={existingExerciseIds}
    />
  );
}

// Presenter Component - Handles UI rendering
interface AddExercisePopoverPresenterProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onAddExercises: () => void;
  readonly onAddSuperset: () => void;
  readonly searchQuery: string;
  readonly onSearchChange: (query: string) => void;

  readonly exercises: any[];
  readonly selectedExerciseIds: string[];
  readonly onToggleExercise: (id: string) => void;
  readonly onExerciseInfo: (id: string) => void;
  readonly onBackToList: () => void;
  readonly onCreateExercise: () => void;
  readonly currentView: "list" | "details";

  readonly selectedExercise: any;
  readonly isLoading: boolean;
  readonly existingExerciseIds: string[];
}

function AddExercisePopoverPresenter({
  visible,
  onClose,
  onAddExercises,
  onAddSuperset,
  searchQuery,
  onSearchChange,
  exercises,
  selectedExerciseIds,
  onToggleExercise,
  onExerciseInfo,
  onBackToList,
  onCreateExercise,
  currentView,
  selectedExercise,
  isLoading,
  existingExerciseIds,
}: AddExercisePopoverPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const hasAtLeastOne = selectedExerciseIds.length >= 1;
  const hasAtLeastTwo = selectedExerciseIds.length >= 2;

  // Full-screen slide-up modal — matches the create-workout modal's
  // presentation (stack-modal, slide animation) so the picker feels
  // like a navigational push within the modal flow rather than a
  // disconnected overlay. Header gets a back arrow (returns to the
  // creator/editor) instead of an X close.
  if (currentView === "details" && selectedExercise) {
    return (
      <Modal
        visible={visible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={onBackToList}
      >
        <SafeAreaView style={styles.modalSafeArea} edges={["top"]}>
          <View style={styles.detailsHeader}>
            <TouchableOpacity
              onPress={onBackToList}
              style={styles.backButton}
              testID="details-back-button"
              accessibilityRole="button"
              accessibilityLabel={t("train:workout.picker.backToList")}
            >
              <Ionicons name="arrow-back" size={24} color={color.$text} />
            </TouchableOpacity>
            <Text style={styles.detailsTitle}>
              {t("train:workout.picker.detailsTitle")}
            </Text>
            <View style={styles.headerSpacer} />
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <ExerciseDetailsModal exercise={selectedExercise} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.modalSafeArea} edges={["top"]}>
        {/* The sticky Add footer rides the keyboard while searching:
            the user picks, then taps Add without dismissing first. */}
        <KeyboardAvoider style={{ flex: 1 }}>
          {/* Sticky header — back arrow on the left (returns to the
            workout creator / editor), title centered, Create CTA on
            the right. */}
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.backButton}
              testID="close-button"
              accessibilityRole="button"
              accessibilityLabel={t("close")}
            >
              <Ionicons name="arrow-back" size={24} color={color.$text} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {t("train:workout.picker.addTitle")}
            </Text>
            <TouchableOpacity
              onPress={onCreateExercise}
              style={styles.createButton}
              testID="create-exercise-button"
            >
              <Text style={styles.createButtonText}>
                {t("train:workout.picker.create")}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Sticky search bar */}
          <View style={styles.searchWrapper}>
            <View style={styles.searchContainer}>
              <Ionicons
                name="search"
                size={20}
                color={color.$text2}
                style={styles.searchIcon}
              />
              <TextInput
                style={styles.searchInput}
                placeholder={t("train:workout.picker.search")}
                placeholderTextColor={color.$text3}
                value={searchQuery}
                onChangeText={onSearchChange}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => onSearchChange("")}
                  style={styles.clearButton}
                  testID="clear-search-button"
                  accessibilityRole="button"
                  accessibilityLabel={t("train:workout.picker.clearSearch")}
                >
                  <Ionicons
                    name="close-circle"
                    size={20}
                    color={color.$text2}
                  />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Scrollable list — fills the remaining vertical space
            between the sticky search bar and the sticky footer. The list
            owns its scroll (FlashList, spec-12.5). */}
          <AddExerciseList
            exercises={exercises}
            selectedExerciseIds={selectedExerciseIds}
            onToggleExercise={onToggleExercise}
            onExerciseInfo={onExerciseInfo}
            isLoading={isLoading}
            existingExerciseIds={existingExerciseIds}
            // `flexGrow: 1` on the content container lets the loading-state
            // View (which uses `flexGrow: 1` itself) consume the full
            // visible area of the scroll region — without this, the loader
            // sits flush to the top of the scroll viewport rather than
            // centred mid-screen.
            contentContainerStyle={styles.modalScrollContent}
          />

          {/* Sticky footer — Add + Superset CTAs */}
          <View
            style={[
              styles.modalFooter,
              // The page sheet reaches the bottom edge: clear the home
              // indicator (safe-area audit, Brad 15 Dec).
              { paddingBottom: clearHomeIndicator(24, insets.bottom) },
            ]}
            testID="add-exercises-footer"
          >
            <TouchableOpacity
              style={[
                styles.footerButton,
                !hasAtLeastOne && styles.footerButtonDisabled,
              ]}
              onPress={onAddExercises}
              disabled={!hasAtLeastOne}
              testID="add-exercises-button"
            >
              <Text
                style={[
                  styles.footerButtonText,
                  !hasAtLeastOne && styles.footerButtonTextDisabled,
                ]}
              >
                {t("train:workout.picker.add")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.footerButton,
                !hasAtLeastTwo && styles.footerButtonDisabled,
              ]}
              onPress={onAddSuperset}
              disabled={!hasAtLeastTwo}
              testID="add-superset-button"
            >
              <Text
                style={[
                  styles.footerButtonText,
                  !hasAtLeastTwo && styles.footerButtonTextDisabled,
                ]}
              >
                {t("train:workout.picker.superset")}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoider>
      </SafeAreaView>
    </Modal>
  );
}

export const AddExercisePopover = AddExercisePopoverContainer;

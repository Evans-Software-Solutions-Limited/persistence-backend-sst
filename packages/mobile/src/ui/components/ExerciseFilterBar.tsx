import { t as translate } from "@persistence/i18n";
import { ScrollView } from "react-native";
import type {
  CreatedByFilter,
  ExerciseDifficulty,
} from "@/domain/models/exercise";
import { FilterChip } from "@/ui/components/exercises/FilterChip";
import { IconSliders } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

/**
 * Train > Exercises filter rail.
 * Source: ~/Downloads/handoff/design-source/prototype-hubs.jsx:107–119
 * (`TrainExercisesContent`) — a leading advanced-filters chip (sliders icon,
 * opens the advanced modal; filled like a selected chip when advanced
 * filters are applied) + horizontally-scrolling <FilterChip>s. The leading
 * button is a <FilterChip> too, so it shares the rail's height, pill shape
 * and colours (it was a 32pt round <IconBtn> with lucide's ListFilter glyph,
 * which read as a square-root sign beside the chips).
 *
 * One of the curated quick-filter pills. `"all"` is mutually exclusive with
 * every other id (selecting it clears other axes; selecting any other id
 * removes `"all"`). The remaining ids split across two filter axes:
 *
 *   created_by axis: "mine" | "system"
 *   difficulty axis: "beginner" | "intermediate" | "advanced" | "expert"
 *
 * Pills within an axis OR together; pills across axes AND together. `pt` /
 * `physio` variants from the legacy app are deferred until relationship data
 * lands.
 */
export type QuickFilterId = "all" | CreatedByFilter | ExerciseDifficulty;

type QuickFilter = { id: QuickFilterId; label: string };

export const QUICK_FILTERS: readonly QuickFilter[] = [
  {
    id: "all",
    get label() {
      return translate("train:exercise.filters.all");
    },
  },
  {
    id: "mine",
    get label() {
      return translate("train:exercise.filters.mine");
    },
  },
  {
    id: "system",
    get label() {
      return translate("train:exercise.filters.system");
    },
  },
  {
    id: "beginner",
    get label() {
      return translate("reference:difficulty.beginner");
    },
  },
  {
    id: "intermediate",
    get label() {
      return translate("reference:difficulty.intermediate");
    },
  },
  {
    id: "advanced",
    get label() {
      return translate("reference:difficulty.advanced");
    },
  },
  {
    id: "expert",
    get label() {
      return translate("reference:difficulty.expert");
    },
  },
] as const;

export type ExerciseFilterBarProps = {
  /** Currently-selected quick-filter ids. Includes "all" iff nothing else is selected. */
  selectedQuickFilters: QuickFilterId[];
  /**
   * True when the filter modal has any advanced filters applied (muscle group
   * / equipment). Tints the leading filter <IconBtn> with its active state.
   */
  hasAdvancedFilters: boolean;
  onToggleQuickFilter: (id: QuickFilterId) => void;
  onOpenFilterModal: () => void;
  testID?: string;
};

export function ExerciseFilterBar({
  selectedQuickFilters,
  hasAdvancedFilters,
  onToggleQuickFilter,
  onOpenFilterModal,
  testID,
}: ExerciseFilterBarProps) {
  const t = useT();
  return (
    <ScrollView
      horizontal
      // A horizontal ScrollView grows by default; in the screen's column it
      // must only take the rail's own height.
      style={{ flexGrow: 0 }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        gap: 8,
        paddingHorizontal: 16,
        alignItems: "center",
      }}
      testID={testID}
    >
      <FilterChip
        icon={<IconSliders size={15} strokeWidth={2} />}
        active={hasAdvancedFilters}
        onPress={onOpenFilterModal}
        accessibilityLabel={t("train:exercise.filters.open")}
        testID="filter-modal-trigger"
      />

      {QUICK_FILTERS.map((filter) => (
        <FilterChip
          key={filter.id}
          active={selectedQuickFilters.includes(filter.id)}
          onPress={() => onToggleQuickFilter(filter.id)}
          accessibilityLabel={t("train:exercise.filters.chip", {
            label: filter.label,
          })}
          testID={`quick-filter-${filter.id}`}
        >
          {filter.label}
        </FilterChip>
      ))}
    </ScrollView>
  );
}

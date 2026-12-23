import { t } from "@persistence/i18n";
import { useRouter } from "expo-router";
import { FilterSectionListPresenter } from "../../../../src/ui/presenters/FilterSectionListPresenter";
import { useExerciseFiltersPending } from "../../../../src/ui/hooks/useExerciseFiltersPending";
import { useT } from "../../../../src/ui/hooks/useT";
import type { CreatedByFilter } from "../../../../src/domain/models/exercise";

const CREATED_BY_KEYS = {
  mine: "train:exercise.filters.mine",
  system: "train:exercise.filters.system",
} as const satisfies Record<CreatedByFilter, string>;

export default function FiltersIndexScreen() {
  // Subscribes to the language; `selectionSubtitle` reads it too.
  const t = useT();
  const router = useRouter();
  const pending = useExerciseFiltersPending();

  return (
    <FilterSectionListPresenter
      rows={[
        {
          key: "muscles",
          label: t("train:exercise.filters.muscleGroups"),
          subtitle: selectionSubtitle(pending.selectionCounts.muscleGroups),
          onPress: () => router.push("/(app)/exercises/filters/muscles"),
        },
        {
          key: "equipment",
          label: t("train:exercise.filters.equipment"),
          subtitle: selectionSubtitle(pending.selectionCounts.equipment),
          onPress: () => router.push("/(app)/exercises/filters/equipment"),
        },
        {
          key: "difficulty",
          label: t("train:exercise.filters.difficulty"),
          subtitle: selectionSubtitle(pending.selectionCounts.difficulties),
          onPress: () => router.push("/(app)/exercises/filters/difficulty"),
        },
        {
          key: "created-by",
          label: t("train:exercise.filters.createdBy"),
          subtitle: pending.createdBy
            ? t(CREATED_BY_KEYS[pending.createdBy])
            : t("train:exercise.filters.anyone"),
          onPress: () => router.push("/(app)/exercises/filters/created-by"),
        },
      ]}
    />
  );
}

/**
 * Uniform subtitle across axes. The legacy app uses "N selected" rather
 * than category-specific phrasing ("1 piece selected" for equipment is
 * awkward; "1 muscle group selected" is verbose). Keeping this short
 * lets the label column breathe on narrow screens.
 */
function selectionSubtitle(count: number): string {
  if (count === 0) return t("train:exercise.filters.any");
  if (count === 1) return t("train:exercise.filters.oneSelected");
  return t("train:exercise.filters.selected", { number: count });
}

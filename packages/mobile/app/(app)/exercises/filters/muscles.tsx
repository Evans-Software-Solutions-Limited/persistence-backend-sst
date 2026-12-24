import { useMemo, useState } from "react";
import { FilterAxisDetailPresenter } from "../../../../src/ui/presenters/FilterAxisDetailPresenter";
import { useExerciseFiltersPending } from "../../../../src/ui/hooks/useExerciseFiltersPending";
import { useReferenceLists } from "../../../../src/ui/hooks/useReferenceLists";
import { useLanguage, useT } from "../../../../src/ui/hooks/useT";
import { referenceName } from "../../../../src/shared/utils";

/**
 * Muscle Groups axis detail screen.
 *
 * Items come from the reference-list cache — backed by Supabase's
 * `muscle_groups` table. Each row's UUID is the selection key; the
 * visible label is `displayName ?? name` (the DB uses title-case names
 * like "Shoulders", which are fine to display as-is).
 *
 * Pre-M0 the screen filtered `refEntries` against the hardcoded
 * `MUSCLE_GROUPS` enum union, which silently nuked every entry because
 * the enum is lowercase ("shoulders") and the DB is title-case
 * ("Shoulders"). That produced the infamous "No matches" empty-state
 * even when the reference list was fully loaded.
 */
export default function MusclesScreen() {
  const t = useT();
  const language = useLanguage();
  const pending = useExerciseFiltersPending();
  const { muscleGroups: refEntries } = useReferenceLists();
  const [search, setSearch] = useState("");

  const items = useMemo(() => {
    void language; // `referenceName` reads it.
    return refEntries.map((entry) => ({
      key: entry.id,
      label: referenceName("muscleGroup", entry.displayName ?? entry.name),
    }));
  }, [refEntries, language]);

  return (
    <FilterAxisDetailPresenter
      items={items}
      selectedKeys={pending.muscleGroups}
      onToggle={(key) => pending.toggleMuscleGroup(key)}
      searchable
      searchPlaceholder={t("train:exercise.filters.searchMuscles")}
      searchValue={search}
      onSearchChange={setSearch}
      testID="filters-muscles"
    />
  );
}

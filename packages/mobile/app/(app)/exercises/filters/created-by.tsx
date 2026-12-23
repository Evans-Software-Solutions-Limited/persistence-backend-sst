import { FilterAxisDetailPresenter } from "../../../../src/ui/presenters/FilterAxisDetailPresenter";
import { useExerciseFiltersPending } from "../../../../src/ui/hooks/useExerciseFiltersPending";
import { useT } from "../../../../src/ui/hooks/useT";
import type { CreatedByFilter } from "../../../../src/domain/models/exercise";

/**
 * Created-By axis detail screen. Short list, no search. Single-select
 * (radio) — tap the currently selected row to clear it.
 */
export default function CreatedByScreen() {
  const t = useT();
  const pending = useExerciseFiltersPending();
  const items: { key: CreatedByFilter; label: string; sublabel?: string }[] = [
    {
      key: "mine",
      label: t("train:exercise.filters.mine"),
      sublabel: t("train:exercise.filters.mineSublabel"),
    },
    {
      key: "system",
      label: t("train:exercise.filters.system"),
      sublabel: t("train:exercise.filters.systemSublabel"),
    },
  ];

  return (
    <FilterAxisDetailPresenter
      items={items}
      selectedKeys={pending.createdBy ? [pending.createdBy] : []}
      onToggle={(key) => pending.selectCreatedBy(key as CreatedByFilter)}
      testID="filters-created-by"
    />
  );
}

import { useCallback } from "react";
import { localIdFactory } from "@/application/commands/localId";
import { USER_MEALS_MAX } from "@/domain/models/userMeals";
import {
  addUserMeal,
  canRemoveUserMeal,
  displayDefaultName,
  removeUserMeal,
  renameUserMeal,
  reorderUserMeals,
} from "@/domain/services/userMeals.service";
import { useFuelSheets } from "@/state/fuel-sheets";
import { showPopUp } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { YourMealsSheetPresenter } from "@/ui/presenters/fuel/YourMealsSheetPresenter";

/**
 * <YourMealsSheetContainer> — root-mounted N1b (PER-132). Each rename,
 * reorder, add or remove is saved straight away: cached and queued as one
 * `PUT /nutrition/user-meals`, so it works offline.
 *
 * Remove (staging review, 10 Dec) asks first: the meal goes from every
 * day's Log and from Mealprint's day, while food already logged into it
 * stays (the server archives the meal; its entries show under their slot).
 */
export function YourMealsSheetContainer() {
  const t = useT();
  const sheet = useFuelSheets((s) => s.sheet);
  const close = useFuelSheets((s) => s.close);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const visible = sheet === "yourMeals";
  const { meals, isPlaceholder, save } = useUserMeals(visible);

  const onClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);

  const commit = useCallback(
    (next: Parameters<typeof save>[0]) => {
      void save(next).then(() => notifyMutated());
    },
    [save, notifyMutated],
  );

  const onRemove = useCallback(
    (id: string) => {
      const meal = meals.find((m) => m.id === id);
      if (!meal || !canRemoveUserMeal(meals, id)) return;
      showPopUp(
        t("fuel:mealsYours.removeTitle", {
          name: displayDefaultName(meal.name),
        }),
        t("fuel:mealsYours.removeBody"),
        [
          { text: t("cancel"), style: "cancel" },
          {
            text: t("fuel:mealsYours.remove"),
            style: "destructive",
            onPress: () => commit(removeUserMeal(meals, id)),
          },
        ],
      );
    },
    [meals, commit, t],
  );

  return (
    <YourMealsSheetPresenter
      visible={visible}
      onClose={onClose}
      meals={meals.map((m) => ({
        id: m.id,
        name: displayDefaultName(m.name),
        sub: m.defaultKey
          ? t("fuel:mealsYours.default")
          : t("fuel:mealsYours.addedByYou"),
        removable: canRemoveUserMeal(meals, m.id),
      }))}
      editable={!isPlaceholder}
      full={meals.length >= USER_MEALS_MAX}
      onRename={(id, name) => commit(renameUserMeal(meals, id, name))}
      onReorder={(ids) => commit(reorderUserMeals(meals, ids))}
      onAdd={(name) =>
        commit(
          addUserMeal(meals, name, localIdFactory(), new Date().toISOString()),
        )
      }
      onRemove={onRemove}
    />
  );
}

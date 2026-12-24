import { t as translate } from "@persistence/i18n";
import { useState } from "react";

import type { Recipe } from "@/domain/models/nutrition";
import type { TrainerClient } from "@/domain/models/trainerClient";
import { firstName, kcalText } from "@/domain/services/coachMealPlans.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { PickerSheetPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanSheets";
import { useT } from "@/ui/hooks/useT";

/**
 * Share a recipe with a client (Design D: coach → client only, a copy with
 * attribution; sharing it again changes nothing). From the library the
 * recipe is known and a client is picked; from a client's Nutrition tab the
 * client is known and a recipe is picked. Needs a connection.
 */
export function CoachRecipeShareContainer(p: {
  recipe: Recipe | null;
  recipes?: readonly Recipe[] | null;
  client: { id: string; name: string } | null;
  clients?: readonly TrainerClient[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { api } = useAdapters();
  const online = useOnlineStatus();
  const closeAfterSave = useLeaveAfterSave();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"shareGone" | "shareFailed" | null>(null);

  async function share(recipe: Recipe, client: { id: string; name: string }) {
    setBusy(true);
    setError(null);
    const result = await api.shareCoachRecipe(client.id, recipe.id);
    setBusy(false);
    if (result.ok) {
      const { created } = result.value;
      closeAfterSave(p.onClose);
      p.onDone(
        translate(
          created ? "coach:plans.recipeShared" : "coach:plans.recipeAlready",
          {
            recipe: recipe.name,
            name: firstName(client.name),
          },
        ),
      );
      return;
    }
    setError(result.error.status === 404 ? "shareGone" : "shareFailed");
  }

  const pickClient = !p.client;
  const options = pickClient
    ? (p.clients ?? [])
        .filter((c) => c.status === "active")
        .map((c) => ({ id: c.id, title: c.name, disabled: busy || !online }))
    : ((p.recipes ?? null)?.map((r) => ({
        id: r.id,
        title: r.name,
        right: `${kcalText((r.totalKcal ?? 0) / (r.servings > 0 ? r.servings : 1))}`,
        subtitle: t("coach:plans.kcalPortion"),
        disabled: busy || !online,
      })) ?? null);

  const title = pickClient
    ? p.recipe
      ? t("coach:plans.shareRecipe", { recipe: p.recipe.name })
      : t("coach:plans.shareARecipe")
    : t("coach:plans.shareRecipeWith", { name: firstName(p.client!.name) });
  const empty = !online
    ? t("coach:plans.shareOffline")
    : pickClient
      ? t("coach:schedule.noClients")
      : t("coach:plans.noRecipes");

  return (
    <PickerSheetPresenter
      visible
      title={title}
      error={error ? t(`coach:plans.${error}`) : null}
      options={!online ? [] : options}
      empty={empty}
      onPick={(id) => {
        if (pickClient) {
          const c = (p.clients ?? []).find((x) => x.id === id);
          if (c && p.recipe) void share(p.recipe, { id: c.id, name: c.name });
        } else {
          const r = (p.recipes ?? []).find((x) => x.id === id);
          if (r) void share(r, p.client!);
        }
      }}
      onClose={p.onClose}
      testID="share-recipe-sheet"
    />
  );
}

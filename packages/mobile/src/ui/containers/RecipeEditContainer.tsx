import { useCallback } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useGetRecipe } from "@/ui/hooks/useGetRecipe";
import { LibraryEditGatePresenter } from "@/ui/presenters/fuel/LibraryEditGatePresenter";
import { RecipeCreateContainer } from "./RecipeCreateContainer";
import { useT } from "@/ui/hooks/useT";

/**
 * `/(app)/fuel/recipe-edit?id=` — Edit recipe. Waits for `GET /recipes/:id`
 * to settle (or fail offline, falling back to the cached copy), then opens
 * the create form in edit mode seeded from the stored recipe. A copy with no
 * ingredients (a list-only cache row) can't be edited: saving it would
 * replace the real list with nothing.
 */
export function RecipeEditContainer() {
  const t = useT();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const recipe = useGetRecipe(id);
  const onBack = useCallback(() => router.back(), []);

  const settled =
    !recipe.isRefreshing &&
    (!recipe.isStale || recipe.error !== null || id.startsWith("local-"));
  const r = recipe.data;
  if (settled && r && r.ingredients.length > 0) {
    return <RecipeCreateContainer key={r.id} editing={r} />;
  }
  return (
    <LibraryEditGatePresenter
      title={t("fuel:recipe.form.edit")}
      state={settled ? "unavailable" : "loading"}
      onBack={onBack}
      testID="recipe-edit-gate"
    />
  );
}

import { RecipeEditContainer } from "@/ui/containers/RecipeEditContainer";

/**
 * `/(app)/fuel/recipe-edit?id=<recipeId>` — Edit recipe: the create form,
 * seeded from the stored recipe, saving the whole recipe through the offline
 * queue (`PUT /recipes/:id`).
 */
export default function RecipeEditScreen() {
  return <RecipeEditContainer />;
}

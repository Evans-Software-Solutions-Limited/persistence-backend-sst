import { MealEditContainer } from "@/ui/containers/MealEditContainer";

/**
 * `/(app)/fuel/meal-edit?id=<mealId>` — Edit a saved meal: its name and its
 * foods and recipes, saved through the offline queue (`PUT /meals/:id`).
 */
export default function MealEditScreen() {
  return <MealEditContainer />;
}

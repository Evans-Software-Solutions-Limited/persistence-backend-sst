import { MEAL_PLAN_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/lib/form";
import {
  PLAN_ITEMS_PER_MEAL_MAX,
  PLAN_MEALS_MAX,
  PORTION_MAX,
  type PlanEditorValues,
} from "./mealPlans";

/**
 * The coach's plan forms (PER-135) on react-hook-form with TypeBox. Limits
 * are the shared `MEAL_PLAN_LIMITS`, checked on trimmed text as the API
 * checks it: a plan name up to 80 characters, a meal name up to 40, a note up
 * to 500. The server keeps the final say; its 400s map onto these fields.
 */

export const PLAN_NAME_MAX = MEAL_PLAN_LIMITS.storedNameMax;
export const PLAN_MEAL_NAME_MAX = MEAL_PLAN_LIMITS.storedMealNameMax;
export const PLAN_NOTE_MAX = MEAL_PLAN_LIMITS.noteMax;

// Called when a message is shown, so it is in the language in use then.
export const planNameMessage = () =>
  t("webCoachTools:mealPlans.planNameMessage", { max: PLAN_NAME_MAX });
export const mealNameMessage = () =>
  t("webCoachTools:mealPlans.mealNameMessage", { max: PLAN_MEAL_NAME_MAX });
export const mealsMessage = () =>
  t("webCoachTools:mealPlans.mealsMessage", { max: PLAN_MEALS_MAX });
export const itemsMessage = () =>
  t("webCoachTools:mealPlans.itemsMessage", { max: PLAN_ITEMS_PER_MEAL_MAX });
export const portionMessage = () =>
  t("webCoachTools:mealPlans.portionMessage", { max: PORTION_MAX });
export const noteMessage = () =>
  t("webCoachTools:mealPlans.noteMessage", { max: PLAN_NOTE_MAX });

const macros = Type.Object({
  kcal: Type.Number({ minimum: 0 }),
  proteinG: Type.Number({ minimum: 0 }),
  carbsG: Type.Number({ minimum: 0 }),
  fatG: Type.Number({ minimum: 0 }),
});

export const planEditorSchema = Type.Object({
  name: Type.String({
    minLength: 1,
    maxLength: PLAN_NAME_MAX,
    errorMessage: planNameMessage,
  }),
  meals: Type.Array(
    Type.Object({
      key: Type.String(),
      name: Type.String({
        minLength: 1,
        maxLength: PLAN_MEAL_NAME_MAX,
        errorMessage: mealNameMessage,
      }),
      logSlot: Type.String(),
      items: Type.Array(
        Type.Object({
          key: Type.String(),
          name: Type.String(),
          serving: Type.String(),
          source: Type.Object({ kind: Type.String() }),
          perServing: macros,
          // The server's rule (servings > 0, up to 100): a plan built on the
          // phone may hold less than the steppers' quarter step.
          servings: Type.Number({
            exclusiveMinimum: 0,
            maximum: PORTION_MAX,
            errorMessage: portionMessage,
          }),
        }),
        { maxItems: PLAN_ITEMS_PER_MEAL_MAX, errorMessage: itemsMessage },
      ),
    }),
    { minItems: 1, maxItems: PLAN_MEALS_MAX, errorMessage: mealsMessage },
  ),
});

export const planEditorResolver = schemaResolver<PlanEditorValues>(
  planEditorSchema,
  {
    prepare: (v: PlanEditorValues) => ({
      ...v,
      name: v.name.trim(),
      meals: v.meals.map((m) => ({ ...m, name: m.name.trim() })),
    }),
  },
);

/** The API's 400 codes for a refused plan → the editor's fields. */
export const planServerErrors = (): Record<
  string,
  { field: "name" | "meals"; message: string }
> => ({
  invalid_plan_name: { field: "name", message: planNameMessage() },
  invalid_meal_name: { field: "meals", message: mealNameMessage() },
  invalid_item: {
    field: "meals",
    message: t("webCoachTools:mealPlans.invalidItem"),
  },
  food_not_found: {
    field: "meals",
    message: t("webCoachTools:mealPlans.foodGone"),
  },
  recipe_not_found: {
    field: "meals",
    message: t("webCoachTools:mealPlans.recipeGone"),
  },
  meal_not_found: {
    field: "meals",
    message: t("webCoachTools:mealPlans.mealGone"),
  },
});

/** Elysia's 422 schema check (`validation[].path`) → the editor's fields. */
export const planServerFields = (): ServerFieldMap<PlanEditorValues> => ({
  name: { field: "name", message: planNameMessage() },
  meals: { field: "meals", message: mealsMessage() },
});

// ─── C5 Send / Change the note ────────────────────────────────────────────────

export interface NoteValues {
  note: string;
}

export const noteSchema = Type.Object({
  note: Type.String({ maxLength: PLAN_NOTE_MAX, errorMessage: noteMessage }),
});

export const noteResolver = schemaResolver<NoteValues>(noteSchema, {
  prepare: trimmed,
});

export const noteServerFields = (): ServerFieldMap<NoteValues> => ({
  note: { field: "note", message: noteMessage() },
});

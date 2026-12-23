import Elysia, { t } from "elysia";
import { WorkoutService } from "../../repositories/workoutService";
import type { UpdateWorkoutInput } from "../../repositories/workoutRepository";
import {
  findInvalidRepRangeIndex,
  workoutExerciseInputSchema,
} from "../shared/schemas";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { exerciseLanguage, langQuery } from "../../exercises/shared/langQuery";
import {
  assertEntitlement,
  EntitlementError,
} from "../../entitlement/assertEntitlement";

export const workoutsUpdateHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(WorkoutService)
  .patch(
    "/workouts/:id",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const { id } = ctx.params;
      const existing = await ctx.WorkoutRepository.getById(id, userId);
      if (existing?.variationKind === "loadout") {
        const verdict = await assertEntitlement(userId, "loadout");
        if (!verdict.allowed) throw new EntitlementError(verdict, "loadout");
      }
      const {
        name,
        description,
        visibility,
        estimatedDurationMinutes,
        showInOwnerLibrary,
        exercises,
      } = ctx.body;

      if (name !== undefined && name.trim().length === 0) {
        ctx.set.status = 400;
        return {
          code: "workout_name_required",
          error: "Workout name cannot be empty",
        };
      }

      if (exercises) {
        const badIndex = findInvalidRepRangeIndex(exercises);
        if (badIndex !== null) {
          ctx.set.status = 400;
          return {
            code: "exercise_reps_range_invalid",
            error: "targetRepsMin cannot exceed targetRepsMax for any exercise",
          };
        }
      }

      const updateData: UpdateWorkoutInput = {};
      if (name !== undefined) updateData.name = name;
      if (description !== undefined) updateData.description = description;
      if (visibility !== undefined) updateData.visibility = visibility;
      if (estimatedDurationMinutes !== undefined)
        updateData.estimatedDurationMinutes = estimatedDurationMinutes;
      if (showInOwnerLibrary !== undefined)
        updateData.showInOwnerLibrary = showInOwnerLibrary;
      if (exercises !== undefined) updateData.exercises = exercises;

      const workout = await ctx.WorkoutRepository.update(
        id,
        userId,
        updateData,
        exerciseLanguage(ctx.query.lang),
      );

      if (!workout) {
        ctx.set.status = 404;
        return { code: "workout_not_found", error: "Workout not found" };
      }

      return { data: workout };
    },
    {
      params: t.Object({
        id: t.String(),
      }),
      query: t.Object({ lang: langQuery }),
      body: t.Object({
        name: t.Optional(t.String()),
        description: t.Optional(t.Union([t.String(), t.Null()])),
        visibility: t.Optional(
          t.Union([
            t.Literal("private"),
            t.Literal("friends"),
            t.Literal("public"),
          ]),
        ),
        estimatedDurationMinutes: t.Optional(t.Number()),
        showInOwnerLibrary: t.Optional(t.Boolean()),
        exercises: t.Optional(t.Array(workoutExerciseInputSchema)),
      }),
    },
  );

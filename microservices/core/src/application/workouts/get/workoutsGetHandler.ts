import Elysia, { t } from "elysia";
import { WorkoutService } from "../../repositories/workoutService";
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
import { coachChangeFor } from "../../clientWorkouts/coachChange";
import { withWorkoutTranslations } from "../../translation/coachTextReads";

export const workoutsGetHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(WorkoutService)
  .get(
    "/workouts/:id",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const { id } = ctx.params;

      const workout = await ctx.WorkoutRepository.getById(
        id,
        userId,
        exerciseLanguage(ctx.query.lang),
      );

      if (!workout) {
        ctx.set.status = 404;
        return { code: "workout_not_found", error: "Workout not found" };
      }

      if (workout.variationKind === "loadout") {
        const verdict = await assertEntitlement(userId, "loadout");
        if (!verdict.allowed) throw new EntitlementError(verdict, "loadout");
      }

      const [data] = await withWorkoutTranslations(userId, [workout]);
      const coachChange = await coachChangeFor(userId, workout);
      return { data: coachChange ? { ...data!, coachChange } : data };
    },
    {
      params: t.Object({
        id: t.String(),
      }),
      query: t.Object({ lang: langQuery }),
    },
  );

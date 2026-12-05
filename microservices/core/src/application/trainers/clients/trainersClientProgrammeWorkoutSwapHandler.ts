import Elysia, { t } from "elysia";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { swapClientProgrammeWorkoutOnBehalf } from "./swapClientProgrammeWorkout";

/**
 * PATCH /trainers/me/clients/:clientId/program-assignments/:id/workouts —
 * PER-214 Quick edit "Rest of the client's programme": swap `fromWorkoutId`
 * for `toWorkoutId` on every open workout of this client's programme
 * assignment. Authorization, swap, audit and notification live in
 * `swapClientProgrammeWorkoutOnBehalf`.
 */
export const trainersClientProgrammeWorkoutSwapHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .patch(
    "/trainers/me/clients/:clientId/program-assignments/:id/workouts",
    async (ctx) => {
      const { sub: trainerId } = getUser(ctx);
      const { clientId, id: programAssignmentId } = ctx.params as {
        clientId: string;
        id: string;
      };
      const body = ctx.body as { fromWorkoutId: string; toWorkoutId: string };

      const result = await swapClientProgrammeWorkoutOnBehalf({
        trainerId,
        clientId,
        programAssignmentId,
        body,
      });

      if (!result.ok) {
        ctx.set.status = result.status;
        return result.body;
      }

      return { data: result.data };
    },
    {
      params: t.Object({
        clientId: t.String({ minLength: 1 }),
        id: t.String({ minLength: 1 }),
      }),
      body: t.Object({
        fromWorkoutId: t.String({ minLength: 1 }),
        toWorkoutId: t.String({ minLength: 1 }),
      }),
    },
  );

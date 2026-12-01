import Elysia, { t } from "elysia";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { assertTrainerCanActForClient } from "../../relationships/assertTrainerCanActForClient";
import { ProgramAssignmentRepository } from "../../repositories/programAssignmentRepository";

/**
 * GET /trainers/me/clients/:clientId/workout-assignments — the coach's OPEN,
 * plan-visible assignments for one client, resolved to concrete workouts
 * (M18). The coach-side "today's session / upcoming" surface that Swap +
 * Start-live act on. Gated read, no audit.
 *
 * PER-140: `?scope=single` lists only single workouts (no programme), so a
 * long sequence programme can't fill the 20 rows and hide them. Without it
 * the response is unchanged (1.2.0 phones).
 */
export const trainersClientWorkoutAssignmentsListHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/trainers/me/clients/:clientId/workout-assignments",
    async (ctx) => {
      const { sub: trainerId } = getUser(ctx);
      const { clientId } = ctx.params as { clientId: string };

      const verdict = await assertTrainerCanActForClient(trainerId, clientId);
      if (!verdict.allowed) {
        ctx.set.status = verdict.status;
        return verdict.body;
      }

      const repo = new ProgramAssignmentRepository();
      const assignments =
        ctx.query.scope === "single"
          ? await repo.listOpenAssignmentsForClient(
              trainerId,
              clientId,
              undefined,
              undefined,
              { singlesOnly: true },
            )
          : await repo.listOpenAssignmentsForClient(trainerId, clientId);

      return { data: { assignments } };
    },
    {
      params: t.Object({ clientId: t.String({ minLength: 1 }) }),
      query: t.Object({ scope: t.Optional(t.Literal("single")) }),
    },
  );

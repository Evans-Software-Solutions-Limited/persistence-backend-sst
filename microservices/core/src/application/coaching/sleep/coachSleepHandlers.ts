import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { resolveCoachScope } from "../../relationships/resolveCoachScope";
import { notSharedBody } from "../../relationships/sharingAreas";
import { auditClientDataRead } from "../../relationships/auditClientDataRead";
import { TrainingReadRepository } from "../../training/trainingReadRepository";
import { lastDays } from "../clientSections/clientSectionsModels";
import { CoachSleepRepository } from "./coachSleepRepository";

/**
 * PER-212 PR B: `GET /trainers/me/clients/:clientId/sleep?days=7|14|28`. A
 * coach reads a client's Sleep and heart data: each night's sleep and the
 * resting heart rate, over the client's last `days` local days (7 by
 * default), newest first.
 *
 * - `resolveCoachScope` first: role, an ACTIVE relationship with this
 *   client, neither account deleted (403 otherwise).
 * - 403 `not_shared` (area `sleep`) when the client has not shared Sleep
 *   and heart data with this coach. That includes every client while the
 *   area's release flag is off (`coachSleepSharingEnabled`), which stays off
 *   until Brad signs off the DPIA, legal drafts and consent copy.
 * - The read is audited (`sleep_heart`, specs/27), and the repository masks
 *   each query by the relationship and `sharesArea` again.
 */
export const coachSleepHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/trainers/me/clients/:clientId/sleep",
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const scope = await resolveCoachScope(trainerId, ctx.params.clientId);
      if (!scope.allowed) {
        ctx.set.status = scope.status;
        return scope.body;
      }
      const { clientId, sharing } = scope.scope;
      if (!sharing.sleep) {
        ctx.set.status = 403;
        return notSharedBody("sleep");
      }
      // Best-effort and never throws (see the helper).
      await auditClientDataRead({
        trainerId,
        clientId,
        dataCategory: "sleep_heart",
        route: "/trainers/me/clients/:clientId/sleep",
      });

      const { timezone } = await new TrainingReadRepository().profileBasics(
        clientId,
      );
      const window = lastDays(
        new Date(),
        timezone,
        Number(ctx.query.days ?? 7),
      );
      const repo = new CoachSleepRepository();
      const [nights, restingHeartRate] = await Promise.all([
        repo.nights(trainerId, clientId, window.from, window.to),
        repo.restingHeartRate(trainerId, clientId, window.from, window.to),
      ]);
      return {
        data: { from: window.from, to: window.to, nights, restingHeartRate },
      };
    },
    {
      params: t.Object({ clientId: t.String({ format: "uuid" }) }),
      query: t.Object({
        days: t.Optional(
          t.Union([t.Literal("7"), t.Literal("14"), t.Literal("28")]),
        ),
      }),
    },
  );

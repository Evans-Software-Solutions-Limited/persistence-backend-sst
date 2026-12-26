import Elysia, { t } from "elysia";
import { NotificationService } from "../../repositories/notificationService";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

/** The newest `createdAt` the user could see when they removed it. */
const seen = t.Object({ seenAt: t.String({ format: "date-time" }) });

/**
 * PER-242: remove notifications from the caller's list. They are hidden, not
 * deleted, and what they were about isn't touched. Both are safe to repeat,
 * because the phone sends them from its offline queue.
 *
 * - POST /notifications/:id/dismiss: one. 404 when it isn't the caller's.
 * - POST /notifications/dismiss: everything up to `seenAt`.
 */
export const notificationsDismissHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(NotificationService)
  .post(
    "/notifications/dismiss",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const dismissed = await ctx.NotificationRepository.dismissAll(
        userId,
        new Date(ctx.body.seenAt),
      );
      return { data: { dismissed } };
    },
    { body: seen },
  )
  .post(
    "/notifications/:id/dismiss",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const found = await ctx.NotificationRepository.dismiss(
        userId,
        ctx.params.id,
        new Date(ctx.body.seenAt),
      );
      if (!found) {
        ctx.set.status = 404;
        return {
          code: "notification_not_found",
          error: "Notification not found",
        };
      }
      return { data: { id: ctx.params.id } };
    },
    { params: t.Object({ id: t.String({ format: "uuid" }) }), body: seen },
  );

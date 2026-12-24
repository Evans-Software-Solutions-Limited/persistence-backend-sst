import Elysia, { t } from "elysia";
import { eq } from "drizzle-orm";
import {
  contentTranslationReports,
  contentTranslations,
} from "@persistence/db";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { getDb } from "@persistence/db/client";
import { rateLimitExceeded } from "../leads/rateLimit";

/**
 * "Report translation" on coaching text (PER-246, L11).
 *
 *   POST /translations/:id/report → 204
 *
 * `id` comes with each translation, so only people who could read the original
 * have it. The answer is the same whether or not it exists (it may have been
 * edited away), so the route says nothing about other people's text. Reporting
 * twice counts once. Nothing happens automatically.
 */
export const REPORTS_PER_MINUTE = 30;

export const translationReportRoutes = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .post(
    "/translations/:id/report",
    async (ctx) => {
      const reporterId = getUser(ctx).sub;
      if (
        rateLimitExceeded(
          `translation-report:${reporterId}`,
          REPORTS_PER_MINUTE,
          60_000,
        )
      ) {
        ctx.set.status = 429;
        return {
          code: "rate_limited",
          message: "Too many attempts. Try again later.",
        };
      }
      await getDb().transaction(async (tx) => {
        const [found] = await tx
          .select({ id: contentTranslations.id })
          .from(contentTranslations)
          .where(eq(contentTranslations.id, ctx.params.id))
          .for("key share");
        if (!found) return;
        await tx
          .insert(contentTranslationReports)
          .values({ translationId: found.id, reporterId })
          .onConflictDoNothing();
      });
      return new Response(null, { status: 204 });
    },
    { params: t.Object({ id: t.String({ format: "uuid" }) }) },
  );

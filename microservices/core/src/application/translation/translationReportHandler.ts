import Elysia, { t } from "elysia";
import { inArray } from "drizzle-orm";
import { COACH_FORM_LIMITS } from "@persistence/form-limits";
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
 *   POST /translations/report { ids } → 204
 *
 * One line on screen can stand for several translations (a form question, its
 * help and its choices), so they come together and count as one report. An id
 * comes with each translation, so only people who could read the original have
 * it. The answer is the same whether or not it exists (it may have been
 * edited away), so the route says nothing about other people's text. Reporting
 * twice counts once. Nothing happens automatically.
 */
export const REPORTS_PER_MINUTE = 30;
/** More than any one line stands for. */
export const MAX_IDS_PER_REPORT = COACH_FORM_LIMITS.maxOptions + 8;

export const translationReportRoutes = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .post(
    "/translations/report",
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
        const found = await tx
          .select({ id: contentTranslations.id })
          .from(contentTranslations)
          .where(inArray(contentTranslations.id, ctx.body.ids))
          .orderBy(contentTranslations.id)
          .for("key share");
        if (found.length === 0) return;
        await tx
          .insert(contentTranslationReports)
          .values(found.map((f) => ({ translationId: f.id, reporterId })))
          .onConflictDoNothing();
      });
      return new Response(null, { status: 204 });
    },
    {
      body: t.Object({
        ids: t.Array(t.String({ format: "uuid" }), {
          minItems: 1,
          maxItems: MAX_IDS_PER_REPORT,
        }),
      }),
    },
  );

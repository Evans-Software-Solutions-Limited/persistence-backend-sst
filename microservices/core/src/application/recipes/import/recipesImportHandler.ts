import { randomUUID } from "node:crypto";
import { AiUsageMeter } from "../../ai/provider/aiUsageMeter";
import { hasAiBudget } from "../../ai/aiBudget";
import Elysia, { t } from "elysia";
import { safeRecipeFetch, RecipeFetchError } from "../services/url-fetch";
import { parseRecipeFromHtml } from "../services/parseRecipe";
import { readableRecipeText } from "../services/parseVisibleRecipe";
import {
  extractRecipeFromText,
  prepareRecipeAiText,
  RECIPE_TEXT_LIMIT,
} from "../services/aiRecipeFromText";
import { assertEntitlement } from "../../entitlement/assertEntitlement";
import { AiUsageLogService } from "../../repositories/aiUsageLogService";

const parsedLimit = Number(process.env.AI_RECIPE_DAILY_LIMIT);
const DAILY_LIMIT =
  Number.isFinite(parsedLimit) && parsedLimit > 0
    ? Math.floor(parsedLimit)
    : 12;
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

/** Authenticated URL import: guarded fetch → structured/readable parsing →
 * entitled, quota-reserved text-only AI fallback. All unreadable/unavailable
 * fallback paths retain manual recovery; model output never triggers a fetch. */
export const recipesImportHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(AiUsageLogService)
  .post(
    "/recipes/import",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);

      let html: string;
      let finalUrl: string;
      try {
        ({ html, finalUrl } = await safeRecipeFetch(ctx.body.url));
      } catch (e) {
        if (e instanceof RecipeFetchError) {
          ctx.set.status = 400;
          return { error: e.reason };
        }
        throw e;
      }

      let parsed = parseRecipeFromHtml(html);
      if (!parsed) {
        const text = prepareRecipeAiText(
          readableRecipeText(html, RECIPE_TEXT_LIMIT + 1),
        );
        if (text) {
          try {
            const reservationId = randomUUID();
            const verdict = await assertEntitlement(userId, "ai_access");
            if (
              verdict.allowed &&
              // Per-user AI spend budget (spec-29 Phase 1). Checked before the
              // reservation so a refused call does not use up the daily quota.
              (await hasAiBudget(userId, "/recipes/import")) &&
              (await ctx.AiUsageLogRepository.reserveForUserToday({
                userId,
                endpoint: "/recipes/import",
                limit: DAILY_LIMIT,
                requestSizeBytes: Buffer.byteLength(text),
                id: reservationId,
              }))
            ) {
              const startedAt = Date.now();
              const meter = new AiUsageMeter();
              parsed = await meter.run(() => extractRecipeFromText(text));
              await ctx.AiUsageLogRepository.recordReservedUsage({
                userId,
                id: reservationId,
                ms: Date.now() - startedAt,
                usage: meter.total(),
              }).catch((logError: unknown) => {
                // Best-effort: the parsed recipe must survive a failed write.
                console.error(
                  `[ai-usage-log] failed to record /recipes/import: ${
                    logError instanceof Error
                      ? logError.message
                      : String(logError)
                  }`,
                );
              });
            }
          } catch {
            // Fail closed if entitlement, quota storage or inference is unavailable.
            // Never log page content, signed source URLs or provider payloads.
          }
        }
      }
      if (!parsed) {
        ctx.set.status = 422;
        return { error: "no_recipe_microdata" };
      }

      return {
        data: {
          ...parsed,
          extractionMethod: parsed.extractionMethod ?? "structured",
          sourceUrl: finalUrl,
        },
      };
    },
    {
      body: t.Object({ url: t.String({ minLength: 1, maxLength: 8192 }) }),
    },
  );

import Elysia, { t } from "elysia";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { readWeeklySummary } from "../services/weeklySummaryRead";

export type { WeeklySummaryModule } from "../services/weeklySummaryRead";

const params = t.Object({ clientId: t.String({ minLength: 1 }) });

/**
 * The coach AI weekly summary for one client (design B D4, PER-156). Both
 * routes run the same read (`readWeeklySummary`): it returns the shared cached
 * summary for this coach–client relationship and generates a new one when it
 * is due, so the coach never has to press a button.
 *
 *  - `GET /trainers/me/clients/:clientId/ai-summary` — the read the screens
 *    use (PER-128). Brad, 29 Nov: reading a client returns a summary when one
 *    is due.
 *  - `POST /trainers/me/clients/:clientId/ai-summary` `{ manual? }` — kept for
 *    1.2.0 bundles, which call it when the client detail has no summary and
 *    from their Regenerate button. `manual: true` skips only the 24-hour
 *    freshness step; the evidence check and the once-a-day cap still apply.
 *
 * Responses: 200 `{ data }` (state 'ready' | 'firstWeek' | 'generating'),
 * 403 not your client, 402 no `ai_access` (core error handler), 429
 * `ai_daily_limit` / `ai_budget_exhausted` and 503 `ai_unavailable` with the
 * facts — the last three only when there is no cached summary to serve.
 *
 * Writes no `trainer_actions_audit` row: nothing on the client's record
 * changes, only the coach's cache. Mounted as its own sub-app (a sibling of
 * the client-detail GET) to keep the root Elysia type instantiation under
 * TS's depth ceiling (TS2589).
 */
export const trainersMeGenerateClientAiSummaryHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/trainers/me/clients/:clientId/ai-summary",
    async (ctx) => {
      const { sub: trainerId } = getUser(ctx);
      const result = await readWeeklySummary({
        trainerId,
        clientId: ctx.params.clientId,
        manual: false,
      });
      ctx.set.status = result.status;
      return result.body;
    },
    { params },
  )
  .post(
    "/trainers/me/clients/:clientId/ai-summary",
    async (ctx) => {
      const { sub: trainerId } = getUser(ctx);
      const manual =
        (ctx.body as { manual?: boolean } | undefined)?.manual === true;
      const result = await readWeeklySummary({
        trainerId,
        clientId: ctx.params.clientId,
        manual,
      });
      ctx.set.status = result.status;
      return result.body;
    },
    {
      params,
      body: t.Optional(t.Object({ manual: t.Optional(t.Boolean()) })),
    },
  );

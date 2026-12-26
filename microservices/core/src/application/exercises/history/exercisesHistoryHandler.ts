import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import {
  ExerciseHistoryRepository,
  type ExerciseHistoryCursor,
} from "../../repositories/exerciseHistoryRepository";
import { localDateISO } from "../../streaks/period";
import { TrainingReadRepository } from "../../training/trainingReadRepository";

const PAGE = 20;
const MAX_PAGE = 50;
const CURSOR =
  /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)_([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

const encodeCursor = (c: ExerciseHistoryCursor) =>
  `${c.startedAt.toISOString()}_${c.id}`;

function decodeCursor(value: string): ExerciseHistoryCursor | null {
  const match = CURSOR.exec(value);
  const startedAt = match && new Date(match[1]!);
  return startedAt && !Number.isNaN(startedAt.getTime())
    ? { startedAt, id: match[2]! }
    : null;
}

/**
 * `GET /exercises/:id/history?limit=20&cursor=…` (PER-247): one exercise
 * across the signed-in user's finished workouts, newest first. The first page
 * also carries the overview (facts and the chart's 12 months).
 *
 * `day` is the owner's local day, the one `/users/me/history?date=` files the
 * workout under, so the app can open it from there.
 */
export const exercisesHistoryHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/exercises/:id/history",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const { cursor, limit = PAGE } = ctx.query;
      const after = cursor ? decodeCursor(cursor) : null;
      if (cursor && !after) {
        ctx.set.status = 400;
        return { code: "invalid_query", message: "Unknown cursor" };
      }
      const repo = new ExerciseHistoryRepository();
      const [profile, page, overview] = await Promise.all([
        new TrainingReadRepository().profileBasics(userId),
        repo.getWorkouts(userId, ctx.params.id, {
          limit,
          ...(after ? { after } : {}),
        }),
        after ? null : repo.getOverview(userId, ctx.params.id),
      ]);
      const day = (startedAt: string) =>
        localDateISO(new Date(startedAt), profile.timezone);
      return {
        data: {
          overview: overview && {
            ...overview,
            points: overview.points.map((p) => ({
              ...p,
              day: day(p.startedAt),
            })),
          },
          workouts: page.workouts.map((w) => ({ ...w, day: day(w.startedAt) })),
          nextCursor: page.next && encodeCursor(page.next),
        },
      };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      query: t.Object({
        limit: t.Optional(t.Integer({ minimum: 1, maximum: MAX_PAGE })),
        cursor: t.Optional(t.String()),
      }),
    },
  );

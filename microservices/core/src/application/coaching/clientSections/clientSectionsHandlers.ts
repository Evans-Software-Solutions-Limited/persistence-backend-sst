import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { resolveCoachScope } from "../../relationships/resolveCoachScope";
import { auditClientDataRead } from "../../relationships/auditClientDataRead";
import { TrainingReadRepository } from "../../training/trainingReadRepository";
import { ClientSectionsRepository } from "./clientSectionsRepository";
import {
  coachChangesModel,
  habitsWeekModel,
  lastSevenDays,
  trainingWeekModel,
} from "./clientSectionsModels";

/**
 * PER-159: three additive, read-only coach routes for the client Overview
 * (C3) and Training tab (C3.1) sections that had no read yet. New paths
 * only, so 1.2.0 phones are untouched.
 *
 * Every route runs `resolveCoachScope` first (role, an active relationship,
 * neither account deleted) and reads only the client it allowed. The habits
 * route also honours the coach's C3.9 Habits switch. Training has no switch
 * (it is always on), and coach changes are the caller's own rows.
 */

const authed = () =>
  new Elysia()
    .derive(async ({ headers }) => ({
      user: await getAuthUser(headers.authorization),
    }))
    .onBeforeHandle(requireAuth);

const params = t.Object({ clientId: t.String({ format: "uuid" }) });

/** Most changes a coach is shown (the canvas lists a handful). */
export const COACH_CHANGES_LIMIT = 20;

/**
 * `GET /trainers/me/clients/:clientId/training-week`: the client's last 7
 * local days of training (the week strip, each workout, totals, records)
 * and this coach's sessions-per-week target.
 */
export const trainingWeekHandler = authed().get(
  "/trainers/me/clients/:clientId/training-week",
  async (ctx) => {
    const trainerId = getUser(ctx).sub;
    const scope = await resolveCoachScope(trainerId, ctx.params.clientId);
    if (!scope.allowed) {
      ctx.set.status = scope.status;
      return scope.body;
    }
    const { clientId, settings } = scope.scope;
    await auditClientDataRead({
      trainerId,
      clientId,
      dataCategory: "training_week",
      route: "/trainers/me/clients/:clientId/training-week",
    }).catch(() => {});

    const repo = new TrainingReadRepository();
    const now = new Date();
    const { timezone } = await repo.profileBasics(clientId);
    const window = lastSevenDays(now, timezone);
    const [sessions, records] = await Promise.all([
      repo.sessions(clientId, timezone, window.from, window.to),
      repo.records(clientId, timezone, window.from, window.to),
    ]);
    return {
      data: trainingWeekModel({
        window,
        timezone,
        sessions,
        records,
        sessionsTarget: settings.sessionsPerWeek,
        asOf: now.toISOString(),
      }),
    };
  },
  { params },
);

/**
 * `GET /trainers/me/clients/:clientId/habits-week`: each habit and the days
 * it was done in the last 7. 403 `habits_off` when the coach switched Habits
 * off for this client (C3.9).
 */
export const habitsWeekHandler = authed().get(
  "/trainers/me/clients/:clientId/habits-week",
  async (ctx) => {
    const trainerId = getUser(ctx).sub;
    const scope = await resolveCoachScope(trainerId, ctx.params.clientId);
    if (!scope.allowed) {
      ctx.set.status = scope.status;
      return scope.body;
    }
    if (!scope.scope.settings.features.habits) {
      ctx.set.status = 403;
      return {
        code: "habits_off",
        message: "Habits are switched off for this client",
      };
    }
    const { clientId } = scope.scope;
    await auditClientDataRead({
      trainerId,
      clientId,
      dataCategory: "habits",
      route: "/trainers/me/clients/:clientId/habits-week",
    }).catch(() => {});

    const now = new Date();
    const { timezone } = await new TrainingReadRepository().profileBasics(
      clientId,
    );
    const window = lastSevenDays(now, timezone);
    const repo = new ClientSectionsRepository();
    const [configs, completions] = await Promise.all([
      repo.habitConfigs(clientId),
      repo.habitCompletions(clientId, window.from, window.to),
    ]);
    return {
      data: habitsWeekModel({
        window,
        configs,
        completions,
        asOf: now.toISOString(),
      }),
    };
  },
  { params },
);

/**
 * `GET /trainers/me/clients/:clientId/coach-changes`: the changes the
 * calling coach made to this client's training, newest first. Another
 * coach's changes are never included.
 */
export const coachChangesHandler = authed().get(
  "/trainers/me/clients/:clientId/coach-changes",
  async (ctx) => {
    const trainerId = getUser(ctx).sub;
    const scope = await resolveCoachScope(trainerId, ctx.params.clientId);
    if (!scope.allowed) {
      ctx.set.status = scope.status;
      return scope.body;
    }
    const { clientId } = scope.scope;
    await auditClientDataRead({
      trainerId,
      clientId,
      dataCategory: "coach_changes",
      route: "/trainers/me/clients/:clientId/coach-changes",
    }).catch(() => {});
    const rows = await new ClientSectionsRepository().coachChanges(
      trainerId,
      clientId,
    );
    return {
      data: coachChangesModel({
        rows,
        limit: COACH_CHANGES_LIMIT,
        asOf: new Date().toISOString(),
      }),
    };
  },
  { params },
);

/** Grouped so `coachingRoutes` adds one `.use()`. */
export const clientSectionsRoutes = new Elysia()
  .use(trainingWeekHandler)
  .use(habitsWeekHandler)
  .use(coachChangesHandler);

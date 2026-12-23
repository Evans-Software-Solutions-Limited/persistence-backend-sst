import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { exerciseLanguage, langQuery } from "../../exercises/shared/langQuery";
import { resolveCoachScope } from "../../relationships/resolveCoachScope";
import {
  habitCategoryShared,
  notSharedBody,
} from "../../relationships/sharingAreas";
import { auditClientDataRead } from "../../relationships/auditClientDataRead";
import { TrainingReadRepository } from "../../training/trainingReadRepository";
import { ClientSectionsRepository } from "./clientSectionsRepository";
import {
  coachChangesModel,
  habitsWeekModel,
  lastDays,
  lastSevenDays,
  notesTimelineModel,
  trainingWeekModel,
} from "./clientSectionsModels";
import { clientAdherenceReport } from "../../adherence/coachAdherence";
import { localDateIn, safeTimeZone } from "../../adherence/computeAdherence";
import { listClientForms } from "../forms/requestsRepository";
import { ExpectedWeekRepository } from "./expectedWeekRepository";
import { expectedWeekModel } from "./expectedWeekModel";

/**
 * PER-159: three additive, read-only coach routes for the client Overview
 * (C3) and Training tab (C3.1) sections that had no read yet. New paths
 * only, so 1.2.0 phones are untouched.
 *
 * Every route runs `resolveCoachScope` first (role, an active relationship,
 * neither account deleted) and reads only the client it allowed. The habits
 * route also honours the coach's C3.9 Habits switch. Training has no switch
 * (it is always on), and coach changes are the caller's own rows.
 *
 * PER-218 adds the Body / Habits / Notes tabs (C3.5, C3.8): habits-week
 * takes `?days=28` for the Habits tab's 4 weeks, and the notes timeline is
 * a fourth read of the caller's own rows.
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
    // PER-212: Workouts and records not shared → "Not shared".
    if (!scope.scope.sharing.workouts) {
      ctx.set.status = 403;
      return notSharedBody("workouts");
    }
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
    const language = exerciseLanguage(ctx.query.lang);
    const [sessions, records] = await Promise.all([
      repo.sessions(clientId, timezone, window.from, window.to, language),
      repo.records(clientId, timezone, window.from, window.to, language),
    ]);
    const programmeSlots = await new ClientSectionsRepository().programmeSlots(
      trainerId,
      clientId,
      sessions.map((s) => s.id),
    );
    return {
      data: trainingWeekModel({
        window,
        timezone,
        sessions,
        programmeSlots,
        records,
        sessionsTarget: settings.sessionsPerWeek,
        asOf: now.toISOString(),
      }),
    };
  },
  { params, query: t.Object({ lang: langQuery }) },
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
    // PER-212: Habits and steps not shared → "Not shared".
    const { sharing } = scope.scope;
    if (!sharing.habits) {
      ctx.set.status = 403;
      return notSharedBody("habits");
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
    // PER-218: the Habits tab (C3.5c) reads the last 4 weeks.
    const window = lastDays(now, timezone, ctx.query.days === "28" ? 28 : 7);
    const repo = new ClientSectionsRepository();
    // Gym habits are scored from completed sessions. Read a day either side
    // of the window in UTC; the model keeps the client's local days in it.
    const since = new Date(`${window.from}T00:00:00.000Z`);
    since.setUTCDate(since.getUTCDate() - 1);
    const until = new Date(`${window.to}T00:00:00.000Z`);
    until.setUTCDate(until.getUTCDate() + 2);
    const [allConfigs, completions, gymSessions] = await Promise.all([
      repo.habitConfigs(clientId),
      repo.habitCompletions(clientId, window.from, window.to),
      sharing.workouts
        ? repo.completedSessionTimes(clientId, since, until)
        : Promise.resolve([]),
    ]);
    // A habit that also reads workouts or food needs that area too.
    const configs = allConfigs.filter((c) =>
      habitCategoryShared(c.category, sharing),
    );
    return {
      data: habitsWeekModel({
        window,
        configs,
        completions,
        asOf: now.toISOString(),
        trainerId,
        gymSessions,
        timeZone: timezone,
      }),
    };
  },
  {
    params,
    query: t.Object({
      days: t.Optional(t.Union([t.Literal("7"), t.Literal("28")])),
    }),
  },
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

/** Most notes timeline entries a coach is shown. */
export const NOTES_TIMELINE_LIMIT = 100;

/**
 * `GET /trainers/me/clients/:clientId/notes-timeline` (PER-218, C3.8a): the
 * calling coach's private notes, the briefs they sent and their past
 * session notes for this client, newest first. Every row is the caller's
 * own, so another coach of the same athlete never sees them; Notes has no
 * C3.9 switch. The writes are the existing note and brief routes.
 */
export const notesTimelineHandler = authed().get(
  "/trainers/me/clients/:clientId/notes-timeline",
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
      dataCategory: "notes_timeline",
      route: "/trainers/me/clients/:clientId/notes-timeline",
    }).catch(() => {});
    const now = new Date();
    const repo = new ClientSectionsRepository();
    const [notes, briefs, sessions] = await Promise.all([
      repo.privateNotes(trainerId, clientId),
      repo.briefs(trainerId, clientId),
      repo.sessionNotes(trainerId, clientId, now),
    ]);
    return {
      data: notesTimelineModel({
        notes,
        briefs,
        sessions,
        limit: NOTES_TIMELINE_LIMIT,
        asOf: now.toISOString(),
      }),
    };
  },
  { params },
);

/**
 * `GET /trainers/me/clients/:clientId/expected-week` (PER-221, C10f): what
 * the client is expected to do this week and where each stands: the Next
 * workout against the weekly sessions target, and each form (Outstanding,
 * Overdue, Not sent yet or Done). Programme work has no dates, so the week
 * is the rolling 7 days the This week band uses (see `expectedWeekModel`).
 * Forms follow the coach's C3.9 Check-ins switch: off, none are listed.
 */
export const expectedWeekHandler = authed().get(
  "/trainers/me/clients/:clientId/expected-week",
  async (ctx) => {
    const trainerId = getUser(ctx).sub;
    const scope = await resolveCoachScope(trainerId, ctx.params.clientId);
    if (!scope.allowed) {
      ctx.set.status = scope.status;
      return scope.body;
    }
    const { clientId, relationshipId, activatedAt, settings } = scope.scope;
    await auditClientDataRead({
      trainerId,
      clientId,
      dataCategory: "expected_week",
      route: "/trainers/me/clients/:clientId/expected-week",
    }).catch(() => {});

    const now = new Date();
    const { timezone } = await new TrainingReadRepository().profileBasics(
      clientId,
    );
    const timeZone = safeTimeZone(timezone);
    const repo = new ExpectedWeekRepository();
    const [report, next, forms] = await Promise.all([
      clientAdherenceReport(scope.scope, "7d", now),
      repo.nextWorkout(trainerId, clientId, localDateIn(now, timeZone)),
      settings.features.checkIns
        ? listClientForms(
            {
              kind: "active",
              trainerId,
              clientId,
              relationshipId,
              activatedAt: activatedAt ? new Date(activatedAt) : null,
            },
            undefined,
            now,
          )
        : Promise.resolve([]),
    ]);
    const pending = await repo.pendingRequests(
      trainerId,
      clientId,
      forms.flatMap((f) => (f.pendingRequestId ? [f.pendingRequestId] : [])),
    );
    return {
      data: expectedWeekModel({
        training: report.training ?? null,
        next,
        forms,
        pending,
        timeZone,
        now,
      }),
    };
  },
  { params },
);

/** Grouped so `coachingRoutes` adds one `.use()`. */
export const clientSectionsRoutes = new Elysia()
  .use(trainingWeekHandler)
  .use(habitsWeekHandler)
  .use(coachChangesHandler)
  .use(notesTimelineHandler)
  .use(expectedWeekHandler);

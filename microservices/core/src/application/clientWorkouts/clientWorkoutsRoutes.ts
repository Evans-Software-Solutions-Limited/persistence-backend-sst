import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { getDb } from "@persistence/db/client";
import { exerciseLanguage, langQuery } from "../exercises/shared/langQuery";
import { auditClientDataRead } from "../relationships/auditClientDataRead";
import {
  resolveCoachScope,
  type CoachScope,
} from "../relationships/resolveCoachScope";
import { notSharedBody } from "../relationships/sharingAreas";
import {
  findInvalidRepRangeIndex,
  workoutExerciseInputSchema,
  type WorkoutExerciseInputBody,
} from "../workouts/shared/schemas";
import { tellClients } from "./changeNotice";
import {
  ClientWorkoutsRepository,
  type SaveRefusal,
  type SaveResult,
} from "./clientWorkoutsRepository";
import { readFinishedWorkout } from "./finishedWorkout";

/**
 * A coach reads and changes one client's workouts (PER-262). The contract is
 * the "API contract" comment on PER-262. Every route goes through
 * `resolveCoachScope`: a coach, linked to this client now.
 */

const uuid = t.String({ format: "uuid" });
const lang = t.Object({ lang: langQuery });
const whole = (maximum: number) =>
  t.Optional(t.Union([t.Integer({ minimum: 0, maximum }), t.Null()]));
const DAY_SECONDS = 86_400;

const exercise = t.Object({
  ...workoutExerciseInputSchema.properties,
  exerciseId: uuid,
  sortOrder: t.Integer({ minimum: 0, maximum: 10_000 }),
  supersetGroup: whole(10_000),
  targetSets: whole(100),
  targetDurationSeconds: whole(DAY_SECONDS),
  restSeconds: whole(DAY_SECONDS),
  notes: t.Optional(t.Union([t.String({ maxLength: 2000 }), t.Null()])),
});

const OFF = {
  trainingPlan: {
    code: "training_plan_off",
    message: "The training plan is switched off for this client",
  },
  workoutLogging: {
    code: "workout_logging_off",
    message: "Workout logging is switched off for this client",
  },
} as const;

const REFUSALS: Record<
  SaveRefusal["code"],
  { code: string; status: 403 | 404 | 409 | 422; message: string }
> = {
  not_your_client: {
    code: "not_your_client",
    status: 403,
    message: "You can only act for your active clients",
  },
  workout_not_on_plan: {
    code: "workout_not_on_plan",
    status: 404,
    message: "This workout isn't on this client's plan",
  },
  workout_changed: {
    code: "workout_changed",
    status: 409,
    message: "This workout has changed since it was opened",
  },
  no_own_version: {
    code: "no_own_version",
    status: 409,
    message: "This client already uses the Library copy",
  },
  reach_unavailable: {
    code: "reach_unavailable",
    status: 409,
    message: "This change can't be saved that way",
  },
  no_changes: {
    code: "no_changes",
    status: 422,
    message: "Nothing is different",
  },
  exercise_not_found: {
    code: "exercise_not_found",
    status: 422,
    message: "Exercise not found",
  },
  invalid_also_swap: {
    code: "invalid_also_swap",
    status: 422,
    message: "The exercise can't be swapped in that workout",
  },
};

interface Refused {
  status: 403;
  body: object;
}

async function coachScope(
  trainerId: string,
  clientId: string,
  feature: keyof typeof OFF,
): Promise<{ scope: CoachScope } | { refused: Refused }> {
  const verdict = await resolveCoachScope(trainerId, clientId);
  if (!verdict.allowed)
    return { refused: { status: verdict.status, body: verdict.body } };
  if (!verdict.scope.settings.features[feature])
    return { refused: { status: 403, body: OFF[feature] } };
  return { scope: verdict.scope };
}

/** May this coach see what the client has done, not only what's planned? */
const seesHistory = ({ sharing, settings }: CoachScope) =>
  sharing.workouts && settings.features.workoutLogging;

/** Answer a save, and tell the clients it changed something for. */
async function answer(
  set: { status?: number | string },
  result: SaveResult,
  p: { trainerId: string; clientId: string; replyFollows: boolean },
) {
  if (!result.ok) {
    const { status, message } = REFUSALS[result.refusal.code];
    set.status = status;
    return { ...result.refusal, message };
  }
  await tellClients({
    trainerId: p.trainerId,
    tell: result.tell,
    workoutId: result.saved.workoutId,
    replyTo: p.replyFollows ? p.clientId : null,
  });
  return { data: result.saved };
}

const client = "/trainers/me/clients/:clientId";
const repository = new ClientWorkoutsRepository();

export const clientWorkoutsRoutes = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    `${client}/workouts`,
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const { clientId } = ctx.params;
      const found = await coachScope(trainerId, clientId, "trainingPlan");
      if ("refused" in found) {
        ctx.set.status = found.refused.status;
        return found.refused.body;
      }
      const history = seesHistory(found.scope);
      if (history)
        await auditClientDataRead({
          trainerId,
          clientId,
          dataCategory: "sessions",
          route: `${client}/workouts`,
        });
      const language = exerciseLanguage(ctx.query.lang);
      return {
        data: {
          workouts: await repository.list(
            { trainerId, clientId, language },
            history,
          ),
          sharing: { workouts: history },
        },
      };
    },
    { params: t.Object({ clientId: uuid }), query: lang },
  )
  .get(
    `${client}/workouts/:workoutId`,
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const { clientId, workoutId } = ctx.params;
      const found = await coachScope(trainerId, clientId, "trainingPlan");
      if ("refused" in found) {
        ctx.set.status = found.refused.status;
        return found.refused.body;
      }
      const history = seesHistory(found.scope);
      const data = await repository.open(
        { trainerId, clientId, language: exerciseLanguage(ctx.query.lang) },
        workoutId,
        history,
      );
      if (!data) {
        const code = "workout_not_on_plan";
        ctx.set.status = REFUSALS[code].status;
        return { code, message: REFUSALS[code].message };
      }
      if (history)
        await auditClientDataRead({
          trainerId,
          clientId,
          dataCategory: "sessions",
          route: `${client}/workouts/:workoutId`,
        });
      return { data };
    },
    { params: t.Object({ clientId: uuid, workoutId: uuid }), query: lang },
  )
  .put(
    `${client}/workouts/:workoutId`,
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const { clientId, workoutId } = ctx.params;
      const found = await coachScope(trainerId, clientId, "trainingPlan");
      if ("refused" in found) {
        ctx.set.status = found.refused.status;
        return found.refused.body;
      }
      const { revision, reach, alsoSwap, replyFollows } = ctx.body;
      const exercises = ctx.body.exercises as WorkoutExerciseInputBody[];
      const index = findInvalidRepRangeIndex(exercises);
      if (index !== null) {
        ctx.set.status = 422;
        return {
          code: "invalid_reps_range",
          message: "The lowest reps can't be above the highest",
          index,
        };
      }
      const result = await repository.save({
        trainerId,
        clientId,
        workoutId,
        language: exerciseLanguage(ctx.query.lang),
        revision,
        reach,
        exercises,
        alsoSwap: alsoSwap ?? [],
      });
      return answer(ctx.set, result, {
        trainerId,
        clientId,
        replyFollows: replyFollows === true,
      });
    },
    {
      params: t.Object({ clientId: uuid, workoutId: uuid }),
      query: lang,
      body: t.Object({
        revision: t.String({ minLength: 1, maxLength: 200 }),
        reach: t.Union([
          t.Literal("from_now_on"),
          t.Literal("next_time"),
          t.Literal("everyone"),
        ]),
        exercises: t.Array(exercise, { minItems: 1, maxItems: 100 }),
        alsoSwap: t.Optional(
          t.Array(
            t.Object({
              fromExerciseId: uuid,
              toExerciseId: uuid,
              workoutIds: t.Array(uuid, { minItems: 1, maxItems: 20 }),
            }),
            { maxItems: 10 },
          ),
        ),
        replyFollows: t.Optional(t.Boolean()),
      }),
    },
  )
  .delete(
    `${client}/workouts/:workoutId/version`,
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const { clientId, workoutId } = ctx.params;
      const found = await coachScope(trainerId, clientId, "trainingPlan");
      if ("refused" in found) {
        ctx.set.status = found.refused.status;
        return found.refused.body;
      }
      const result = await repository.useLibraryCopy({
        trainerId,
        clientId,
        workoutId,
        language: exerciseLanguage(ctx.query.lang),
        revision: ctx.query.revision,
      });
      return answer(ctx.set, result, {
        trainerId,
        clientId,
        replyFollows: ctx.query.replyFollows === "true",
      });
    },
    {
      params: t.Object({ clientId: uuid, workoutId: uuid }),
      query: t.Object({
        lang: langQuery,
        revision: t.String({ minLength: 1, maxLength: 200 }),
        replyFollows: t.Optional(
          t.Union([t.Literal("true"), t.Literal("false")]),
        ),
      }),
    },
  )
  .get(
    `${client}/sessions/:sessionId`,
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const { clientId, sessionId } = ctx.params;
      const found = await coachScope(trainerId, clientId, "workoutLogging");
      if ("refused" in found) {
        ctx.set.status = found.refused.status;
        return found.refused.body;
      }
      if (!found.scope.sharing.workouts) {
        ctx.set.status = 403;
        return notSharedBody("workouts");
      }
      const language = exerciseLanguage(ctx.query.lang);
      const session = await readFinishedWorkout(
        getDb(),
        clientId,
        sessionId,
        language,
      );
      if (!session) {
        ctx.set.status = 404;
        return {
          code: "workout_session_not_found",
          message: "Session not found",
        };
      }
      await auditClientDataRead({
        trainerId,
        clientId,
        dataCategory: "sessions",
        route: `${client}/sessions/:sessionId`,
      });
      return {
        data: {
          ...session,
          // "Change this workout" needs the training plan switched on.
          currentWorkoutId: found.scope.settings.features.trainingPlan
            ? await repository.currentWorkoutId(
                { trainerId, clientId, language },
                session.workoutId,
              )
            : null,
        },
      };
    },
    { params: t.Object({ clientId: uuid, sessionId: uuid }), query: lang },
  );

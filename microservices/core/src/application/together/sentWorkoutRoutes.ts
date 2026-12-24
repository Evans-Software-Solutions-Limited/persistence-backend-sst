import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { exerciseLanguage, langQuery } from "../exercises/shared/langQuery";
import { OnePhoneRepository } from "./onePhoneRepository";
import { SentWorkoutRepository } from "./sentWorkoutRepository";
import { enforceRateLimit, TogetherError, withActors } from "./shared";
import { wakeTogether } from "./transport";
import { executionSchema, planSchema, uuidSchema } from "./types";

const headers = t.Object(
  { "idempotency-key": uuidSchema },
  { additionalProperties: true },
);
const params = t.Object({ id: uuidSchema });
const userParams = t.Object({ userId: uuidSchema });
const rating = t.Optional(
  t.Union([t.Integer({ minimum: 1, maximum: 10 }), t.Null()]),
);
const ratings = t.Object({ difficultyRanking: rating, overallRpe: rating });
const workouts = new SentWorkoutRepository();
const onePhone = new OnePhoneRepository();

/** One-phone partner workouts (PER-253). Contract: ONE-PHONE-BACKEND-BRIEF.md. */
export const sentWorkoutRoutes = new Elysia({ name: "sentWorkoutRoutes" })
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle((ctx) => {
    ctx.set.headers["Cache-Control"] = "no-store";
    if (requireAuth(ctx))
      return {
        error: { code: "UNAUTHENTICATED", message: "Authentication required" },
      };
  })
  .onBeforeHandle(async (ctx) => {
    await withActors([getUser(ctx).sub], (tx) =>
      enforceRateLimit(tx, getUser(ctx).sub, "together-http", 120),
    );
  })
  .onError(({ error, set, code }) => {
    if (code === "VALIDATION") {
      set.status = 400;
      return { error: { code: "INVALID_SCHEMA", message: "Invalid request" } };
    }
    if (error instanceof TogetherError) {
      set.status = error.status;
      if (error.status === 429) set.headers["Retry-After"] = "60";
      return { error: { code: error.code, message: error.message } };
    }
  })
  .post(
    "/together/sent-workouts",
    async (c) => ({
      data: await workouts.send(
        getUser(c).sub,
        c.headers["idempotency-key"],
        c.body,
      ),
    }),
    {
      headers,
      body: t.Object({
        recipientId: uuidSchema,
        clientWorkoutId: uuidSchema,
        startedAt: t.String({ format: "date-time" }),
        completedAt: t.String({ format: "date-time" }),
        plan: planSchema,
        execution: executionSchema,
        ratings: t.Optional(ratings),
      }),
    },
  )
  .get("/together/sent-workouts", async (c) => ({
    data: await workouts.waiting(getUser(c).sub),
  }))
  .get(
    "/together/sent-workouts/sent/:clientWorkoutId",
    async (c) => ({
      data: await workouts.sentStatus(getUser(c).sub, c.params.clientWorkoutId),
    }),
    { params: t.Object({ clientWorkoutId: uuidSchema }) },
  )
  .get(
    "/together/sent-workouts/:id",
    async (c) => ({
      data: await workouts.read(
        getUser(c).sub,
        c.params.id,
        exerciseLanguage(c.query.lang),
      ),
    }),
    { params, query: t.Object({ lang: langQuery }) },
  )
  .post(
    "/together/sent-workouts/:id/accept",
    async (c) => {
      const data = await workouts.accept(
        getUser(c).sub,
        c.params.id,
        c.headers["idempotency-key"],
        c.body,
      );
      // Streak and volume run in the existing reviewed-result worker.
      await wakeTogether();
      return { data };
    },
    {
      headers,
      params,
      body: t.Object({ execution: executionSchema, ratings }),
    },
  )
  .post(
    "/together/sent-workouts/:id/decline",
    async (c) => ({
      data: await workouts.decline(
        getUser(c).sub,
        c.params.id,
        c.headers["idempotency-key"],
      ),
    }),
    { headers, params, body: t.Object({}, { additionalProperties: false }) },
  )
  .get("/together/one-phone/settings", async (c) => ({
    data: await onePhone.settings(getUser(c).sub),
  }))
  .put(
    "/together/one-phone/settings",
    async (c) => ({
      data: await onePhone.setPartnersCanLog(
        getUser(c).sub,
        c.headers["idempotency-key"],
        c.body.partnersCanLogForMe,
      ),
    }),
    {
      headers,
      body: t.Object(
        { partnersCanLogForMe: t.Boolean() },
        { additionalProperties: false },
      ),
    },
  )
  .put(
    "/together/one-phone/muted/:userId",
    async (c) => ({
      data: await onePhone.setMuted(
        getUser(c).sub,
        c.params.userId,
        c.headers["idempotency-key"],
        c.body.muted,
      ),
    }),
    {
      headers,
      params: userParams,
      body: t.Object({ muted: t.Boolean() }, { additionalProperties: false }),
    },
  )
  .get("/together/one-phone/previous-numbers", async (c) => ({
    data: await onePhone.previousNumbers(getUser(c).sub),
  }))
  .put(
    "/together/one-phone/previous-numbers/:userId",
    async (c) => ({
      data: await onePhone.setPreviousNumbers(
        getUser(c).sub,
        c.params.userId,
        c.headers["idempotency-key"],
        c.body.allowed,
      ),
    }),
    {
      headers,
      params: userParams,
      body: t.Object({ allowed: t.Boolean() }, { additionalProperties: false }),
    },
  )
  // A read. POST only because a workout's exercise list is too long for a URL.
  .post(
    "/together/one-phone/previous-numbers/:userId/values",
    async (c) => ({
      data: await onePhone.previousValues(
        getUser(c).sub,
        c.params.userId,
        c.body.exerciseIds,
      ),
    }),
    {
      params: userParams,
      body: t.Object(
        {
          exerciseIds: t.Array(uuidSchema, {
            minItems: 1,
            maxItems: 100,
            uniqueItems: true,
          }),
        },
        { additionalProperties: false },
      ),
    },
  );

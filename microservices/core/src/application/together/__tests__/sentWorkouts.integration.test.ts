import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { and, eq, is, SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { getTableConfig, PgDialect, type PgTable } from "drizzle-orm/pg-core";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";

const holder = vi.hoisted(() => ({ db: null as unknown }));
const push = vi.hoisted(() => vi.fn(async () => {}));
const wake = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/db", async (original) => ({
  ...(await original<object>()),
  getDb: () => holder.db,
}));
vi.mock("../../notifications/push/notificationDispatcher", () => ({
  NotificationDispatcher: class {
    dispatchExisting = push;
  },
}));
vi.mock("../transport", () => ({ wakeTogether: wake }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));
import { processReviewedEffects } from "../completionRepository";
import { togetherFeatureRoutes } from "../featureRoutes";
import { SentWorkoutRepository } from "../sentWorkoutRepository";
import { recipientCopy } from "../sentWorkoutNotices";
import { dueStep, sweepSentWorkouts } from "../sentWorkoutSweep";
import { socialRepository as social } from "../../social/socialRepository";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const HOUR = 3_600_000;
const [sender, recipient, stranger, squat, senderPrivate, recipientPrivate] =
  Array.from({ length: 6 }, () => randomUUID());
const key = () => randomUUID();
const dialect = new PgDialect();
let pg: PGlite;
let db: ReturnType<typeof drizzle>;

const base = [
  schema.profiles,
  schema.notifications,
  schema.friendships,
  schema.subscriptionTiers,
  schema.userSubscriptions,
  schema.exercises,
  schema.exerciseTranslations,
  schema.workouts,
  schema.workoutSessions,
  schema.sessionExercises,
  schema.exerciseSets,
  schema.personalRecords,
  schema.workoutExercises,
  schema.programWorkouts,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.userStreaks,
  schema.achievements,
  schema.userAchievements,
  schema.muscleGroups,
  schema.weeklyVolumePerUser,
  schema.volumeByMusclePerUser,
];
function ddl(table: PgTable) {
  const cfg = getTableConfig(table);
  const cols = cfg.columns.map((c) => {
    const type = c.enumValues?.length ? "text" : c.getSQLType();
    let def = "";
    if (c.default !== undefined)
      def =
        " default " +
        (is(c.default, SQL)
          ? dialect.sqlToQuery(c.default).sql
          : typeof c.default === "string"
            ? `'${c.default.replaceAll("'", "''")}'`
            : Array.isArray(c.default) && type.endsWith("[]")
              ? "'{}'"
              : typeof c.default === "object"
                ? `'${JSON.stringify(c.default)}'`
                : String(c.default as number | boolean | bigint));
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  for (const pk of cfg.primaryKeys)
    cols.push(
      `primary key (${pk.columns.map((c) => `"${c.name}"`).join(",")})`,
    );
  return `create table "${cfg.name}" (${cols.join(",")});`;
}
const sqlFile = (folder: "migrations" | "rollbacks", name: string) =>
  readFileSync(
    new URL(
      `../../../../../../supabase/${folder}/${name}.sql`,
      import.meta.url,
    ),
    "utf8",
  );
const SENT = "20261222092100_together_sent_workouts";

beforeAll(async () => {
  vi.stubEnv("TOGETHER_ENABLED", "true");
  vi.stubEnv("TOGETHER_TOKEN_SECRET", "sent-test-secret-32-characters-long!");
  pg = await PGlite.create();
  await pg.exec("create role anon; create role authenticated;");
  await pg.exec(
    "create type record_type as enum ('1rm','3rm','5rm','10rm','max_reps','max_weight','max_volume','best_time','longest_distance')",
  );
  for (const table of base) {
    await pg.exec(ddl(table));
    const cfg = getTableConfig(table);
    for (const index of cfg.indexes) {
      const cols = index.config.columns.map((c) =>
        "name" in c ? `"${c.name}"` : null,
      );
      if (!index.config.unique || cols.some((c) => !c)) continue;
      await pg.exec(
        `create unique index if not exists "${index.config.name}" on "${cfg.name}" (${cols.join(",")})${index.config.where ? " where " + dialect.sqlToQuery(index.config.where).sql : ""}`,
      );
    }
  }
  await pg.exec(
    "create unique index if not exists exercises_client_key on exercises(created_by,client_request_id)",
  );
  for (const name of [
    "20260921211637_together_backend",
    "20260930160418_together_offline_recovery",
    "20261001120000_together_reviewed_results",
    "20261001133310_together_previous_consent",
    "20261005120000_together_numbers_consent",
    "20261005130000_social_person_codes",
    "20261023120000_together_session_code",
    "20261030120000_together_join_request_via_code",
    "20261030130000_together_listed_until",
    "20261101120000_together_offline_shared_exercises",
  ])
    await pg.exec(sqlFile("migrations", name));
  // Forward twice, back twice, forward again.
  await pg.exec(sqlFile("migrations", SENT));
  await pg.exec(sqlFile("migrations", SENT));
  await pg.exec(sqlFile("rollbacks", SENT));
  await pg.exec(sqlFile("rollbacks", SENT));
  await pg.exec(sqlFile("migrations", SENT));
  db = drizzle(pg, { schema });
  holder.db = db;
});
afterAll(async () => {
  await pg.close();
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  push.mockClear();
  wake.mockClear();
  await pg.exec(
    "truncate profiles,notifications,exercises,exercise_translations,subscription_tiers,user_subscriptions,friendships,workouts,workout_sessions,session_exercises,exercise_sets,personal_records,user_streaks,user_achievements,achievements,weekly_volume_per_user,volume_by_muscle_per_user cascade",
  );
  await db.insert(schema.profiles).values([
    { id: sender, fullName: "Bradley Evans", timezone: "Europe/London" },
    { id: recipient, fullName: "Jo Hart", timezone: "Europe/London" },
    { id: stranger, fullName: "Kemi Obi" },
  ]);
  await db.insert(schema.subscriptionTiers).values({
    tierName: "premium",
    displayName: "Premium",
    priceMonthly: "10",
    priceYearly: "100",
  } as typeof schema.subscriptionTiers.$inferInsert);
  for (const id of [sender, recipient, stranger]) await subscribe(id);
  await db.insert(schema.exercises).values([
    { id: squat, name: "Back Squat", category: "strength" },
    {
      id: senderPrivate,
      name: "Bradley's press",
      createdBy: sender,
      isPublic: false,
    },
    {
      id: recipientPrivate,
      name: "Jo's secret lift",
      createdBy: recipient,
      isPublic: false,
    },
  ]);
  await befriend(sender, recipient);
});
const subscribe = (userId: string) =>
  db.insert(schema.userSubscriptions).values({
    userId,
    tierName: "premium",
    paymentStatus: "active",
    startsAt: new Date(0),
  });
const unsubscribe = (userId: string) =>
  db
    .delete(schema.userSubscriptions)
    .where(eq(schema.userSubscriptions.userId, userId));
const befriend = (a: string, b: string) =>
  db.insert(schema.friendships).values({
    userId: a,
    friendId: b,
    initiatedBy: a,
    status: "accepted",
  });

async function call(
  actor: string | null,
  method: string,
  path: string,
  body?: unknown,
  idempotencyKey: string | null = key(),
) {
  const response = await togetherFeatureRoutes.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(actor ? { authorization: `Bearer ${actor}` } : {}),
        ...(method !== "GET" && idempotencyKey
          ? { "idempotency-key": idempotencyKey }
          : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const json = (await response.json()) as {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data?: any;
    error?: { code: string; message: string };
  };
  return { status: response.status, headers: response.headers, ...json };
}
const W = "/together/sent-workouts";
const P = "/together/one-phone";

function half(
  to = recipient,
  overrides: Record<string, unknown> = {},
  exerciseId = squat,
) {
  const planExerciseId = key();
  const set = (weightKg: number, completed = true) => ({
    setId: key(),
    reps: 8,
    weightKg,
    completed,
  });
  return {
    recipientId: to,
    clientWorkoutId: key(),
    startedAt: new Date(Date.now() - 3 * HOUR).toISOString(),
    completedAt: new Date(Date.now() - 2 * HOUR).toISOString(),
    plan: {
      name: "Lower Body B",
      exercises: [{ planExerciseId, exerciseId, order: 0, targetSets: 2 }],
    },
    execution: {
      exercises: [{ planExerciseId, skipped: false, sets: [set(70), set(70)] }],
    },
    ratings: { difficultyRanking: 6 },
    ...overrides,
  };
}
async function send(body = half(), from = sender) {
  const response = await call(from, "POST", W, body);
  expect(response.status).toBe(200);
  return { body, id: response.data.id as string, data: response.data };
}
const accepted = (
  body: ReturnType<typeof half>,
  execution: unknown = body.execution,
) => ({ execution, ratings: { difficultyRanking: 5, overallRpe: 7 } });
const row = async (id: string) =>
  (
    await db
      .select()
      .from(schema.togetherSentWorkouts)
      .where(eq(schema.togetherSentWorkouts.id, id))
  )[0];
const notices = (userId: string) =>
  db
    .select()
    .from(schema.notifications)
    .where(
      and(
        eq(schema.notifications.userId, userId),
        eq(schema.notifications.type, "sent_workout"),
      ),
    );
const pushedTo = (userId: string) =>
  push.mock.calls.filter((c) => (c as unknown[])[0] === userId);
const history = (userId: string) =>
  db
    .select()
    .from(schema.workoutSessions)
    .where(eq(schema.workoutSessions.userId, userId));
/** Moves a workout as if it had been received `ago` ms before now. */
const age = (id: string, ago: number) =>
  db
    .update(schema.togetherSentWorkouts)
    .set({
      receivedAt: new Date(Date.now() - ago),
      expiresAt: new Date(Date.now() - ago + 48 * HOUR),
    })
    .where(eq(schema.togetherSentWorkouts.id, id));

describe("migration", () => {
  it("keeps every table server-only", async () => {
    const { rows } = await pg.query(
      `select relrowsecurity as rls,
        has_table_privilege('anon', oid, 'select') as anon,
        has_table_privilege('authenticated', oid, 'insert') as authenticated
       from pg_class where relname in
        ('together_sent_workouts','together_partner_permissions','together_one_phone_settings')`,
    );
    expect(rows).toEqual(
      Array(3).fill({ rls: true, anon: false, authenticated: false }),
    );
  });
});

describe("sending", () => {
  it("delivers a partner's half and tells them, saving nothing to history", async () => {
    const { body, id, data } = await send();
    expect(data).toEqual({
      id,
      recipientId: recipient,
      status: "waiting",
      expiresAt: expect.any(String),
      resolvedAt: null,
    });
    const saved = await row(id);
    expect(saved.expiresAt.getTime() - saved.receivedAt.getTime()).toBe(
      48 * HOUR,
    );
    expect(saved.exerciseDefinitions![squat].name).toBe("Back Squat");
    const [notice] = await notices(recipient);
    expect(notice).toMatchObject({
      title: "Bradley logged a workout with you",
      relatedEntityId: id,
      data: {
        action: "received",
        sentWorkoutId: id,
        deepLink: `persistencemobile://together/sent-workouts/${id}`,
      },
    });
    expect(notice.message).toMatch(
      /^Lower Body B, \w{3} \d\d:\d\d\. Check your sets and save it to your history\.$/,
    );
    expect(push).toHaveBeenCalledExactlyOnceWith(
      recipient,
      expect.objectContaining({ id: notice.id }),
    );
    expect(await history(recipient)).toEqual([]);
    expect(await history(sender)).toEqual([]);
    expect(body.recipientId).toBe(recipient);
  });

  it("returns the same row for a duplicate send, under the same key or a new one", async () => {
    const body = half();
    const k = key();
    const first = await call(sender, "POST", W, body, k);
    const sameKey = await call(sender, "POST", W, body, k);
    const newKey = await call(sender, "POST", W, body);
    expect(sameKey.data).toEqual(first.data);
    expect(newKey.data).toEqual(first.data);
    expect(await db.select().from(schema.togetherSentWorkouts)).toHaveLength(1);
    expect(push).toHaveBeenCalledTimes(1);
    // The same key can't be reused for another workout.
    expect(await call(sender, "POST", W, half(), k)).toMatchObject({
      status: 409,
      error: { code: "IDEMPOTENCY_MISMATCH" },
    });
  });

  it("answers a resend with the outcome even after the sender's access ended", async () => {
    const { body, id } = await send();
    await call(recipient, "POST", `${W}/${id}/decline`, {});
    await unsubscribe(sender);
    expect((await call(sender, "POST", W, body)).data).toMatchObject({
      id,
      status: "not_saved",
    });
  });

  it("refuses a Free sender, a non-partner, a pending partner and a blocked partner", async () => {
    await unsubscribe(sender);
    expect(await call(sender, "POST", W, half())).toMatchObject({
      status: 403,
      error: { code: "PAID_REQUIRED" },
    });
    await subscribe(sender);
    expect(await call(sender, "POST", W, half(stranger))).toMatchObject({
      status: 403,
      error: { code: "NOT_PARTNER" },
    });
    await db.insert(schema.friendships).values({
      userId: sender,
      friendId: stranger,
      initiatedBy: sender,
      status: "pending",
    });
    expect((await call(sender, "POST", W, half(stranger))).error?.code).toBe(
      "NOT_PARTNER",
    );
    // A block reads exactly like not being partners.
    await db
      .insert(schema.socialBlocks)
      .values({ actorId: recipient, subjectId: sender });
    expect(await call(sender, "POST", W, half())).toMatchObject({
      status: 403,
      error: { code: "NOT_PARTNER" },
    });
    expect(await db.select().from(schema.togetherSentWorkouts)).toEqual([]);
    expect(push).not.toHaveBeenCalled();
  });

  it("refuses a partner whose account is being deleted", async () => {
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, recipient));
    expect((await call(sender, "POST", W, half())).error?.code).toBe(
      "NOT_PARTNER",
    );
  });

  it.each(["logging off", "muted"])(
    "reads as not saved, with no reason, when the recipient has %s",
    async (reason) => {
      if (reason === "muted")
        await call(recipient, "PUT", `${P}/muted/${sender}`, { muted: true });
      else
        await call(recipient, "PUT", `${P}/settings`, {
          partnersCanLogForMe: false,
        });
      const { body, id, data } = await send();
      expect(data).toEqual({
        id,
        recipientId: recipient,
        status: "not_saved",
        expiresAt: null,
        resolvedAt: expect.any(String),
      });
      // The later read has the same shape as a partner's own decline.
      const status = await call(
        sender,
        "GET",
        `${W}/sent/${body.clientWorkoutId}`,
      );
      expect(Object.keys(status.data[0]).sort()).toEqual([
        "expiresAt",
        "id",
        "recipient",
        "resolvedAt",
        "status",
      ]);
      expect(JSON.stringify(status.data)).not.toMatch(/mut|deliver|refus|off/i);
      // Nothing reaches the recipient, not even by id, and no sets are kept.
      expect((await call(recipient, "GET", W)).data).toEqual([]);
      expect((await call(recipient, "GET", `${W}/${id}`)).status).toBe(404);
      expect(await notices(recipient)).toEqual([]);
      expect(await notices(sender)).toEqual([]);
      expect(await row(id)).toMatchObject({ plan: null, execution: null });
    },
  );

  it("takes at most three partners per workout", async () => {
    const clientWorkoutId = key();
    const partners = Array.from({ length: 4 }, () => randomUUID());
    await db
      .insert(schema.profiles)
      .values(partners.map((id) => ({ id, fullName: "Partner" })));
    for (const id of partners) await befriend(sender, id);
    for (const id of partners.slice(0, 3))
      await send(half(id, { clientWorkoutId }));
    expect(
      await call(sender, "POST", W, half(partners[3], { clientWorkoutId })),
    ).toMatchObject({ status: 409, error: { code: "TOO_MANY_PARTNERS" } });
  });

  it("caps what waits per pair and per recipient, ignoring what has expired", async () => {
    const first = await send();
    for (let i = 0; i < 4; i++) await send();
    expect(await call(sender, "POST", W, half())).toMatchObject({
      status: 409,
      error: { code: "WAITING_LIMIT" },
    });
    await age(first.id, 49 * HOUR);
    await send();
    // Fill the recipient's list from other people.
    await befriend(stranger, recipient);
    const template = await row((await send(half(), stranger)).id);
    for (let n = 6; n < 20; n++) {
      const other = randomUUID();
      await db.insert(schema.profiles).values({ id: other });
      await db.insert(schema.togetherSentWorkouts).values({
        ...template,
        id: undefined,
        senderId: other,
        clientWorkoutId: key(),
      });
    }
    expect((await call(recipient, "GET", W)).data).toHaveLength(20);
    expect((await call(stranger, "POST", W, half())).error?.code).toBe(
      "WAITING_LIMIT",
    );
  });

  it("rejects malformed content", async () => {
    const good = half();
    const cases: [Record<string, unknown>, number, string][] = [
      [{ recipientId: sender }, 400, "INVALID_SCHEMA"],
      [{ recipientId: randomUUID() }, 404, "NOT_FOUND"],
      [
        { completedAt: new Date(Date.now() - 4 * HOUR).toISOString() },
        400,
        "INVALID_SCHEMA",
      ],
      [
        { startedAt: new Date(Date.now() + HOUR).toISOString() },
        400,
        "INVALID_SCHEMA",
      ],
      [
        { completedAt: new Date(Date.now() + HOUR).toISOString() },
        400,
        "INVALID_SCHEMA",
      ],
      [
        {
          plan: {
            ...good.plan,
            exercises: [good.plan.exercises[0], good.plan.exercises[0]],
          },
          execution: good.execution,
        },
        400,
        "INVALID_SCHEMA",
      ],
      [{ execution: { exercises: [] } }, 422, "EMPTY_WORKOUT"],
      [{ ratings: { difficultyRanking: 11 } }, 400, "INVALID_SCHEMA"],
    ];
    for (const [overrides, status, code] of cases)
      expect(
        await call(sender, "POST", W, half(recipient, overrides)),
      ).toMatchObject({ status, error: { code } });
    // An exercise the sender can't see is not shareable.
    expect(
      await call(sender, "POST", W, half(recipient, {}, recipientPrivate)),
    ).toMatchObject({ status: 409, error: { code: "EXERCISE_UNAVAILABLE" } });
    expect((await call(sender, "POST", W, good, null)).status).toBe(400);
  });
});

describe("the recipient's list and review", () => {
  it("shows only the recipient's own waiting workouts, soonest to go first", async () => {
    const later = await send();
    const sooner = await send();
    await age(sooner.id, 40 * HOUR);
    const list = await call(recipient, "GET", W);
    expect(list.headers.get("cache-control")).toBe("no-store");
    expect(list.data.map((w: { id: string }) => w.id)).toEqual([
      sooner.id,
      later.id,
    ]);
    expect(list.data[0]).toMatchObject({
      sender: { userId: sender, displayName: "Bradley Evans", avatarUrl: null },
      workoutName: "Lower Body B",
      expiresAt: expect.any(String),
    });
    expect((await call(sender, "GET", W)).data).toEqual([]);
    expect((await call(stranger, "GET", W)).data).toEqual([]);
  });

  it("gives the whole workout to the recipient and a 404 to everyone else", async () => {
    const { id, body } = await send(half(recipient, {}, senderPrivate));
    const read = await call(recipient, "GET", `${W}/${id}`);
    expect(read.data).toMatchObject({
      id,
      status: "waiting",
      canSave: true,
      historyId: null,
      overlap: null,
      workout: {
        plan: body.plan,
        execution: body.execution,
        ratings: { difficultyRanking: 6, overallRpe: null },
        exercises: { [senderPrivate]: { name: "Bradley's press" } },
      },
    });
    expect(read.data.workout.exercises[senderPrivate]).not.toHaveProperty(
      "createdBy",
    );
    for (const other of [sender, stranger])
      expect(await call(other, "GET", `${W}/${id}`)).toMatchObject({
        status: 404,
        error: { code: "NOT_FOUND" },
      });
  });

  it("flags a workout of the recipient's own over the same time", async () => {
    const { id, body } = await send();
    const at = (offset: number) =>
      new Date(Date.parse(body.startedAt) + offset);
    // Ends as this one starts, someone else's, and one still in progress.
    await db.insert(schema.workoutSessions).values([
      {
        userId: recipient,
        status: "completed",
        startedAt: at(-HOUR),
        completedAt: at(0),
      },
      {
        userId: stranger,
        status: "completed",
        startedAt: at(0),
        completedAt: at(HOUR),
      },
      { userId: recipient, status: "in_progress", startedAt: at(0) },
    ]);
    const review = () => call(recipient, "GET", `${W}/${id}`);
    expect((await review()).data.overlap).toBeNull();
    const [own] = await db
      .insert(schema.workoutSessions)
      .values({
        userId: recipient,
        name: "Legs",
        status: "completed",
        startedAt: at(5 * 60_000),
        completedAt: at(45 * 60_000),
      })
      .returning();
    const [exercise] = await db
      .insert(schema.sessionExercises)
      .values({ sessionId: own.id, exerciseId: squat, sortOrder: 0 })
      .returning();
    await db.insert(schema.exerciseSets).values([
      {
        sessionExerciseId: exercise.id,
        setNumber: 1,
        reps: 5,
        weightKg: "100",
        isCompleted: true,
      },
      {
        sessionExerciseId: exercise.id,
        setNumber: 2,
        reps: 5,
        weightKg: "100",
        isCompleted: false,
      },
    ]);
    expect((await review()).data.overlap).toEqual({
      historyId: own.id,
      name: "Legs",
      startedAt: at(5 * 60_000).toISOString(),
      completedAt: at(45 * 60_000).toISOString(),
      exerciseCount: 1,
      volumeKg: 500,
    });
    // A warning only: "Save anyway" still saves.
    expect(
      (await call(recipient, "POST", `${W}/${id}/accept`, accepted(body)))
        .status,
    ).toBe(200);
  });
});

describe("accepting", () => {
  it("saves corrected sets once through the reviewed-result path, dated to the workout", async () => {
    const { id, body } = await send();
    const corrected = structuredClone(body.execution);
    corrected.exercises[0].sets[1].weightKg = 75;
    const url = `${W}/${id}/accept`;
    const k = key();
    const first = await call(
      recipient,
      "POST",
      url,
      accepted(body, corrected),
      k,
    );
    expect(first).toMatchObject({
      status: 200,
      data: { id, status: "saved", offerPreviousNumbers: true },
    });
    expect(wake).toHaveBeenCalled();
    const again = await call(
      recipient,
      "POST",
      url,
      accepted(body, corrected),
      k,
    );
    const otherKey = await call(recipient, "POST", url, accepted(body));
    for (const repeat of [again, otherKey])
      expect(repeat.data).toMatchObject({
        status: "saved",
        historyId: first.data.historyId,
      });

    const saved = await history(recipient);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: first.data.historyId,
      name: "Lower Body B",
      status: "completed",
      startedAt: new Date(body.startedAt),
      completedAt: new Date(body.completedAt),
      difficultyRanking: 5,
      overallRpe: 7,
    });
    expect(await history(sender)).toEqual([]);
    const [best] = await db
      .select()
      .from(schema.personalRecords)
      .where(
        and(
          eq(schema.personalRecords.userId, recipient),
          eq(schema.personalRecords.recordType, "max_weight"),
        ),
      );
    expect(Number(best.value)).toBe(75);
    expect(best.achievedAt).toEqual(new Date(body.completedAt));

    // Streak and volume come from the existing reviewed-result worker.
    const [result] = await db
      .select()
      .from(schema.togetherReviewedResults)
      .where(eq(schema.togetherReviewedResults.userId, recipient));
    expect(result).toMatchObject({
      sessionId: id,
      effectsVersion: 1,
      effectsDoneVersion: 0,
    });
    await processReviewedEffects(recipient, id);
    expect(
      await db
        .select()
        .from(schema.userStreaks)
        .where(eq(schema.userStreaks.userId, recipient)),
    ).toHaveLength(1);

    // The sender isn't notified of a save. The status says so, and they can't
    // reach the corrections.
    expect(await notices(sender)).toEqual([]);
    expect(pushedTo(sender)).toEqual([]);
    const status = await call(
      sender,
      "GET",
      `${W}/sent/${body.clientWorkoutId}`,
    );
    expect(status.data).toEqual([
      {
        id,
        status: "saved",
        expiresAt: null,
        resolvedAt: expect.any(String),
        recipient: {
          userId: recipient,
          displayName: "Jo Hart",
          avatarUrl: null,
        },
      },
    ]);
    // Sets are not kept once it has been saved.
    expect(await row(id)).toMatchObject({
      plan: null,
      execution: null,
      ratings: null,
      exerciseDefinitions: null,
    });
    expect((await call(recipient, "GET", `${W}/${id}`)).data).toMatchObject({
      status: "saved",
      historyId: first.data.historyId,
      workout: null,
      overlap: null,
    });
    expect(
      await call(recipient, "POST", `${W}/${id}/decline`, {}),
    ).toMatchObject({ status: 409, error: { code: "NOT_WAITING" } });
  });

  it("copies the sender's custom exercise into the recipient's own library", async () => {
    const { id, body } = await send(half(recipient, {}, senderPrivate));
    const { data } = await call(
      recipient,
      "POST",
      `${W}/${id}/accept`,
      accepted(body),
    );
    const [recorded] = await db
      .select({ createdBy: schema.exercises.createdBy })
      .from(schema.sessionExercises)
      .innerJoin(
        schema.exercises,
        eq(schema.exercises.id, schema.sessionExercises.exerciseId),
      )
      .where(eq(schema.sessionExercises.sessionId, data.historyId));
    expect(recorded.createdBy).toBe(recipient);
  });

  it("offers previous numbers on the first save from a partner only, and not if already on", async () => {
    const accept = async () => {
      const { id, body } = await send();
      const response = await call(
        recipient,
        "POST",
        `${W}/${id}/accept`,
        accepted(body),
      );
      return response.data.offerPreviousNumbers;
    };
    expect(await accept()).toBe(true);
    expect(await accept()).toBe(false);
    await db.delete(schema.togetherSentWorkouts);
    await call(recipient, "PUT", `${P}/previous-numbers/${sender}`, {
      allowed: true,
    });
    expect(await accept()).toBe(false);
  });

  it("delivers to a recipient without access, who can read but not save until they subscribe", async () => {
    await unsubscribe(recipient);
    const { id, body } = await send();
    expect((await call(recipient, "GET", W)).data).toHaveLength(1);
    const read = await call(recipient, "GET", `${W}/${id}`);
    expect(read.data.canSave).toBe(false);
    expect(read.data.workout.execution).toEqual(body.execution);
    const url = `${W}/${id}/accept`;
    const k = key();
    expect(await call(recipient, "POST", url, accepted(body), k)).toMatchObject(
      {
        status: 403,
        error: {
          code: "PAID_REQUIRED",
          message: "Subscribe to save this workout",
        },
      },
    );
    expect(await history(recipient)).toEqual([]);
    expect((await row(id)).status).toBe("waiting");
    await subscribe(recipient);
    expect((await call(recipient, "POST", url, accepted(body), k)).status).toBe(
      200,
    );
    // A repeat after access ends again still reports the save.
    await unsubscribe(recipient);
    expect(
      (await call(recipient, "POST", url, accepted(body))).data.status,
    ).toBe("saved");
  });

  it("refuses the sender, a stranger, an empty workout and an exercise not in the plan", async () => {
    const { id, body } = await send();
    const url = `${W}/${id}/accept`;
    for (const other of [sender, stranger])
      expect((await call(other, "POST", url, accepted(body))).status).toBe(404);
    const empty = structuredClone(body.execution);
    for (const set of empty.exercises[0].sets) set.completed = false;
    expect(
      await call(recipient, "POST", url, accepted(body, empty)),
    ).toMatchObject({ status: 422, error: { code: "EMPTY_WORKOUT" } });
    expect(
      await call(
        recipient,
        "POST",
        url,
        accepted(body, {
          exercises: [
            { ...body.execution.exercises[0], planExerciseId: key() },
          ],
        }),
      ),
    ).toMatchObject({ status: 400, error: { code: "INVALID_SCHEMA" } });
    expect(await history(recipient)).toEqual([]);
    expect((await row(id)).status).toBe("waiting");
  });
});

describe("declining and expiry", () => {
  it("declines once, for the recipient only, and clears the sets", async () => {
    await unsubscribe(recipient);
    const { id, body } = await send();
    const url = `${W}/${id}/decline`;
    for (const other of [sender, stranger])
      expect((await call(other, "POST", url, {})).status).toBe(404);
    for (let i = 0; i < 2; i++)
      expect((await call(recipient, "POST", url, {})).data).toEqual({
        id,
        status: "not_saved",
      });
    expect(await notices(sender)).toMatchObject([
      { title: "Jo didn’t save your workout", data: { action: "not_saved" } },
    ]);
    expect(await row(id)).toMatchObject({ status: "declined", plan: null });
    expect((await call(recipient, "GET", W)).data).toEqual([]);
    expect((await call(recipient, "GET", `${W}/${id}`)).data.status).toBe(
      "not_saved",
    );
    await subscribe(recipient);
    expect(
      await call(recipient, "POST", `${W}/${id}/accept`, accepted(body)),
    ).toMatchObject({ status: 409, error: { code: "NOT_WAITING" } });
  });

  it("treats a workout past 2 days as expired before the sweep runs", async () => {
    const { id, body } = await send();
    await age(id, 48 * HOUR);
    expect((await call(recipient, "GET", W)).data).toEqual([]);
    expect((await call(recipient, "GET", `${W}/${id}`)).data).toMatchObject({
      status: "expired",
      workout: null,
    });
    const status = await call(
      sender,
      "GET",
      `${W}/sent/${body.clientWorkoutId}`,
    );
    expect(status.data[0]).toMatchObject({
      status: "expired",
      resolvedAt: expect.any(String),
    });
    for (const [action, payload] of [
      ["accept", accepted(body)],
      ["decline", {}],
    ] as const)
      expect(
        await call(recipient, "POST", `${W}/${id}/${action}`, payload),
      ).toMatchObject({ status: 409, error: { code: "WORKOUT_EXPIRED" } });
  });

  it("reminds at about 24 hours and near the end, then removes it and tells the sender", async () => {
    const { id } = await send();
    const received = (await row(id)).receivedAt.getTime();
    push.mockClear();
    const sweep = (hours: number) =>
      sweepSentWorkouts(new Date(received + hours * HOUR));
    const nothing = { expired: 0, reminded: 0 };
    expect(await sweep(23)).toEqual(nothing);
    expect(await sweep(24)).toEqual({ expired: 0, reminded: 1 });
    expect(await sweep(25)).toEqual(nothing);
    // The reminder replaces the first notification.
    expect(await notices(recipient)).toMatchObject([
      {
        title: "Bradley’s workout is still waiting",
        data: { action: "reminder" },
      },
    ]);
    expect(await sweep(44)).toEqual({ expired: 0, reminded: 1 });
    expect(await sweep(47)).toEqual(nothing);
    expect(await notices(recipient)).toMatchObject([
      {
        title: "Last chance to save Bradley’s workout",
        data: { action: "last_reminder" },
      },
    ]);
    expect(await sweep(48)).toEqual({ expired: 1, reminded: 0 });
    expect(await sweep(49)).toEqual(nothing);
    expect(await row(id)).toMatchObject({
      status: "expired",
      plan: null,
      execution: null,
    });
    expect(await notices(sender)).toMatchObject([
      {
        title: "Jo didn’t save your workout in time",
        data: { action: "expired" },
      },
    ]);
    expect(push.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      recipient,
      recipient,
      sender,
    ]);
  });

  it("leaves settled workouts alone, isolates a failure and does nothing when Together is off", async () => {
    const declined = await send();
    await call(recipient, "POST", `${W}/${declined.id}/decline`, {});
    const waiting = await send();
    const later = new Date(Date.now() + 49 * HOUR);
    vi.stubEnv("TOGETHER_ENABLED", "false");
    expect(await sweepSentWorkouts(later)).toEqual({ expired: 0, reminded: 0 });
    vi.stubEnv("TOGETHER_ENABLED", "true");
    const second = await send();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    push.mockRejectedValueOnce(new Error("push down"));
    await expect(sweepSentWorkouts(later)).rejects.toThrow(
      "1 retryable failures",
    );
    log.mockRestore();
    for (const { id } of [waiting, second])
      expect((await row(id)).status).toBe("expired");
    expect((await row(declined.id)).status).toBe("declined");
  });

  it("skips a workout that was removed while the sweep was running", async () => {
    const first = await send();
    const second = await send();
    await age(first.id, 50 * HOUR);
    await age(second.id, 49 * HOUR);
    push.mockImplementationOnce(async () => {
      await db
        .delete(schema.togetherSentWorkouts)
        .where(eq(schema.togetherSentWorkouts.id, second.id));
    });
    expect(await sweepSentWorkouts()).toEqual({ expired: 1, reminded: 0 });
    expect(await notices(sender)).toHaveLength(1);
  });

  it("names people without a profile name as a training partner", async () => {
    await db.update(schema.profiles).set({ fullName: null });
    const { id } = await send();
    expect((await notices(recipient))[0].title).toBe(
      "Your training partner logged a workout with you",
    );
    await call(recipient, "POST", `${W}/${id}/decline`, {});
    expect((await notices(sender))[0].title).toBe(
      "Your training partner didn’t save your workout",
    );
  });

  it("skips to the last reminder when a run was missed", () => {
    const now = new Date();
    const at = (hours: number) => new Date(now.getTime() + hours * HOUR);
    const base = {
      status: "waiting" as const,
      remindedAt: null,
      lastRemindedAt: null,
      receivedAt: at(-45),
      expiresAt: at(3),
    };
    expect(dueStep(base, now)).toBe("last_reminder");
    expect(dueStep({ ...base, lastRemindedAt: now }, now)).toBeNull();
    expect(dueStep({ ...base, status: "saved" }, now)).toBeNull();
    const early = { ...base, receivedAt: at(-23), expiresAt: at(25) };
    expect(dueStep(early, now)).toBeNull();
    const day = { ...base, receivedAt: at(-24), expiresAt: at(24) };
    expect(dueStep(day, now)).toBe("reminder");
    expect(dueStep({ ...day, remindedAt: now }, now)).toBeNull();
  });

  it("writes times in the recipient's zone", () => {
    const workout = {
      workoutName: "Lower Body B",
      startedAt: new Date("2026-12-17T18:05:00Z"),
      expiresAt: new Date("2026-12-19T19:02:00Z"),
    };
    const copy = (
      action: "received" | "reminder" | "last_reminder",
      zone: string,
      now = "2026-12-19T16:00:00Z",
    ) => recipientCopy(action, "Bradley", workout, zone, new Date(now)).message;
    expect(copy("received", "Europe/London")).toContain("Thu 18:05");
    expect(copy("received", "Australia/Sydney")).toContain("Fri 05:05");
    expect(copy("reminder", "Europe/London")).toBe(
      "Save Lower Body B to your history. It’s removed Sat at 19:02.",
    );
    expect(copy("last_reminder", "Europe/London")).toBe(
      "Lower Body B is removed at 19:02 today unless you save it.",
    );
    // 22:30 to 00:02 in Karachi crosses midnight.
    expect(copy("last_reminder", "Asia/Karachi", "2026-12-19T17:30:00Z")).toBe(
      "Lower Body B is removed at 00:02 tomorrow unless you save it.",
    );
    expect(copy("reminder", "Not/AZone")).toContain("Sat at 19:02");
  });
});

describe("sender status", () => {
  it("shows a stranger and the recipient nothing", async () => {
    const { body } = await send();
    const url = `${W}/sent/${body.clientWorkoutId}`;
    expect((await call(sender, "GET", url)).data).toMatchObject([
      { status: "waiting", expiresAt: expect.any(String), resolvedAt: null },
    ]);
    for (const other of [recipient, stranger])
      expect((await call(other, "GET", url)).data).toEqual([]);
  });
});

describe("settings, mute and the partner list flag", () => {
  const flag = async (actor = sender) =>
    (await call(actor, "GET", "/social/friends")).data[0]
      .canReceiveOnePhoneWorkout;

  it("is on by default and each switch reads back for its owner only", async () => {
    const settings = (actor: string) => call(actor, "GET", `${P}/settings`);
    expect((await settings(recipient)).data).toEqual({
      partnersCanLogForMe: true,
      muted: [],
    });
    expect(await flag()).toBe(true);
    await call(recipient, "PUT", `${P}/settings`, {
      partnersCanLogForMe: false,
    });
    expect((await settings(recipient)).data.partnersCanLogForMe).toBe(false);
    expect((await settings(sender)).data.partnersCanLogForMe).toBe(true);
    expect((await settings(stranger)).data.partnersCanLogForMe).toBe(true);
    expect(await flag()).toBe(false);
    // The other direction is untouched.
    expect(await flag(recipient)).toBe(true);
    await call(recipient, "PUT", `${P}/settings`, {
      partnersCanLogForMe: true,
    });
    expect(await flag()).toBe(true);
  });

  it("mutes one partner without telling them, and only a partner", async () => {
    const url = `${P}/muted/${sender}`;
    expect((await call(recipient, "PUT", url, { muted: true })).data).toEqual({
      userId: sender,
      muted: true,
    });
    expect((await call(recipient, "GET", `${P}/settings`)).data.muted).toEqual([
      {
        person: {
          userId: sender,
          displayName: "Bradley Evans",
          avatarUrl: null,
        },
        mutedSince: expect.any(String),
      },
    ]);
    expect((await call(sender, "GET", `${P}/settings`)).data.muted).toEqual([]);
    expect(await flag()).toBe(false);
    expect(await notices(sender)).toEqual([]);
    expect(
      await call(recipient, "PUT", `${P}/muted/${stranger}`, { muted: true }),
    ).toMatchObject({ status: 403, error: { code: "NOT_PARTNER" } });
    await call(recipient, "PUT", url, { muted: false });
    expect(await flag()).toBe(true);
    expect((await call(recipient, "GET", `${P}/settings`)).data.muted).toEqual(
      [],
    );
  });

  it("gives one flag with no reason when access has ended, and none on requests", async () => {
    await unsubscribe(recipient);
    const { data } = await call(sender, "GET", "/social/friends");
    expect(data[0].canReceiveOnePhoneWorkout).toBe(false);
    expect(JSON.stringify(data)).not.toMatch(
      /premium|subscription|tier|paid|muted|partnersCanLog/i,
    );
    await db
      .update(schema.friendships)
      .set({ status: "pending" })
      .where(eq(schema.friendships.userId, sender));
    expect(
      (await call(sender, "GET", "/social/requests")).data[0],
    ).not.toHaveProperty("canReceiveOnePhoneWorkout");
  });
});

describe("previous numbers", () => {
  const allow = (allowed: boolean, owner = recipient, partner = sender) =>
    call(owner, "PUT", `${P}/previous-numbers/${partner}`, { allowed });
  const values = (
    actor: string,
    owner = recipient,
    exerciseIds = [squat, recipientPrivate],
  ) =>
    call(actor, "POST", `${P}/previous-numbers/${owner}/values`, {
      exerciseIds,
    });
  async function recorded() {
    const [own] = await db
      .insert(schema.workoutSessions)
      .values({
        userId: recipient,
        name: "Private name",
        status: "completed",
        startedAt: new Date(Date.now() - 30 * HOUR),
        completedAt: new Date(Date.now() - 29 * HOUR),
      })
      .returning();
    for (const exerciseId of [squat, recipientPrivate]) {
      const [exercise] = await db
        .insert(schema.sessionExercises)
        .values({ sessionId: own.id, exerciseId, sortOrder: 0 })
        .returning();
      await db.insert(schema.exerciseSets).values({
        sessionExerciseId: exercise.id,
        setNumber: 1,
        reps: 5,
        weightKg: "80",
        isCompleted: true,
      });
    }
  }

  it("is off by default and one direction only", async () => {
    await recorded();
    expect(await values(sender)).toMatchObject({
      status: 403,
      error: { code: "FORBIDDEN" },
    });
    const on = await allow(true);
    expect(on.data).toEqual({
      userId: sender,
      allowed: true,
      allowedSince: expect.any(String),
    });
    // Turning it on again keeps the original date.
    expect((await allow(true)).data).toEqual(on.data);
    expect((await values(sender)).data).toEqual({
      ownerId: recipient,
      values: [
        {
          exerciseId: squat,
          setNumber: 1,
          weightKg: 80,
          reps: 5,
          recordedAt: expect.any(String),
        },
      ],
    });
    expect((await values(recipient, sender)).status).toBe(403);
    expect((await values(stranger)).status).toBe(403);
    const list = (actor: string) =>
      call(actor, "GET", `${P}/previous-numbers`).then((r) => r.data);
    expect(await list(recipient)).toMatchObject([
      { person: { userId: sender }, allowed: true, sharesWithMe: false },
    ]);
    expect(await list(sender)).toMatchObject([
      {
        person: { userId: recipient },
        allowed: false,
        allowedSince: null,
        sharesWithMe: true,
      },
    ]);
    expect(await list(stranger)).toEqual([]);
    expect((await allow(false)).data).toEqual({
      userId: sender,
      allowed: false,
      allowedSince: null,
    });
    expect((await values(sender)).status).toBe(403);
  });

  it("refuses non-partners, a Free reader, a muting owner and the reader themself", async () => {
    expect(await allow(true, recipient, stranger)).toMatchObject({
      status: 403,
      error: { code: "NOT_PARTNER" },
    });
    await allow(true);
    await unsubscribe(sender);
    expect((await values(sender)).error?.code).toBe("PAID_REQUIRED");
    await subscribe(sender);
    await call(recipient, "PUT", `${P}/muted/${sender}`, { muted: true });
    expect((await values(sender)).error?.code).toBe("FORBIDDEN");
    expect((await values(sender, sender)).status).toBe(400);
    expect((await values(sender, recipient, [])).status).toBe(400);
  });
});

describe("blocking and removing a partner", () => {
  it.each(["block", "remove"] as const)(
    "%s deletes what is waiting both ways and clears the permission",
    async (action) => {
      const saved = await send();
      await call(
        recipient,
        "POST",
        `${W}/${saved.id}/accept`,
        accepted(saved.body),
      );
      const mine = await send();
      const theirs = await send(half(sender), recipient);
      await befriend(stranger, recipient);
      const unrelated = await send(half(), stranger);
      await call(recipient, "PUT", `${P}/previous-numbers/${sender}`, {
        allowed: true,
      });
      await call(recipient, "PUT", `${P}/muted/${sender}`, { muted: true });
      if (action === "block")
        await social.block(recipient, sender, key(), true);
      else await social.remove(recipient, sender, key());
      expect(await row(mine.id)).toBeUndefined();
      expect(await row(theirs.id)).toBeUndefined();
      expect((await row(saved.id)).status).toBe("saved");
      expect((await row(unrelated.id)).status).toBe("waiting");
      // Only a block takes the settled workout's notification too.
      expect(
        (await notices(recipient)).map((n) => n.relatedEntityId).sort(),
      ).toEqual(
        (action === "block" ? [unrelated.id] : [saved.id, unrelated.id]).sort(),
      );
      const [permission] = await db
        .select()
        .from(schema.togetherPartnerPermissions);
      expect(permission.previousNumbersSince).toBeNull();
      // The mute stays, so adding them again doesn't undo it.
      expect(permission.mutedSince).not.toBeNull();
      expect(
        (await call(recipient, "GET", `${P}/previous-numbers`)).data.map(
          (p: { person: { userId: string } }) => p.person.userId,
        ),
      ).toEqual([stranger]);
    },
  );

  it.each(["sender", "recipient"] as const)(
    "leaves neither person a notification naming the other when the %s blocks",
    async (blocker) => {
      const respond = async (
        workout: { id: string; body: ReturnType<typeof half> },
        actor: string,
        how: "accept" | "decline",
      ) =>
        expect(
          (
            await call(
              actor,
              "POST",
              `${W}/${workout.id}/${how}`,
              how === "accept" ? accepted(workout.body) : {},
            )
          ).status,
        ).toBe(200);
      const saved = await send();
      await respond(saved, recipient, "accept");
      const declined = await send();
      await respond(declined, recipient, "decline");
      const declinedBack = await send(half(sender), recipient);
      await respond(declinedBack, sender, "decline");
      const expired = await send();
      await db
        .update(schema.togetherSentWorkouts)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(schema.togetherSentWorkouts.id, expired.id));
      await sweepSentWorkouts();
      await send();
      await befriend(stranger, recipient);
      await befriend(stranger, sender);
      const toRecipient = await send(half(), stranger);
      const toSender = await send(half(sender), stranger);

      const about = async (userId: string) =>
        (await notices(userId)).map((n) => n.relatedEntityId).sort();
      expect(await about(recipient)).toHaveLength(6);
      expect(await about(sender)).toHaveLength(4);

      const [actor, target] =
        blocker === "sender" ? [sender, recipient] : [recipient, sender];
      await social.block(actor, target, key(), true);
      // Workouts with someone else keep theirs.
      expect(await about(recipient)).toEqual([toRecipient.id]);
      expect(await about(sender)).toEqual([toSender.id]);
      // The workouts themselves, and what they became, are kept.
      expect((await row(saved.id)).status).toBe("saved");
      expect((await row(declined.id)).status).toBe("declined");
      expect((await row(expired.id)).status).toBe("expired");
    },
  );

  it.each(["sender", "recipient"] as const)(
    "hides both people from each other's settled workouts when the %s blocks",
    async (blocker) => {
      const { id, body } = await send();
      await call(recipient, "POST", `${W}/${id}/decline`, {});
      await call(recipient, "PUT", `${P}/muted/${sender}`, { muted: true });
      const reads = async () => ({
        sent: (await call(sender, "GET", `${W}/sent/${body.clientWorkoutId}`))
          .data,
        received: (await call(recipient, "GET", `${W}/${id}`)).data,
        muted: (await call(recipient, "GET", `${P}/settings`)).data.muted,
      });
      const before = await reads();
      expect(before.sent[0].recipient.displayName).toBe("Jo Hart");
      expect(before.received.sender.displayName).toBe("Bradley Evans");
      expect(before.muted).toHaveLength(1);

      const [actor, target] =
        blocker === "sender" ? [sender, recipient] : [recipient, sender];
      await social.block(actor, target, key(), true);
      const blocked = await reads();
      // The outcome stays; the person doesn't.
      expect(blocked.sent).toEqual([{ ...before.sent[0], recipient: null }]);
      expect(blocked.received).toEqual({ ...before.received, sender: null });
      expect(blocked.muted).toEqual([]);

      // Nothing was lost: lifting the block shows them, and the mute, again.
      await social.block(actor, target, key(), false);
      expect(await reads()).toEqual(before);
    },
  );

  it("leaves out a partner behind an old block", async () => {
    await db
      .insert(schema.socialBlocks)
      .values({ actorId: sender, subjectId: recipient });
    expect((await call(sender, "GET", `${P}/previous-numbers`)).data).toEqual(
      [],
    );
  });
});

it("doesn't pass an unexpected failure off as a known refusal", async () => {
  const spy = vi
    .spyOn(SentWorkoutRepository.prototype, "waiting")
    .mockRejectedValueOnce(new Error("boom"));
  const response = await togetherFeatureRoutes.handle(
    new Request(`http://localhost${W}`, {
      headers: { authorization: `Bearer ${recipient}` },
    }),
  );
  expect(response.status).toBe(500);
  spy.mockRestore();
});

it("asks for a sign-in on every route and limits bursts", async () => {
  const id = randomUUID();
  const sent = half();
  for (const [method, path, body] of [
    ["POST", W, sent],
    ["GET", W],
    ["GET", `${W}/sent/${id}`],
    ["GET", `${W}/${id}`],
    ["POST", `${W}/${id}/accept`, accepted(sent)],
    ["POST", `${W}/${id}/decline`, {}],
    ["GET", `${P}/settings`],
    ["PUT", `${P}/settings`, { partnersCanLogForMe: false }],
    ["PUT", `${P}/muted/${id}`, { muted: true }],
    ["GET", `${P}/previous-numbers`],
    ["PUT", `${P}/previous-numbers/${id}`, { allowed: true }],
    ["POST", `${P}/previous-numbers/${id}/values`, { exerciseIds: [squat] }],
  ] as [string, string, unknown?][])
    expect(await call(null, method, path, body)).toMatchObject({
      status: 401,
      error: { code: "UNAUTHENTICATED" },
    });
  await db.insert(schema.togetherActors).values({ userId: sender });
  await db.insert(schema.togetherRateLimits).values({
    actorId: sender,
    bucket: "together-http",
    windowStart: new Date(),
    attempts: 120,
  });
  const limited = await call(sender, "GET", W);
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBe("60");
});

describe("exercise names in the reader's language (PER-246)", () => {
  const names = async (id: string, lang = "", actor = recipient) =>
    Object.values(
      (await call(actor, "GET", `${W}/${id}${lang && `?lang=${lang}`}`)).data
        .workout.exercises as Record<string, { name: string }>,
    ).map((e) => e.name);
  beforeEach(async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
    await db.insert(schema.exerciseTranslations).values(
      [
        { exerciseId: squat, name: "Kniebeuge" },
        // Can't happen today: a custom exercise keeps the name it was sent with.
        { exerciseId: senderPrivate, name: "Drücken" },
      ].map((row) => ({
        ...row,
        language: "de" as const,
        sourceHash: "x",
        status: "machine" as const,
      })),
    );
  });

  it("translates a library exercise and leaves the saved copy alone", async () => {
    const { id } = await send();
    expect(await names(id, "de")).toEqual(["Kniebeuge"]);
    expect(await names(id)).toEqual(["Back Squat"]);
    expect(await names(id, "en")).toEqual(["Back Squat"]);
    expect((await row(id))!.exerciseDefinitions![squat]!.name).toBe(
      "Back Squat",
    );
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    expect(await names(id, "de")).toEqual(["Back Squat"]);
  });

  it("keeps the English where there is no translation", async () => {
    await db.delete(schema.exerciseTranslations);
    const { id } = await send();
    expect(await names(id, "de")).toEqual(["Back Squat"]);
  });

  it("shows a custom exercise as it was sent, to its recipient only", async () => {
    const { id } = await send(half(recipient, {}, senderPrivate));
    expect(await names(id, "de")).toEqual(["Bradley's press"]);
    const other = await call(stranger, "GET", `${W}/${id}?lang=de`);
    expect(other.status).toBe(404);
    expect(JSON.stringify(other)).not.toContain("press");
  });

  it("refuses a language it doesn't have", async () => {
    const { id } = await send();
    expect((await call(recipient, "GET", `${W}/${id}?lang=fr`)).status).toBe(
      400,
    );
  });
});

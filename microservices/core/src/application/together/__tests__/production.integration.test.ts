import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is, SQL, eq } from "drizzle-orm";
import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<
    typeof import("@persistence/api-utils/auth/supabaseAuth")
  >()),
  getAuthUser: async (authorization: string | undefined) =>
    authorization?.startsWith("Bearer ")
      ? { sub: authorization.slice(7) }
      : null,
}));
import {
  TogetherRepository,
  revokePair,
  canReportTogether,
} from "../togetherRepository";
import { withActors } from "../shared";
import { drainTogether } from "../transport";
import { togetherRoutes } from "../togetherRoutes";
import { TogetherCompletionRepository } from "../completionRepository";
import { placesRepository } from "../../places/placesRepository";
import { SessionRepository } from "../../repositories/sessionRepository";
import { ExerciseRepository } from "../../repositories/exerciseRepository";
import type { TogetherCommand } from "../types";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));
let pg: PGlite;
let db: ReturnType<typeof drizzle>;
const a = randomUUID(),
  b = randomUUID(),
  c = randomUUID(),
  exercise = randomUUID(),
  otherExercise = randomUUID();
const key = () => randomUUID();
const repo = new TogetherRepository();
const dialect = new PgDialect();
const legacy = [
  schema.profiles,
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
    let type = c.getSQLType();
    if (c.enumValues?.length) type = "text";
    let def = "";
    if (c.default !== undefined) {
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
    }
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  for (const pk of cfg.primaryKeys)
    cols.push(
      `primary key (${pk.columns.map((c) => `"${c.name}"`).join(",")})`,
    );
  return `create table "${cfg.name}" (${cols.join(",")});`;
}
const migration = readFileSync(
  new URL(
    "../../../../../../supabase/migrations/20260921211637_together_backend.sql",
    import.meta.url,
  ),
  "utf8",
);
beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec("create role anon;create role authenticated;");
  for (const table of legacy) await pg.exec(ddl(table));
  await pg.exec(
    "CREATE UNIQUE INDEX workout_sessions_user_client_session_idx ON workout_sessions(user_id,client_session_id);",
  );
  for (const table of legacy)
    for (const index of getTableConfig(table).indexes) {
      if (!index.config.unique) continue;
      const cols = index.config.columns.map((c) =>
        "name" in c ? `"${c.name}"` : null,
      );
      if (cols.some((c) => !c)) continue;
      await pg.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS "${index.config.name}" ON "${getTableConfig(table).name}" (${cols.join(",")})${index.config.where ? " WHERE " + dialect.sqlToQuery(index.config.where).sql : ""}`,
      );
    }
  await pg.exec(
    "CREATE TYPE record_type AS ENUM ('1rm','3rm','5rm','10rm','max_reps','max_weight','max_volume','best_time','longest_distance')",
  );
  await pg.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS exercises_client_key ON exercises(created_by,client_request_id); ALTER TABLE exercises ADD FOREIGN KEY(created_by) REFERENCES profiles(id) ON DELETE CASCADE;ALTER TABLE session_exercises ADD FOREIGN KEY(exercise_id) REFERENCES exercises(id) ON DELETE CASCADE;ALTER TABLE session_exercises ADD FOREIGN KEY(original_exercise_id) REFERENCES exercises(id) ON DELETE SET NULL;",
  );
  await pg.exec(migration);
  await pg.exec(
    readFileSync(
      new URL(
        "../../../../../../supabase/migrations/20261001133310_together_previous_consent.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await pg.exec(migration);
  await pg.exec(
    readFileSync(
      new URL(
        "../../../../../../supabase/migrations/20261001133310_together_previous_consent.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const numbersMigration = readFileSync(
    new URL(
      "../../../../../../supabase/migrations/20261005120000_together_numbers_consent.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await pg.exec(numbersMigration);
  await pg.exec(numbersMigration);
  await pg.exec(
    readFileSync(
      new URL(
        "../../../../../../supabase/migrations/20261001120000_together_reviewed_results.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  // Idempotent, so applied twice like the others.
  const codeMigration = readFileSync(
    new URL(
      "../../../../../../supabase/migrations/20261023120000_together_session_code.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await pg.exec(codeMigration);
  await pg.exec(codeMigration);
  const listedMigration = readFileSync(
    new URL(
      "../../../../../../supabase/migrations/20261030130000_together_listed_until.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await pg.exec(listedMigration);
  await pg.exec(listedMigration);
  const viaCodeMigration = readFileSync(
    new URL(
      "../../../../../../supabase/migrations/20261030120000_together_join_request_via_code.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await pg.exec(viaCodeMigration);
  await pg.exec(viaCodeMigration);
  db = drizzle(pg, { schema });
  holder.db = db;
});
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(placesRepository, "resolve").mockResolvedValue({
    placeId: "geoapify:place",
    label: "Selected gym",
    center: { latitude: 51, longitude: 0 },
  });
  await pg.exec(
    `TRUNCATE profiles,exercises,exercise_translations,subscription_tiers,user_subscriptions,friendships,workouts,workout_sessions,session_exercises,exercise_sets,personal_records,user_streaks,user_achievements,achievements,weekly_volume_per_user,volume_by_muscle_per_user CASCADE`,
  );
  await db.insert(schema.profiles).values([
    { id: a, fullName: "A" },
    { id: b, fullName: "B" },
    { id: c, fullName: "C" },
  ]);
  await db.insert(schema.subscriptionTiers).values({
    tierName: "premium",
    displayName: "Premium",
    priceMonthly: "10",
    priceYearly: "100",
  });
  await db.insert(schema.userSubscriptions).values(
    [a, b, c].map((userId) => ({
      userId,
      tierName: "premium",
      paymentStatus: "active" as never,
      startsAt: new Date(0),
    })),
  );
  await db.insert(schema.exercises).values([
    { id: exercise, name: "Squat" },
    { id: otherExercise, name: "Press" },
  ]);
  vi.stubEnv("TOGETHER_ENABLED", "true");
  vi.stubEnv(
    "TOGETHER_TOKEN_SECRET",
    "test-secret-at-least-thirty-two-characters",
  );
  vi.stubEnv("TOGETHER_WEBSOCKET_URL", "wss://test.invalid");
  vi.stubEnv("TOGETHER_DISCOVERY_ENABLED", "true");
});
afterAll(async () => {
  await pg.close();
  vi.unstubAllEnvs();
});
const plan = () => ({
  name: "Session",
  exercises: [
    { planExerciseId: key(), exerciseId: exercise, order: 0, targetSets: 3 },
  ],
});
async function create(
  ownExecution = { exercises: [] } as schema.TogetherExecution,
  p = plan(),
) {
  return {
    ...(await repo.create(a, key(), {
      clientDraftId: key(),
      plan: p,
      ownExecution,
    })),
    plan: p,
  };
}
async function pair() {
  const s = await create();
  const invite = await repo.invite(a, s.sessionId, key(), {
    expiresInMinutes: 15,
  });
  const req = await repo.requestJoin(b, key(), {
    inviteToken: invite.token,
    consentVersion: "together-v1",
    consentAccepted: true,
  });
  await repo.decide(a, s.sessionId, req.requestId, key(), {
    decision: "approve",
    expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
  });
  return s;
}
const set = (weightKg = 40) => ({
  setId: key(),
  reps: 8,
  weightKg,
  completed: true,
});
const cmd = (
  athlete: string,
  pid: string,
  expectedVersion = 0,
  operation: TogetherCommand["operation"] = {
    type: "upsertSet",
    planExerciseId: pid,
    set: set(),
  },
): TogetherCommand => ({
  commandId: key(),
  expectedVersion,
  target: { kind: "execution", athleteId: athlete },
  operation,
});
const run = (actor: string, id: string, body: TogetherCommand, k = key()) =>
  repo.command(actor, id, k, body);
describe("production Together persistence and recovery", () => {
  it.each(["local-1791234567890-abc123", "legacy-session-key", key()])(
    "records and deduplicates personal client ID %s with Together enabled",
    async (clientSessionId) => {
      const sessions = new SessionRepository();
      const payload = {
        clientSessionId,
        startedAt: new Date().toISOString(),
        status: "completed" as const,
        exercises: [{ exerciseId: exercise, sortOrder: 0, sets: [] }],
      };
      const first = await sessions.recordSession(a, payload, async () => []);
      const retry = await sessions.recordSession(a, payload, async () => []);
      expect(retry.id).toBe(first.id);
      const rows = await db.select().from(schema.workoutSessions);
      expect(rows).toHaveLength(1);
      expect(rows[0].clientSessionId).toBe(clientSessionId);
      const exercises = await db.select().from(schema.sessionExercises);
      expect(exercises).toHaveLength(1);
      expect(exercises[0].exerciseId).toBe(exercise);
    },
  );
  it("migration is rerunnable; promotion deduplicates by draft and blocks parallel drafts and solo completion", async () => {
    const body = {
      clientDraftId: key(),
      plan: plan(),
      ownExecution: { exercises: [] },
    };
    const k = key();
    const s = await repo.create(a, k, body);
    expect(await repo.create(a, k, body)).toEqual(s);
    expect((await repo.create(a, key(), body)).sessionId).toBe(s.sessionId);
    await expect(
      repo.create(a, key(), {
        ...body,
        plan: { ...body.plan, name: "Changed" },
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    await expect(create()).rejects.toMatchObject({
      code: "ACTIVE_SESSION_EXISTS",
    });
    await expect(
      new SessionRepository().recordSession(
        a,
        {
          clientSessionId: body.clientDraftId,
          startedAt: new Date().toISOString(),
          status: "completed",
          exercises: [],
        },
        async () => [],
      ),
    ).rejects.toMatchObject({ code: "DRAFT_PROMOTED" });
    await expect(
      new SessionRepository().recordSession(
        a,
        {
          clientSessionId: body.clientDraftId.toUpperCase(),
          startedAt: new Date().toISOString(),
          status: "completed",
          exercises: [],
        },
        async () => [],
      ),
    ).rejects.toMatchObject({ code: "DRAFT_PROMOTED" });
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    expect((await repo.active(a)).data).toHaveLength(1);
    await expect(repo.snapshot(c, s.sessionId)).rejects.toMatchObject({
      status: 404,
    });
  });
  it("validates plan identity/exercises and imported solo execution", async () => {
    const p = plan();
    await expect(
      repo.create(a, key(), {
        clientDraftId: key(),
        plan: { ...p, exercises: [p.exercises[0], p.exercises[0]] },
        ownExecution: { exercises: [] },
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      create(
        { exercises: [] },
        { ...p, exercises: [{ ...p.exercises[0], exerciseId: key() }] },
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      create({
        exercises: [{ planExerciseId: key(), skipped: false, sets: [] }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    const s = await create(
      {
        exercises: [
          {
            planExerciseId: p.exercises[0].planExerciseId,
            substituteExerciseId: otherExercise,
            skipped: false,
            sets: [set()],
          },
        ],
      },
      p,
    );
    expect(
      s.snapshot.participants[0].execution!.exercises[0].everAcknowledged,
    ).toBe(true);
  });
  it("keeps invitations hashed even in receipts, replays deterministic tokens and requires current approval", async () => {
    const s = await create();
    const k = key();
    const invite = await repo.invite(a, s.sessionId, k, {
      expiresInMinutes: 15,
    });
    expect(
      await repo.invite(a, s.sessionId, k, { expiresInMinutes: 15 }),
    ).toEqual(invite);
    expect(
      JSON.stringify(await db.select().from(schema.togetherInvites)),
    ).not.toContain(invite.token);
    expect(
      JSON.stringify(await db.select().from(schema.togetherReceipts)),
    ).not.toContain(invite.token);
    await expect(
      repo.requestJoin(b, key(), {
        inviteToken: "invalid",
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
    const req = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    expect((await repo.listRequests(a, s.sessionId)).data[0]).toMatchObject({
      userId: b,
      displayName: "B",
    });
    await expect(repo.snapshot(b, s.sessionId)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      repo.decide(b, s.sessionId, req.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      repo.decide(a, s.sessionId, req.requestId, key(), {
        decision: "approve",
        expectedRevision: 0,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await repo.revokeInvite(a, s.sessionId, invite.tokenId, key());
    await expect(
      repo.decide(a, s.sessionId, req.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      }),
    ).rejects.toMatchObject({ code: "INVITE_EXPIRED" });
  });
  it("serializes concurrent seat approvals and preserves independent executions", async () => {
    const s = await create();
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const requests = await Promise.all(
      [b, c].map((actor) =>
        repo.requestJoin(actor, key(), {
          inviteToken: invite.token,
          consentVersion: "together-v1",
          consentAccepted: true,
        }),
      ),
    );
    const results = await Promise.allSettled(
      requests.map(async (r) =>
        repo.decide(a, s.sessionId, r.requestId, key(), {
          decision: "approve",
          expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const snap = await repo.snapshot(a, s.sessionId);
    expect(snap.participants).toHaveLength(2);
    expect(snap.participants.find((p) => p.userId !== a)?.execution).toBeNull();
  });
  it("accepts concurrent own actions without global conflict and deduplicates commands under different HTTP keys", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    const ca = cmd(a, pid),
      cb = cmd(b, pid);
    await Promise.all([run(a, s.sessionId, ca), run(b, s.sessionId, cb)]);
    const before = (await repo.snapshot(a, s.sessionId)).revision;
    await run(a, s.sessionId, ca);
    expect((await repo.snapshot(a, s.sessionId)).revision).toBe(before);
    await expect(
      run(a, s.sessionId, { ...ca, operation: { type: "rest", endsAt: null } }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    await expect(run(a, s.sessionId, cmd(a, pid))).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });
    expect((await repo.events(a, s.sessionId, 0)).data).toHaveLength(4);
  });
  it("revokes generation before dedup replies and rejects partner/self plan authority", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    const command = cmd(b, pid);
    await expect(run(a, s.sessionId, command)).rejects.toMatchObject({
      code: "DELEGATION_REVOKED",
    });
    const grant = await repo.delegation(b, s.sessionId, key(), {
      allowPartnerLogging: true,
    });
    await repo.numbersConsent(b, s.sessionId, key(), {
      expectedVersion: 0,
      recipientIds: [a],
    });
    command.delegationGeneration = grant.generation;
    await run(a, s.sessionId, command);
    await repo.delegation(b, s.sessionId, key(), {
      allowPartnerLogging: false,
    });
    await expect(run(a, s.sessionId, command)).rejects.toMatchObject({
      code: "DELEGATION_REVOKED",
    });
    await expect(
      run(b, s.sessionId, {
        commandId: key(),
        expectedVersion: 1,
        target: { kind: "plan" },
        operation: { type: "replacePlan", plan: s.plan },
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("holds identity tombstones through set removal and allows only unchanged substitution", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    const sub = {
      type: "substitute" as const,
      planExerciseId: pid,
      exerciseId: otherExercise,
    };
    await run(b, s.sessionId, cmd(b, pid, 0, sub));
    const st = set();
    await run(
      b,
      s.sessionId,
      cmd(b, pid, 1, { type: "upsertSet", planExerciseId: pid, set: st }),
    );
    await run(
      b,
      s.sessionId,
      cmd(b, pid, 2, {
        type: "removeSet",
        planExerciseId: pid,
        setId: st.setId,
      }),
    );
    await run(b, s.sessionId, cmd(b, pid, 3, sub));
    await expect(
      run(b, s.sessionId, cmd(b, pid, 4, { ...sub, exerciseId: null })),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    const replace = (p: schema.TogetherPlan) =>
      run(a, s.sessionId, {
        commandId: key(),
        target: { kind: "plan" },
        expectedVersion: 1,
        operation: { type: "replacePlan", plan: p },
      });
    await expect(replace({ ...s.plan, exercises: [] })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(
      replace({
        ...s.plan,
        exercises: [{ ...s.plan.exercises[0], exerciseId: otherExercise }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await replace({
      ...s.plan,
      name: "Reordered",
      exercises: [{ ...s.plan.exercises[0], order: 1 }],
    });
  });
  it("supports own skip, rest, set updates and pre-ack substitution reset", async () => {
    const s = await create();
    const pid = s.plan.exercises[0].planExerciseId;
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 0, {
        type: "substitute",
        planExerciseId: pid,
        exerciseId: null,
      }),
    );
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 1, { type: "skip", planExerciseId: pid, skipped: true }),
    );
    await run(a, s.sessionId, cmd(a, pid, 2, { type: "rest", endsAt: null }));
    const st = set();
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 3, { type: "upsertSet", planExerciseId: pid, set: st }),
    );
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 4, {
        type: "upsertSet",
        planExerciseId: pid,
        set: { ...st, weightKg: 50 },
      }),
    );
    expect(
      (await repo.snapshot(a, s.sessionId)).participants[0].execution!
        .exercises[0].sets[0].weightKg,
    ).toBe(50);
    await expect(run(a, s.sessionId, cmd(a, key(), 5))).rejects.toMatchObject({
      status: 400,
    });
  });
  it("an empty row (never completed) is shared without locking substitution (PER-60)", async () => {
    const s = await create();
    const pid = s.plan.exercises[0].planExerciseId;
    const empty = { ...set(), reps: 0, weightKg: 0, completed: false };
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 0, { type: "upsertSet", planExerciseId: pid, set: empty }),
    );
    const own = (await repo.snapshot(a, s.sessionId)).participants[0];
    expect(own.execution!.exercises[0].sets).toEqual([empty]);
    expect(own.progress?.[0]?.completedSets).toBe(0);
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 1, {
        type: "substitute",
        planExerciseId: pid,
        exerciseId: otherExercise,
      }),
    );
    // Logging the row then locks it, as before.
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 2, {
        type: "upsertSet",
        planExerciseId: pid,
        set: { ...empty, reps: 8, weightKg: 40, completed: true },
      }),
    );
    await expect(
      run(
        a,
        s.sessionId,
        cmd(a, pid, 3, {
          type: "substitute",
          planExerciseId: pid,
          exerciseId: null,
        }),
      ),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("block immediately restricts replay/snapshots/partner writes but preserves own pending work and reports", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    await withActors([a, b], (tx) => revokePair(tx, a, b, "block"));
    expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(1);
    await expect(repo.events(a, s.sessionId, 0)).rejects.toMatchObject({
      status: 403,
    });
    await expect(repo.ticket(a, s.sessionId, key())).rejects.toMatchObject({
      status: 403,
    });
    await run(b, s.sessionId, cmd(b, pid));
    expect(
      await withActors([a, b], (tx) =>
        canReportTogether(tx, a, b, s.sessionId),
      ),
    ).toBe(true);
    expect(
      await withActors([a, c], (tx) =>
        canReportTogether(tx, a, c, s.sessionId),
      ),
    ).toBe(false);
    expect(await withActors([a, b], (tx) => canReportTogether(tx, a, b))).toBe(
      false,
    );
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
  });
  it("expiry and paid loss keep personal recovery available but stop cooperation and discovery", async () => {
    const s = await pair();
    await db
      .delete(schema.userSubscriptions)
      .where(eq(schema.userSubscriptions.userId, b));
    expect((await repo.snapshot(b, s.sessionId)).participants).toHaveLength(1);
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await expect(
      repo.delegation(b, s.sessionId, key(), { allowPartnerLogging: true }),
    ).rejects.toMatchObject({ status: 403 });
    await db.update(schema.togetherSessions).set({ expiresAt: new Date(0) });
    await expect(
      repo.invite(a, s.sessionId, key(), { expiresInMinutes: 15 }),
    ).rejects.toMatchObject({ status: 403 });
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 0 });
    expect((await repo.snapshot(b, s.sessionId)).completion.status).toBe(
      "active",
    );
  });
  it("one-use tickets survive receipt retries and revoke consumption after leave; outbox retries stay durable", async () => {
    const s = await pair();
    const k = key();
    const ticket = await repo.ticket(b, s.sessionId, k);
    expect(await repo.ticket(b, s.sessionId, k)).toEqual(ticket);
    expect(
      JSON.stringify(await db.select().from(schema.togetherReceipts)),
    ).not.toContain(ticket.ticket);
    await repo.consumeTicket(ticket.ticket, "conn");
    await expect(
      repo.consumeTicket(ticket.ticket, "other"),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      await withActors([a, b], (tx) =>
        repo.authorizeDelivery(tx, s.sessionId, b),
      ),
    ).toBe(true);
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 }, true);
    expect(
      await withActors([a, b], (tx) =>
        repo.authorizeDelivery(tx, s.sessionId, b),
      ),
    ).toBe(false);
    await repo.disconnect("conn");
    expect(await db.select().from(schema.togetherConnections)).toEqual([]);
    const pending = await repo.listPendingEvents();
    await repo.acknowledgeEvent(s.sessionId, pending[0].revision);
    expect((await repo.listPendingEvents()).length).toBe(pending.length - 1);
    expect(
      await withActors([a], (tx) => repo.authorizeDelivery(tx, key(), a)),
    ).toBe(false);
  });
  it("finish freezes each owner once, returns current completion and empty finish creates no history", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    await run(a, s.sessionId, cmd(a, pid));
    await expect(
      repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 0 }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    const k = key();
    expect(
      await repo.finish(a, s.sessionId, k, { expectedOwnRevision: 1 }),
    ).toMatchObject({ status: "pending" });
    expect(
      await repo.finish(a, s.sessionId, k, { expectedOwnRevision: 1 }),
    ).toMatchObject({ status: "pending" });
    await expect(run(a, s.sessionId, cmd(a, pid, 1))).rejects.toMatchObject({
      status: 409,
    });
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(1);
    expect(
      await repo.finish(
        b,
        s.sessionId,
        key(),
        { expectedOwnRevision: 0 },
        true,
      ),
    ).toMatchObject({ status: "finished_empty" });
    expect((await repo.snapshot(a, s.sessionId)).state).toBe("closed");
  });
  it("the host's snapshot reports who can join; a partner's does not (PER-60)", async () => {
    const s = await pair();
    const host = await repo.snapshot(a, s.sessionId);
    expect(["private", "friends"]).toContain(host.audience);
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    expect((await repo.snapshot(a, s.sessionId)).audience).toBe("friends");
    expect((await repo.snapshot(b, s.sessionId)).audience).toBeNull();
    // The host also gets when the session ends, in the server's own clock, to
    // send back as the listing deadline (inspector lead).
    const [row] = await db
      .select({ expiresAt: schema.togetherSessions.expiresAt })
      .from(schema.togetherSessions)
      .where(eq(schema.togetherSessions.id, s.sessionId));
    expect((await repo.snapshot(a, s.sessionId)).endsAt).toBe(
      row!.expiresAt.toISOString(),
    );
    expect((await repo.snapshot(b, s.sessionId)).endsAt).toBeNull();
  });
  it("changing who can join never shortens the session's own lifetime (PER-60)", async () => {
    const s = await create();
    const lifetime = async () =>
      (
        await db
          .select({ expiresAt: schema.togetherSessions.expiresAt })
          .from(schema.togetherSessions)
          .where(eq(schema.togetherSessions.id, s.sessionId))
      )[0]!.expiresAt.getTime();
    const before = await lifetime();
    for (const audience of ["friends", "private"] as const)
      await repo.visibility(a, s.sessionId, key(), {
        audience,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      });
    expect(await lifetime()).toBe(before);
    expect(before).toBeGreaterThan(Date.now() + 3 * 3600000);
    // The value isn't stored, so a phone clock hours fast or slow still works;
    // only something that isn't a date is refused.
    for (const offset of [6 * 3600000, -3600000])
      await repo.visibility(a, s.sessionId, key(), {
        audience: "friends",
        expiresAt: new Date(Date.now() + offset).toISOString(),
      });
    await expect(
      repo.visibility(a, s.sessionId, key(), {
        audience: "friends",
        expiresAt: "soon",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(await lifetime()).toBe(before);
  });
  it("an older app's time-boxed listing ends on time, without ending the session (inspector lead)", async () => {
    const s = await create();
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    const listed = async () =>
      (await repo.discovery(b, { audience: "friends" })).data.map(
        (x) => x.sessionId,
      );
    // Apps before PER-60 offered "for 15 minutes" and sent that deadline.
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
    });
    expect(await listed()).toEqual([s.sessionId]);
    const [row] = (await repo.discovery(b, { audience: "friends" })).data;
    expect(Date.parse(String(row!.expiresAt))).toBeLessThanOrEqual(
      Date.now() + 15 * 60000,
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 16 * 60000);
      expect(await listed()).toEqual([]);
      // The session itself carries on: partners can still be in it.
      expect((await repo.snapshot(a, s.sessionId)).state).toBe("active");
    } finally {
      vi.useRealTimers();
    }
    // A deadline past the session's own end is capped at it.
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 48 * 3600000).toISOString(),
    });
    const [capped] = await db
      .select()
      .from(schema.togetherSessions)
      .where(eq(schema.togetherSessions.id, s.sessionId));
    expect(capped!.listedUntil!.getTime()).toBe(capped!.expiresAt.getTime());
    expect(await listed()).toEqual([s.sessionId]);
  });
  it("a lapsed listing stops new requests by the session ID; the host can still approve, and an invite still works (inspector lead)", async () => {
    const consent = {
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    const s = await create();
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    // An older app's "for 15 minutes" at a venue: C isn't a partner, so C's
    // request waits for the host.
    await repo.visibility(a, s.sessionId, key(), {
      audience: "nearby",
      placeId: "geoapify:place",
      expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
    });
    const pending = await repo.requestJoin(c, key(), {
      sessionId: s.sessionId,
      ...consent,
    });
    expect(pending.status).toBe("pending");
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 16 * 60000);
      await expect(
        repo.requestJoin(c, key(), { sessionId: s.sessionId, ...consent }),
      ).rejects.toMatchObject({ status: 403 });
      // The host approving a request made in time is still their choice.
      await repo.decide(a, s.sessionId, pending.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      });
      // The session carries on, and the host's own invite still admits.
      const invite = await repo.invite(a, s.sessionId, key(), {
        expiresInMinutes: 15,
      });
      expect(
        (
          await repo.requestJoin(b, key(), {
            inviteToken: invite.token,
            ...consent,
          })
        ).status,
      ).toBe("approved");
    } finally {
      vi.useRealTimers();
    }
  });
  it("allows friends-only discovery while venue directory stays disabled", async () => {
    vi.stubEnv("TOGETHER_DISCOVERY_ENABLED", "false");
    const s = await create();
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    expect(
      (await repo.discovery(b, { audience: "friends" })).data.map(
        (x) => x.sessionId,
      ),
    ).toEqual([s.sessionId]);
    expect((await repo.discovery(c, { audience: "friends" })).data).toEqual([]);
    await expect(
      repo.visibility(a, s.sessionId, key(), {
        audience: "nearby",
        placeId: "geoapify:place",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      repo.discovery(b, { audience: "nearby", placeId: "geoapify:place" }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("gives every session a code; discovery and preview carry the workout, start and plan; the code joins (PER-60)", async () => {
    // A custom exercise name has no limit; the plan row is clamped to the 120
    // characters the app accepts so one host cannot break partners' pages.
    await db
      .update(schema.exercises)
      .set({ name: ` ${"Bulgarian split squat ".repeat(8)}` })
      .where(eq(schema.exercises.id, exercise));
    const s = await create();
    await db
      .update(schema.exercises)
      .set({ name: "Squat" })
      .where(eq(schema.exercises.id, exercise));
    expect(s.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect((await repo.snapshot(a, s.sessionId)).code).toBe(s.code);
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    const [row] = (await repo.discovery(b, { audience: "friends" })).data;
    expect(row).toMatchObject({
      sessionId: s.sessionId,
      workoutName: "Session",
      plan: [{ name: expect.any(String), sets: 3, reps: null }],
    });
    expect(row.plan[0].name).toHaveLength(120);
    expect(row.plan[0].name.startsWith("Bulgarian")).toBe(true);
    expect(Number.isFinite(Date.parse(row.startedAt))).toBe(true);
    // A Training partners session's code finds nothing for a non-partner,
    // exactly like a wrong code; a partner previews it (PER-60).
    await expect(repo.preview(c, { code: s.code! })).rejects.toMatchObject({
      status: 404,
    });
    expect(await repo.preview(b, { code: s.code! })).toMatchObject({
      sessionId: s.sessionId,
      workoutName: "Session",
      occupancy: 1,
      partner: true,
      host: { userId: a },
      plan: [{ sets: 3 }],
    });
    await expect(repo.preview(c, { code: "ZZZZZZ" })).rejects.toMatchObject({
      status: 404,
    });
    await expect(repo.preview(a, { code: s.code! })).rejects.toMatchObject({
      status: 404,
    });
    await expect(repo.preview(c, {})).rejects.toMatchObject({ status: 400 });
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    // The session is friends-only, so its invite follows join's rules: a
    // forwarded link shows a non-partner nothing (inspector lead).
    await expect(
      repo.preview(c, { inviteToken: invite.token }),
    ).rejects.toMatchObject({ status: 410 });
    expect(await repo.preview(b, { inviteToken: invite.token })).toMatchObject({
      sessionId: s.sessionId,
      partner: true,
    });
    await expect(
      repo.preview(c, { inviteToken: "not-a-token-at-all" }),
    ).rejects.toMatchObject({ status: 410 });
    // Once the invite is used, only the person who used it can still preview it.
    await db
      .update(schema.togetherInvites)
      .set({ consumed: true })
      .where(eq(schema.togetherInvites.sessionId, s.sessionId));
    await expect(
      repo.preview(b, { inviteToken: invite.token }),
    ).rejects.toMatchObject({ status: 410 });
    // On a Training partners session the code admits partners straight in
    // and finds nothing for anyone else.
    expect(
      await repo.requestJoin(b, key(), {
        code: s.code!,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).toMatchObject({ status: "approved", sessionId: s.sessionId });
    // Members who are not the host never see the code.
    expect((await repo.snapshot(b, s.sessionId)).code).toBeNull();
    await expect(
      repo.requestJoin(c, key(), {
        code: s.code!,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      (await db.select().from(schema.togetherJoinRequests)).map(
        (r) => r.userId,
      ),
    ).not.toContain(c);
    await expect(
      repo.requestJoin(c, key(), {
        code: "ZZZZZZ",
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
  it("the session code admits to a private session: partners straight in, others once the host approves", async () => {
    const consent = {
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    // A new Online session is private: only the code or an invite gets in.
    const s = await create();
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    await expect(
      repo.requestJoin(c, key(), { sessionId: s.sessionId, ...consent }),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      await repo.requestJoin(b, key(), { code: s.code!, ...consent }),
    ).toMatchObject({ status: "approved", sessionId: s.sessionId });
    const pending = await repo.requestJoin(c, key(), {
      code: s.code!,
      ...consent,
    });
    expect(pending.status).toBe("pending");
    await repo.decide(a, s.sessionId, pending.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.map((p) => p.userId),
    ).toEqual(expect.arrayContaining([a, b, c]));
  });
  it("switching to Training partners closes non-partners' pending code requests and keeps partners'", async () => {
    const consent = {
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    const s = await create();
    // Both ask with the code while the session is private; b becomes a
    // partner before the switch, c never does.
    const stranger = await repo.requestJoin(c, key(), {
      code: s.code!,
      ...consent,
    });
    const partner = await repo.requestJoin(b, key(), {
      code: s.code!,
      ...consent,
    });
    expect([stranger.status, partner.status]).toEqual(["pending", "pending"]);
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    // The non-partner is told, not left waiting on an Approve that can't work.
    expect(await repo.joinStatus(c, stranger.requestId)).toMatchObject({
      status: "rejected",
    });
    await expect(
      repo.decide(a, s.sessionId, stranger.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      }),
    ).rejects.toBeTruthy();
    expect(await repo.joinStatus(b, partner.requestId)).toMatchObject({
      status: "pending",
    });
    await repo.decide(a, s.sessionId, partner.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.map((p) => p.userId),
    ).toEqual(expect.arrayContaining([a, b]));
  });
  it("switching to Training partners leaves a request made with a private invite to that invite's rules", async () => {
    const consent = {
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    const s = await create();
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const asked = await repo.requestJoin(c, key(), {
      inviteToken: invite.token,
      ...consent,
    });
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    // Same outcome as asking with that invite after the switch: the host
    // can still let them in.
    expect(await repo.joinStatus(c, asked.requestId)).toMatchObject({
      status: "pending",
    });
    await repo.decide(a, s.sessionId, asked.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.map((p) => p.userId),
    ).toEqual(expect.arrayContaining([a, c]));
  });
  it("switching to private closes nearby-list requests the host can no longer approve and keeps code requests", async () => {
    const consent = {
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    const s = await create();
    await repo.visibility(a, s.sessionId, key(), {
      audience: "nearby",
      placeId: "geoapify:place",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    const listed = await repo.requestJoin(c, key(), {
      sessionId: s.sessionId,
      ...consent,
    });
    const coded = await repo.requestJoin(b, key(), {
      code: s.code!,
      ...consent,
    });
    expect([listed.status, coded.status]).toEqual(["pending", "pending"]);
    await repo.visibility(a, s.sessionId, key(), {
      audience: "private",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    expect(await repo.joinStatus(c, listed.requestId)).toMatchObject({
      status: "rejected",
    });
    expect(await repo.joinStatus(b, coded.requestId)).toMatchObject({
      status: "pending",
    });
  });
  it("a Training partners code answers a non-partner exactly like a wrong code, even when they can't otherwise join", async () => {
    const consent = {
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    const s = await create();
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    // Unpaid: before this, a real code got PAID_REQUIRED, a wrong one 404.
    await db
      .delete(schema.userSubscriptions)
      .where(eq(schema.userSubscriptions.userId, c));
    const wrong = await repo
      .requestJoin(c, key(), { code: "ZZZZZZ", ...consent })
      .catch((e: unknown) => e);
    const real = await repo
      .requestJoin(c, key(), { code: s.code!, ...consent })
      .catch((e: unknown) => e);
    expect(real).toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(real).toMatchObject({
      status: (wrong as { status: number }).status,
      code: (wrong as { code: string }).code,
    });
  });
  it("visibility and discovery restrict friends/private, cursor scope and nearby place selection", async () => {
    const s = await create();
    await expect(
      repo.requestJoin(b, key(), {
        sessionId: s.sessionId,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      repo.visibility(a, s.sessionId, key(), {
        audience: "nearby",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      }),
    ).rejects.toMatchObject({ status: 400 });
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    expect((await repo.discovery(b, { audience: "friends" })).data).toEqual([]);
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    expect(
      (await repo.discovery(b, { audience: "friends", limit: 1 })).data[0]
        .sessionId,
    ).toBe(s.sessionId);
    const page = await repo.discovery(b, { audience: "friends", limit: 1 });
    expect(
      (
        await repo.discovery(b, {
          audience: "friends",
          cursor: page.nextCursor!,
        })
      ).data,
    ).toEqual([]);
    const req = await repo.requestJoin(b, key(), {
      sessionId: s.sessionId,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    expect(req.status).toBe("approved");
    expect((await repo.discovery(b, { audience: "friends" })).data).toEqual([]);
    expect((await repo.listRequests(a, s.sessionId)).data).toEqual([]);
    await withActors([a, b], (tx) => revokePair(tx, a, b, "friend_removed"));
    await repo.visibility(a, s.sessionId, key(), {
      audience: "nearby",
      placeId: "geoapify:place",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    expect(
      (
        await repo.discovery(b, {
          audience: "nearby",
          placeId: "geoapify:place",
        })
      ).data,
    ).toEqual([]);
    expect(
      (
        await repo.discovery(c, {
          audience: "nearby",
          placeId: "geoapify:place",
        })
      ).data,
    ).toHaveLength(1);
  });
  it("records actual independent history and PRs atomically then recovers failed durable volume effects", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    await run(a, s.sessionId, cmd(a, pid));
    await run(
      b,
      s.sessionId,
      cmd(b, pid, 0, { type: "upsertSet", planExerciseId: pid, set: set(60) }),
    );
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 });
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
    await pg.exec(
      "ALTER TABLE weekly_volume_per_user RENAME TO weekly_volume_unavailable",
    );
    await expect(repo.processJob(s.sessionId, a)).rejects.toThrow();
    expect((await repo.snapshot(a, s.sessionId)).completion.status).toBe(
      "saved",
    );
    expect(
      (await db.select().from(schema.togetherJobs)).find((j) => j.userId === a)
        ?.effectsDone,
    ).toBe(false);
    await pg.exec(
      "ALTER TABLE weekly_volume_unavailable RENAME TO weekly_volume_per_user",
    );
    await Promise.all([
      repo.processJob(s.sessionId, a),
      repo.processJob(s.sessionId, b),
    ]);
    await repo.processJob(s.sessionId, a);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(2);
    expect(
      (await db.select().from(schema.exerciseSets))
        .map((s) => Number(s.weightKg))
        .sort(),
    ).toEqual([40, 60]);
    expect(await db.select().from(schema.personalRecords)).toHaveLength(4);
    expect(
      (await db.select().from(schema.togetherJobs)).every((j) => j.effectsDone),
    ).toBe(true);
    expect(
      (await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 }))
        .status,
    ).toBe("saved");
  });
  it("recording crash before mapping rolls back history and PRs while durable job remains retryable", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 });
    await pg.exec(
      "CREATE FUNCTION fail_mapping() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status='saved' THEN RAISE EXCEPTION 'mapping crash'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_mapping BEFORE UPDATE ON together_participants FOR EACH ROW EXECUTE FUNCTION fail_mapping()",
    );
    await expect(repo.processJob(s.sessionId, a)).rejects.toThrow();
    expect(await db.select().from(schema.workoutSessions)).toEqual([]);
    expect(await db.select().from(schema.personalRecords)).toEqual([]);
    expect((await repo.snapshot(a, s.sessionId)).completion.status).toBe(
      "finalizing",
    );
    await pg.exec(
      "DROP TRIGGER fail_mapping ON together_participants; DROP FUNCTION fail_mapping()",
    );
    await repo.processJob(s.sessionId, a);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(1);
  });
  it("deleted host preserves surviving athlete recovery and prevents collaboration", async () => {
    const s = await pair();
    await db.delete(schema.profiles).where(eq(schema.profiles.id, a));
    const snapshot = await repo.snapshot(b, s.sessionId);
    expect(snapshot.hostId).toBeNull();
    expect(snapshot.participants).toHaveLength(1);
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    expect(
      await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 }),
    ).toMatchObject({ status: "pending" });
  });
});

// JWT signature validation belongs to supabaseAuth's dedicated tests. Here only that
// external identity boundary is substituted; routes use real repository/database policy.
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (authorization?: string) =>
    authorization?.startsWith("Bearer ")
      ? { sub: authorization.slice(7) }
      : null,
}));
async function http(
  path: string,
  actor: string | null,
  method = "GET",
  body?: unknown,
  idem: string = key(),
) {
  const { togetherRoutes } = await import("../togetherRoutes");
  return togetherRoutes.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(actor ? { authorization: `Bearer ${actor}` } : {}),
        "content-type": "application/json",
        "idempotency-key": idem,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}
describe("Together authenticated HTTP contracts", () => {
  it("discards only own membership without history, closes host sharing and allows a new session", async () => {
    const s = await pair();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    const endpoint = `/together/sessions/${s.sessionId}/discard`;
    expect((await http(endpoint, null, "POST", {})).status).toBe(401);
    expect((await http(endpoint, c, "POST", {})).status).toBe(404);
    expect(
      (await http("/together/sessions/bad/discard", a, "POST", {})).status,
    ).toBe(400);
    const token = key();
    expect((await http(endpoint, a, "POST", {}, token)).status).toBe(200);
    expect((await http(endpoint, a, "POST", {}, token)).status).toBe(200);
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(0);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    const own = await repo.snapshot(a, s.sessionId);
    expect(own.completion.status).toBe("finished_empty");
    const partner = await repo.snapshot(b, s.sessionId);
    expect(partner.sharingActive).toBe(false);
    expect(partner.completion.status).toBe("active");
    expect(
      partner.participants.find((p) => p.userId === b)?.execution?.exercises[0]
        .sets,
    ).toHaveLength(1);
    await expect(create()).resolves.toHaveProperty("sessionId");
  });
  it.each(["removed", "discarded", "stopped"])(
    "a %s guest cannot revoke the current roster's renewed grants with retained exits",
    async (departure) => {
      const s = await pair();
      if (departure === "removed")
        await repo.removeParticipant(a, s.sessionId, b, key(), {
          expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
        });
      else if (departure === "stopped")
        await repo.stopSharing(b, s.sessionId, key());
      else await repo.discard(b, s.sessionId, key());
      const invite = await repo.invite(a, s.sessionId, key(), {
        expiresInMinutes: 15,
      });
      const request = await repo.requestJoin(c, key(), {
        inviteToken: invite.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      });
      await repo.decide(a, s.sessionId, request.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      });
      for (const [owner, recipient] of [
        [a, c],
        [c, a],
      ]) {
        const current = (
          await repo.snapshot(owner, s.sessionId)
        ).participants.find((p) => p.userId === owner)!;
        await repo.numbersConsent(owner, s.sessionId, key(), {
          expectedVersion: current.numbersConsent!.version,
          recipientIds: [recipient],
        });
        await repo.previousConsent(owner, s.sessionId, key(), {
          expectedVersion: current.previousConsent!.version,
          recipientIds: [recipient],
        });
        await repo.delegation(owner, s.sessionId, key(), {
          allowPartnerLogging: true,
        });
      }
      const currentRoster = async () =>
        (
          await db
            .select()
            .from(schema.togetherParticipants)
            .where(eq(schema.togetherParticipants.sessionId, s.sessionId))
        ).filter((p) => p.userId !== b);
      const before = await currentRoster();
      expect(before.every((p) => p.allowPartnerLogging)).toBe(true);
      const revision = (await repo.snapshot(a, s.sessionId)).revision;
      if (departure === "stopped") {
        await repo.stopSharing(b, s.sessionId, key());
        await repo.stopSharing(b, s.sessionId, key());
      } else {
        await repo.discard(b, s.sessionId, key());
        await repo.discard(b, s.sessionId, key());
      }
      expect(await currentRoster()).toEqual(before);
      expect((await repo.snapshot(a, s.sessionId)).revision).toBe(revision);
      expect((await repo.snapshot(b, s.sessionId)).completion.status).toBe(
        departure === "stopped" ? "active" : "finished_empty",
      );
    },
  );
  it("does not discard a result whose accepted recording is already finalizing", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 });
    await expect(repo.discard(a, s.sessionId, key())).rejects.toMatchObject({
      code: "RESULT_PENDING",
      status: 409,
    });
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(1);
    expect((await repo.snapshot(a, s.sessionId)).completion.status).toBe(
      "finalizing",
    );
  });
  it("guest discard releases only that athlete and preserves host execution", async () => {
    const s = await pair();
    await repo.discard(b, s.sessionId, key());
    expect((await repo.snapshot(a, s.sessionId)).completion.status).toBe(
      "active",
    );
    await expect(
      repo.create(b, key(), {
        clientDraftId: key(),
        plan: plan(),
        ownExecution: { exercises: [] },
      }),
    ).resolves.toHaveProperty("sessionId");
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(0);
  });

  it("rejects unauthenticated, malformed consent and invalid identifiers without writes", async () => {
    expect((await http("/together/sessions/active", null)).status).toBe(401);
    expect((await http("/together/sessions/not-a-uuid", a)).status).toBe(400);
    expect(
      (
        await http("/together/join-requests", a, "POST", {
          sessionId: key(),
          consentVersion: "together-v1",
          consentAccepted: false,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await http(
          "/together/sessions",
          a,
          "POST",
          {
            clientDraftId: key(),
            plan: plan(),
            ownExecution: { exercises: [] },
          },
          "bad",
        )
      ).status,
    ).toBe(400);
    expect(await db.select().from(schema.togetherSessions)).toEqual([]);
  });
  it("executes the full route lifecycle using JWT actors, server-owned access and command validation", async () => {
    const p = plan();
    const created = await http("/together/sessions", a, "POST", {
      clientDraftId: key(),
      plan: p,
      ownExecution: { exercises: [] },
    });
    expect(created.status).toBe(200);
    const { data: s } = (await created.json()) as {
      data: { sessionId: string };
    };
    const base = `/together/sessions/${s.sessionId}`;
    expect((await http(base, b)).status).toBe(404);
    expect((await http("/together/sessions/active", a)).status).toBe(200);
    const inviteRes = await http(`${base}/invites`, a, "POST", {
      expiresInMinutes: 15,
    });
    expect(inviteRes.status).toBe(200);
    const { data: invite } = (await inviteRes.json()) as {
      data: { tokenId: string };
    };
    expect(
      (await http(`${base}/invites/${invite.tokenId}`, a, "DELETE")).status,
    ).toBe(200);
    const { data: i } = (await (
      await http(`${base}/invites`, a, "POST", { expiresInMinutes: 15 })
    ).json()) as { data: { token: string } };
    const join = await http("/together/join-requests", b, "POST", {
      inviteToken: i.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    expect(join.status).toBe(200);
    const { data: r } = (await join.json()) as { data: { requestId: string } };
    expect((await http(`${base}/join-requests?limit=1`, a)).status).toBe(200);
    expect(
      (
        await http(`${base}/join-requests/${r.requestId}/decision`, a, "POST", {
          decision: "approve",
          expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await http(`${base}/delegation`, b, "PUT", {
          allowPartnerLogging: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await http(
          `${base}/commands`,
          a,
          "POST",
          cmd(a, p.exercises[0].planExerciseId),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await http(
          `${base}/commands`,
          a,
          "POST",
          cmd(a, p.exercises[0].planExerciseId, 1, {
            type: "upsertSet",
            planExerciseId: p.exercises[0].planExerciseId,
            set: { ...set(), weightKg: -1 },
          }),
        )
      ).status,
    ).toBe(400);
    expect((await http(`${base}/events?afterRevision=0`, b)).status).toBe(200);
    expect((await http(`${base}/realtime-ticket`, b, "POST", {})).status).toBe(
      200,
    );
    expect(
      (
        await http(`${base}/visibility`, a, "PUT", {
          audience: "private",
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        })
      ).status,
    ).toBe(200);
    expect((await http("/together/discovery?audience=friends", c)).status).toBe(
      200,
    );
    expect(
      (await http(`${base}/finish`, a, "POST", { expectedOwnRevision: 1 }))
        .status,
    ).toBe(200);
    expect(
      (await http(`${base}/leave`, b, "POST", { expectedOwnRevision: 0 }))
        .status,
    ).toBe(200);
  });
  it("surfaces typed forbidden/version/rate errors and Retry-After", async () => {
    const s = await pair();
    const base = `/together/sessions/${s.sessionId}`;
    const forbidden = await http(`${base}/invites`, b, "POST", {
      expiresInMinutes: 15,
    });
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({
      error: { code: "FORBIDDEN" },
    });
    const conflict = await http(
      `${base}/commands`,
      a,
      "POST",
      cmd(a, s.plan.exercises[0].planExerciseId, 9),
    );
    expect(conflict.status).toBe(409);
    await db
      .insert(schema.togetherRateLimits)
      .values({
        actorId: a,
        bucket: "together-http",
        windowStart: new Date(),
        attempts: 120,
      })
      .onConflictDoUpdate({
        target: [
          schema.togetherRateLimits.actorId,
          schema.togetherRateLimits.bucket,
        ],
        set: { attempts: 120 },
      });
    const limited = await http(base, a);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
  });
});

describe("remaining recovery and migration boundaries", () => {
  it("preserves substituted exercise attribution, omits unperformed plan exercises and materializes real effects", async () => {
    const p = plan();
    p.exercises.push({
      planExerciseId: key(),
      exerciseId: exercise,
      order: 1,
      targetSets: 2,
    });
    const s = await create(
      {
        exercises: [
          {
            planExerciseId: p.exercises[0].planExerciseId,
            substituteExerciseId: otherExercise,
            skipped: false,
            sets: [set(45)],
          },
        ],
      },
      p,
    );
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 0 });
    await repo.processJob(s.sessionId, a);
    const saved = await db.select().from(schema.sessionExercises);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      exerciseId: otherExercise,
      originalExerciseId: exercise,
    });
    expect(await db.select().from(schema.weeklyVolumePerUser)).toHaveLength(1);
    expect(await db.select().from(schema.userStreaks)).toHaveLength(1);
  });
  it("approves friends discovery without token and retries current snapshots without retaining partner payload", async () => {
    const body = {
      clientDraftId: key(),
      plan: plan(),
      ownExecution: { exercises: [] },
    };
    const ck = key();
    const s = await repo.create(a, ck, body);
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    const joinBody = {
      sessionId: s.sessionId,
      consentVersion: "together-v1" as const,
      consentAccepted: true as const,
    };
    const joinKey = key();
    const req = await repo.requestJoin(b, joinKey, joinBody);
    expect(req.status).toBe("approved");
    expect(await repo.requestJoin(b, joinKey, joinBody)).toEqual(req);
    expect((await repo.snapshot(b, s.sessionId)).participants).toHaveLength(2);
    await withActors([a, b], (tx) => revokePair(tx, a, b, "block"));
    expect((await repo.create(a, ck, body)).snapshot.participants).toHaveLength(
      1,
    );
    await expect(repo.requestJoin(b, joinKey, joinBody)).rejects.toMatchObject({
      status: 403,
    });
  });
  it("caps connected devices, accepts disconnect reconnect and rejects expired tickets and replay cursors", async () => {
    const s = await create();
    for (let i = 0; i < 5; i++) {
      const ticket = await repo.ticket(a, s.sessionId, key());
      await repo.consumeTicket(ticket.ticket, `connection-${i}`);
    }
    const ticket = await repo.ticket(a, s.sessionId, key());
    await expect(
      repo.consumeTicket(ticket.ticket, "six"),
    ).rejects.toMatchObject({ code: "CONNECTION_LIMIT" });
    await repo.disconnect("connection-0");
    await repo.consumeTicket(ticket.ticket, "six");
    const expired = await repo.ticket(a, s.sessionId, key());
    await db.update(schema.togetherTickets).set({ expiresAt: new Date(0) });
    await expect(
      repo.consumeTicket(expired.ticket, "seven"),
    ).rejects.toMatchObject({ status: 403 });
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await db.update(schema.togetherEvents).set({ createdAt: new Date(0) });
    await expect(repo.events(a, s.sessionId, 0)).rejects.toMatchObject({
      code: "CURSOR_EXPIRED",
    });
  });
  it("protects all new tables with RLS, no direct app-role grants, and reversible migration preserves legacy tables", async () => {
    const flags = await pg.query<{ name: string; enabled: boolean }>(
      "SELECT c.relname AS name,c.relrowsecurity AS enabled FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND (c.relname LIKE 'together_%' OR c.relname LIKE 'social_%')",
    );
    expect(flags.rows).toHaveLength(19);
    expect(flags.rows.every((r) => r.enabled)).toBe(true);
    for (const role of ["anon", "authenticated"]) {
      const grants = await pg.query<{ ok: boolean }>(
        "SELECT has_table_privilege($1,'together_sessions','SELECT') AS ok",
        [role],
      );
      expect(grants.rows[0].ok).toBe(false);
    }
    await pg.exec(
      readFileSync(
        new URL(
          "../../../../../../supabase/rollbacks/20260921211637_together_backend.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    expect((await pg.query("select * from profiles")).rows).toHaveLength(3);
    expect(
      (
        await pg.query(
          "select relname from pg_class where relname='together_sessions'",
        )
      ).rows,
    ).toHaveLength(0);
    await pg.exec(migration);
    await pg.exec(
      readFileSync(
        new URL(
          "../../../../../../supabase/migrations/20261005120000_together_numbers_consent.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        new URL(
          "../../../../../../supabase/migrations/20261001133310_together_previous_consent.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        new URL(
          "../../../../../../supabase/migrations/20261023120000_together_session_code.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        new URL(
          "../../../../../../supabase/migrations/20261030130000_together_listed_until.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        new URL(
          "../../../../../../supabase/migrations/20261030120000_together_join_request_via_code.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
  });
});

describe("observed revocation cannot be undone by retries or renewed payment", () => {
  it("commits paid-loss revocation even when the attempted partner mutation fails", async () => {
    const s = await pair();
    const grant = await repo.delegation(b, s.sessionId, key(), {
      allowPartnerLogging: true,
    });
    await db
      .delete(schema.userSubscriptions)
      .where(eq(schema.userSubscriptions.userId, b));
    await expect(
      run(a, s.sessionId, {
        ...cmd(b, s.plan.exercises[0].planExerciseId),
        delegationGeneration: grant.generation,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await db.insert(schema.userSubscriptions).values({
      userId: b,
      tierName: "premium",
      paymentStatus: "active" as never,
      startsAt: new Date(0),
    });
    expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(1);
    await expect(repo.ticket(b, s.sessionId, key())).rejects.toMatchObject({
      status: 403,
    });
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
  });
  it("observes either-direction database blocks without relying on an in-memory policy", async () => {
    const s = await pair();
    await db.insert(schema.socialBlocks).values({ actorId: b, subjectId: a });
    expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(1);
    await db.delete(schema.socialBlocks);
    expect((await repo.snapshot(b, s.sessionId)).participants).toHaveLength(1);
  });
});

describe("scoped friend invitation revocation", () => {
  it("removing B preserves C invitation access and never restores old B grants after refriending", async () => {
    const s = await create();
    await db.insert(schema.friendships).values([
      { userId: a, friendId: b, status: "accepted", initiatedBy: a },
      { userId: a, friendId: c, status: "accepted", initiatedBy: a },
    ]);
    await repo.visibility(a, s.sessionId, key(), {
      audience: "friends",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const [bReq] = await db
      .insert(schema.togetherJoinRequests)
      .values({
        sessionId: s.sessionId,
        userId: b,
        inviteId: invite.tokenId,
        consentVersion: "together-v1",
      })
      .returning();
    await withActors([a, b], (tx) => revokePair(tx, a, b, "friend_removed"));
    await expect(
      repo.requestJoin(b, key(), {
        inviteToken: invite.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ code: "INVITE_EXPIRED" });
    const cReq = await repo.requestJoin(c, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    expect(cReq.status).toBe("approved");
    expect(
      (await db.select().from(schema.togetherJoinRequests)).find(
        (r) => r.id === bReq.id,
      )?.status,
    ).toBe("rejected");
    expect((await repo.listRequests(a, s.sessionId)).data).toEqual([]);
  });
});

describe("exercise retention and recording precision", () => {
  it("rejects third-party private exercises before promotion and shares the host's own with an admitted guest (PER-60)", async () => {
    const privateId = key();
    await db.insert(schema.exercises).values({
      id: privateId,
      name: "Private",
      createdBy: c,
      isPublic: false,
    });
    const p = plan();
    p.exercises[0].exerciseId = privateId;
    await expect(create({ exercises: [] }, p)).rejects.toMatchObject({
      status: 400,
    });
    await db
      .update(schema.exercises)
      .set({ createdBy: a })
      .where(eq(schema.exercises.id, privateId));
    const s = await create({ exercises: [] }, p);
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const req = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    await repo.decide(a, s.sessionId, req.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    const guest = (await repo.snapshot(b, s.sessionId)).participants.find(
      (p) => p.userId === b,
    );
    expect(guest?.exerciseCatalog[privateId]?.name).toBe("Private");
  });
  it("recovers a deleted personal exercise from its frozen definition and records bounded max set values", async () => {
    const privateId = key();
    await db.insert(schema.exercises).values({
      id: privateId,
      name: "My custom lift",
      createdBy: a,
      isPublic: false,
    });
    const p = plan();
    p.exercises[0].exerciseId = privateId;
    const s = await create({ exercises: [] }, p);
    await run(
      a,
      s.sessionId,
      cmd(a, p.exercises[0].planExerciseId, 0, {
        type: "upsertSet",
        planExerciseId: p.exercises[0].planExerciseId,
        set: { ...set(9999.99), reps: 10000 },
      }),
    );
    await db.delete(schema.exercises).where(eq(schema.exercises.id, privateId));
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 });
    await repo.processJob(s.sessionId, a);
    const [record] = await db.select().from(schema.sessionExercises);
    expect(record.exerciseId).not.toBe(privateId);
    const [copy] = await db
      .select()
      .from(schema.exercises)
      .where(eq(schema.exercises.id, record.exerciseId));
    expect(copy).toMatchObject({
      createdBy: a,
      isPublic: false,
      name: "My custom lift",
      clientRequestId: `together-recovery:${privateId}`,
    });
    expect(
      (await db.select().from(schema.personalRecords)).map((r) =>
        Number(r.value),
      ),
    ).toContain(99999900);
    const { exerciseDefinitions } = (
      await db.select().from(schema.togetherParticipants)
    )[0];
    expect(exerciseDefinitions[privateId].recordingExerciseId).toBe(copy.id);
  });
  it("clones authorized foreign custom sources before recording so later creator purge cannot erase another athlete sets", async () => {
    const privateId = key();
    await db.insert(schema.exercises).values({
      id: privateId,
      name: "Coach lift",
      createdBy: c,
      isPublic: false,
    });
    const [workout] = await db
      .insert(schema.workouts)
      .values({ name: "Assigned", createdBy: c })
      .returning();
    await db
      .insert(schema.workoutExercises)
      .values({ workoutId: workout.id, exerciseId: privateId, sortOrder: 0 });
    await db.insert(schema.workoutAssignments).values({
      workoutId: workout.id,
      clientId: a,
      trainerId: c,
      assignedDate: "2026-09-21",
    });
    const p = plan();
    p.exercises[0].exerciseId = privateId;
    const s = await create({ exercises: [] }, p);
    await run(a, s.sessionId, cmd(a, p.exercises[0].planExerciseId));
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 });
    await repo.processJob(s.sessionId, a);
    const [saved] = await db.select().from(schema.sessionExercises);
    expect(saved.exerciseId).not.toBe(privateId);
    await db.delete(schema.profiles).where(eq(schema.profiles.id, c));
    expect(await db.select().from(schema.exerciseSets)).toHaveLength(1);
    expect(await db.select().from(schema.sessionExercises)).toHaveLength(1);
    expect(
      (await db.select().from(schema.exercises)).some(
        (e) => e.id === saved.exerciseId && e.createdBy === a,
      ),
    ).toBe(true);
  });
  it("canonicalizes self command target in durable replay and emits a durable join-request wakeup", async () => {
    const s = await create();
    const command = {
      ...cmd(a, s.plan.exercises[0].planExerciseId),
      target: { kind: "execution" as const },
    };
    await run(a, s.sessionId, command);
    const replay = await repo.events(a, s.sessionId, 0);
    expect(replay.data[0].event).toMatchObject({
      actorId: a,
      target: { kind: "execution", athleteId: a },
    });
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const request = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    expect((await repo.listPendingEvents()).at(-1)?.event).toEqual({
      type: "join_requested",
    });
    await withActors([a, b], (tx) => revokePair(tx, a, b, "block"));
    await expect(
      repo.decide(a, s.sessionId, request.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(
      repo.requestJoin(b, key(), {
        inviteToken: invite.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ code: "INVITE_EXPIRED" });
    expect(
      (
        await repo.requestJoin(c, key(), {
          inviteToken: invite.token,
          consentVersion: "together-v1",
          consentAccepted: true,
        })
      ).status,
    ).toBe("pending");
  });
});

describe("host custom exercises shared with admitted partners (PER-60)", () => {
  const consent = {
    consentVersion: "together-v1" as const,
    consentAccepted: true as const,
  };
  async function custom(createdBy: string, name: string) {
    const id = key();
    await db
      .insert(schema.exercises)
      .values({ id, name, createdBy, isPublic: false, category: "strength" });
    return id;
  }
  /** A session whose plan is a system lift and the host's own custom lift. */
  async function hosted() {
    const hostLift = await custom(a, "Host lift");
    const p = plan();
    p.exercises.push({
      planExerciseId: key(),
      exerciseId: hostLift,
      order: 1,
      targetSets: 2,
    });
    return { ...(await create({ exercises: [] }, p)), hostLift };
  }
  const catalog = async (viewer: string, id: string, of: string) =>
    (await repo.snapshot(viewer, id)).participants.find((p) => p.userId === of)
      ?.exerciseCatalog;
  it("admits a guest by approval and a partner by code, each seeing the host's custom exercise by name", async () => {
    const s = await hosted();
    // Substituted while the host was alone, before anyone joined.
    const hostSub = await custom(a, "Host swap");
    await run(
      a,
      s.sessionId,
      cmd(a, s.plan.exercises[0].planExerciseId, 0, {
        type: "substitute",
        planExerciseId: s.plan.exercises[0].planExerciseId,
        exerciseId: hostSub,
      }),
    );
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const req = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      ...consent,
    });
    await repo.decide(a, s.sessionId, req.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    expect((await catalog(b, s.sessionId, b))?.[s.hostLift]).toEqual({
      name: "Host lift",
      category: "strength",
      primaryMuscles: [],
    });
    // The host's substitute is named through the host's own row.
    expect((await catalog(b, s.sessionId, a))?.[hostSub]?.name).toBe(
      "Host swap",
    );
    // A partner admitted straight in by the session code.
    await db.insert(schema.friendships).values([
      { userId: a, friendId: c, status: "accepted", initiatedBy: a },
      { userId: b, friendId: c, status: "accepted", initiatedBy: b },
    ]);
    expect(
      await repo.requestJoin(c, key(), { code: s.code!, ...consent }),
    ).toMatchObject({ status: "approved" });
    expect((await catalog(c, s.sessionId, c))?.[s.hostLift]?.name).toBe(
      "Host lift",
    );
    // A guest's own custom substitute is shared the same way.
    const guestSub = await custom(b, "Guest swap");
    await run(
      b,
      s.sessionId,
      cmd(b, s.plan.exercises[1].planExerciseId, 0, {
        type: "substitute",
        planExerciseId: s.plan.exercises[1].planExerciseId,
        exerciseId: guestSub,
      }),
    );
    expect((await catalog(a, s.sessionId, b))?.[guestSub]?.name).toBe(
      "Guest swap",
    );
    // A plan change adding another of the host's lifts reaches every member.
    const added = await custom(a, "Host finisher");
    await run(a, s.sessionId, {
      commandId: key(),
      target: { kind: "plan" },
      expectedVersion: (await repo.snapshot(a, s.sessionId)).planVersion,
      operation: {
        type: "replacePlan",
        plan: {
          ...s.plan,
          exercises: [
            ...s.plan.exercises,
            {
              planExerciseId: key(),
              exerciseId: added,
              order: 2,
              targetSets: 1,
            },
          ],
        },
      },
    });
    for (const viewer of [b, c])
      expect((await catalog(viewer, s.sessionId, viewer))?.[added]?.name).toBe(
        "Host finisher",
      );
  });
  it("saves the guest's sets on a private copy carrying the host exercise's full details", async () => {
    const s = await hosted();
    const muscle = key(),
      secondary = key(),
      equipment = key();
    await db
      .update(schema.exercises)
      .set({
        description: "A hinge",
        instructions: "Brace, then pull",
        category: "olympic",
        difficultyLevel: "advanced",
        primaryMuscles: [muscle],
        secondaryMuscles: [secondary],
        equipmentRequired: [equipment],
        videoUrl: "https://example.com/lift.mp4",
        thumbnailUrl: "https://example.com/lift.jpg",
        clientRequestId: "host-own-key",
      })
      .where(eq(schema.exercises.id, s.hostLift));
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const req = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      ...consent,
    });
    await repo.decide(a, s.sessionId, req.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    await run(b, s.sessionId, cmd(b, s.plan.exercises[1].planExerciseId));
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
    // The host edits the exercise after the guest was admitted: the copy is
    // what the guest was allowed to see then, not the later edit.
    await db
      .update(schema.exercises)
      .set({
        name: "Renamed later",
        description: "Edited later",
        videoUrl: "https://example.com/later.mp4",
      })
      .where(eq(schema.exercises.id, s.hostLift));
    await repo.processJob(s.sessionId, b);
    const [recorded] = await db.select().from(schema.sessionExercises);
    expect(recorded.exerciseId).not.toBe(s.hostLift);
    const [copy] = await db
      .select()
      .from(schema.exercises)
      .where(eq(schema.exercises.id, recorded.exerciseId));
    expect(copy).toMatchObject({
      createdBy: b,
      isPublic: false,
      clientRequestId: `together-recovery:${s.hostLift}`,
      name: "Host lift",
      description: "A hinge",
      instructions: "Brace, then pull",
      category: "olympic",
      difficultyLevel: "advanced",
      primaryMuscles: [muscle],
      secondaryMuscles: [secondary],
      equipmentRequired: [equipment],
      videoUrl: "https://example.com/lift.mp4",
      thumbnailUrl: "https://example.com/lift.jpg",
    });
  });
  it("shows a user who is not admitted no more than the consent card", async () => {
    const s = await hosted();
    const preview = await repo.preview(c, { code: s.code! });
    // The consent card carries a name, sets and reps per row, as before.
    for (const row of preview.plan)
      expect(Object.keys(row).sort()).toEqual(["name", "reps", "sets"]);
    expect(JSON.stringify(preview)).not.toContain(s.hostLift);
    expect(JSON.stringify(preview)).not.toContain("strength");
    const pending = await repo.requestJoin(c, key(), {
      code: s.code!,
      ...consent,
    });
    expect(pending.status).toBe("pending");
    await expect(repo.snapshot(c, s.sessionId)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      JSON.stringify(await repo.joinStatus(c, pending.requestId)),
    ).not.toContain(s.hostLift);
    await repo.decide(a, s.sessionId, pending.requestId, key(), {
      decision: "reject",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    await expect(repo.snapshot(c, s.sessionId)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      (await db.select().from(schema.togetherParticipants)).map(
        (p) => p.userId,
      ),
    ).toEqual([a]);
  });
  it("gives an admitted guest no use of the host's exercise outside the session", async () => {
    const s = await hosted();
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const req = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      ...consent,
    });
    await repo.decide(a, s.sessionId, req.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    const library = new ExerciseRepository();
    expect(await library.getById(s.hostLift, b)).toBeNull();
    expect(await library.findUnreadableExerciseIds(b, [s.hostLift])).toEqual([
      s.hostLift,
    ]);
    // The guest cannot swap it into their own work in the session either.
    await expect(
      run(
        b,
        s.sessionId,
        cmd(b, s.plan.exercises[0].planExerciseId, 0, {
          type: "substitute",
          planExerciseId: s.plan.exercises[0].planExerciseId,
          exerciseId: s.hostLift,
        }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_SCHEMA" });
    // Nor plan a session of their own with it once they have left.
    await repo.discard(b, s.sessionId, key());
    const own = plan();
    own.exercises[0].exerciseId = s.hostLift;
    await expect(
      repo.create(b, key(), {
        clientDraftId: key(),
        plan: own,
        ownExecution: { exercises: [] },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCHEMA" });
  });
  it("still refuses plan exercises the host does not own unless every member can see them", async () => {
    // Someone else's private lift can't be planned at all.
    const stranger = await custom(c, "Stranger lift");
    const p = plan();
    p.exercises[0].exerciseId = stranger;
    await expect(create({ exercises: [] }, p)).rejects.toMatchObject({
      code: "INVALID_SCHEMA",
    });
    // A lift the host sees only through a coach's assignment is not the
    // host's to share: a guest who can't see it is still refused.
    const [workout] = await db
      .insert(schema.workouts)
      .values({ name: "Assigned", createdBy: c })
      .returning();
    await db
      .insert(schema.workoutExercises)
      .values({ workoutId: workout.id, exerciseId: stranger, sortOrder: 0 });
    await db.insert(schema.workoutAssignments).values({
      workoutId: workout.id,
      clientId: a,
      trainerId: c,
      assignedDate: "2026-09-21",
    });
    const s = await create({ exercises: [] }, p);
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const req = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      ...consent,
    });
    await expect(
      repo.decide(a, s.sessionId, req.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCHEMA" });
    // Nor can the host plan a guest's private lift into a live session.
    await repo.discard(a, s.sessionId, key());
    const paired = await pair();
    const guestLift = await custom(b, "Guest lift");
    await expect(
      run(a, paired.sessionId, {
        commandId: key(),
        target: { kind: "plan" },
        expectedVersion: (await repo.snapshot(a, paired.sessionId)).planVersion,
        operation: {
          type: "replacePlan",
          plan: {
            ...paired.plan,
            exercises: [
              ...paired.plan.exercises,
              {
                planExerciseId: key(),
                exerciseId: guestLift,
                order: 1,
                targetSets: 1,
              },
            ],
          },
        },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCHEMA" });
  });
});
describe("serialized first-write identity races", () => {
  it("serializes first set against underlying shared plan replacement", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    const replacement = {
      ...s.plan,
      exercises: [{ ...s.plan.exercises[0], exerciseId: otherExercise }],
    };
    const outcomes = await Promise.allSettled([
      run(b, s.sessionId, cmd(b, pid)),
      run(a, s.sessionId, {
        commandId: key(),
        target: { kind: "plan" },
        expectedVersion: 1,
        operation: { type: "replacePlan", plan: replacement },
      }),
    ]);
    expect(outcomes[0].status).toBe("fulfilled");
    const snapshot = await repo.snapshot(a, s.sessionId);
    expect(
      (await repo.snapshot(b, s.sessionId)).participants.find(
        (p) => p.userId === b,
      )?.execution!.exercises[0].everAcknowledged,
    ).toBe(true);
    if (outcomes[1].status === "rejected")
      expect(snapshot.plan.exercises[0].exerciseId).toBe(exercise);
    else expect(snapshot.plan.exercises[0].exerciseId).toBe(otherExercise);
    await expect(
      run(a, s.sessionId, {
        commandId: key(),
        target: { kind: "plan" },
        expectedVersion: snapshot.planVersion,
        operation: { type: "replacePlan", plan: { ...s.plan, exercises: [] } },
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
  it("first-set and substitution compete on the same personal revision and preserve committed identity", async () => {
    const s = await create();
    const pid = s.plan.exercises[0].planExerciseId;
    const outcomes = await Promise.allSettled([
      run(a, s.sessionId, cmd(a, pid)),
      run(
        a,
        s.sessionId,
        cmd(a, pid, 0, {
          type: "substitute",
          planExerciseId: pid,
          exerciseId: otherExercise,
        }),
      ),
    ]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "VERSION_CONFLICT" },
    });
    const snapshot = await repo.snapshot(a, s.sessionId);
    expect(snapshot.participants[0].ownRevision).toBe(1);
  });
});

describe("four-person admission", () => {
  const consent = {
    consentVersion: "together-v1" as const,
    consentAccepted: true as const,
  };
  async function extraUser() {
    const id = key();
    await db.insert(schema.profiles).values({ id, fullName: "Guest" });
    await db.insert(schema.userSubscriptions).values({
      userId: id,
      tierName: "premium",
      paymentStatus: "active" as never,
      startsAt: new Date(0),
    });
    return id;
  }
  async function join(id: string, userId: string) {
    const invite = await repo.invite(a, id, key(), { expiresInMinutes: 15 });
    return repo.requestJoin(userId, key(), {
      inviteToken: invite.token,
      ...consent,
    });
  }
  async function approve(id: string, requestId: string) {
    return repo.decide(a, id, requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, id)).revision,
    });
  }
  it("admits four with separate single-use invites and refuses a fifth at approval and request", async () => {
    const s = await pair();
    const d = await extraUser(),
      e = await extraUser();
    const third = await join(s.sessionId, c);
    expect(third.status).toBe("pending");
    await approve(s.sessionId, third.requestId);
    await repo.visibility(a, s.sessionId, key(), {
      audience: "nearby",
      placeId: "geoapify:place",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    expect(
      (
        await repo.discovery(e, {
          audience: "nearby",
          placeId: "geoapify:place",
        })
      ).data[0].occupancy,
    ).toBe(3);
    const fifth = await repo.requestJoin(e, key(), {
      sessionId: s.sessionId,
      ...consent,
    });
    const fourth = await join(s.sessionId, d);
    expect(
      (await approve(s.sessionId, fourth.requestId)).participants,
    ).toHaveLength(4);
    expect(
      (
        await repo.discovery(e, {
          audience: "nearby",
          placeId: "geoapify:place",
        })
      ).data,
    ).toEqual([]);
    await expect(approve(s.sessionId, fifth.requestId)).rejects.toMatchObject({
      code: "SESSION_FULL",
    });
    await expect(join(s.sessionId, e)).rejects.toMatchObject({
      code: "SESSION_FULL",
    });
  });
  it("auto-admits accepted friends only after consent and preserves invite consumption on replay", async () => {
    const s = await create();
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(1);
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const body = { inviteToken: invite.token, ...consent },
      k = key();
    const result = await repo.requestJoin(b, k, body);
    expect(result.status).toBe("approved");
    expect(await repo.requestJoin(b, k, body)).toEqual(result);
    expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(2);
    await expect(repo.requestJoin(c, key(), body)).rejects.toMatchObject({
      code: "INVITE_EXPIRED",
    });
    expect(
      (await db.select().from(schema.togetherReceipts)).some((r) =>
        JSON.stringify(r).includes('"participants"'),
      ),
    ).toBe(false);
  });
  it.each([false, true])(
    "revokes roster-scoped logging grants when a guest joins (friend=%s)",
    async (friend) => {
      const s = await pair();
      const grant = await repo.delegation(b, s.sessionId, key(), {
        allowPartnerLogging: true,
      });
      if (friend)
        await db.insert(schema.friendships).values({
          userId: a,
          friendId: c,
          status: "accepted",
          initiatedBy: a,
        });
      const request = await join(s.sessionId, c);
      if (!friend) await approve(s.sessionId, request.requestId);
      const snapshot = await repo.snapshot(c, s.sessionId);
      const owner = snapshot.participants.find((p) => p.userId === b)!;
      expect(owner.allowPartnerLogging).toBe(false);
      expect(owner.delegationGeneration).toBe(grant.generation + 1);
      const delegated = {
        ...cmd(b, s.plan.exercises[0].planExerciseId),
        delegationGeneration: grant.generation,
      };
      await expect(run(c, s.sessionId, delegated)).rejects.toMatchObject({
        code: "DELEGATION_REVOKED",
      });
      await expect(
        run(c, s.sessionId, {
          ...delegated,
          delegationGeneration: owner.delegationGeneration,
        }),
      ).rejects.toMatchObject({ code: "DELEGATION_REVOKED" });
      await expect(run(a, s.sessionId, delegated)).rejects.toMatchObject({
        code: "DELEGATION_REVOKED",
      });
      await repo.numbersConsent(b, s.sessionId, key(), {
        expectedVersion: 0,
        recipientIds: [a],
      });
      const renewed = await repo.delegation(b, s.sessionId, key(), {
        allowPartnerLogging: true,
      });
      await expect(run(a, s.sessionId, delegated)).rejects.toMatchObject({
        code: "DELEGATION_REVOKED",
      });
      await run(a, s.sessionId, {
        ...delegated,
        delegationGeneration: renewed.generation,
      });
      expect(
        (await repo.snapshot(b, s.sessionId)).participants.find(
          (p) => p.userId === b,
        )!.execution!.exercises[0].sets,
      ).toHaveLength(1);
    },
  );
  it("uses the newly consented invitation when a pending guest becomes a friend", async () => {
    const s = await create();
    const pending = await join(s.sessionId, b);
    expect(pending.status).toBe("pending");
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, status: "accepted", initiatedBy: a });
    const approved = await join(s.sessionId, b);
    expect(approved).toEqual({
      requestId: pending.requestId,
      sessionId: s.sessionId,
      status: "approved",
    });
    expect((await repo.snapshot(b, s.sessionId)).participants).toHaveLength(2);
    const invites = await db.select().from(schema.togetherInvites);
    expect(invites.filter((i) => i.revoked && !i.consumed)).toHaveLength(1);
    expect(invites.filter((i) => !i.revoked && i.consumed)).toHaveLength(1);
  });
  it.each([false, true])(
    "refuses a blocked guest pair before admission (reverse=%s)",
    async (reverse) => {
      const s = await pair();
      const pending = await join(s.sessionId, c);
      await db
        .insert(schema.socialBlocks)
        .values({ actorId: reverse ? c : b, subjectId: reverse ? b : c });
      await expect(
        approve(s.sessionId, pending.requestId),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await db
        .insert(schema.friendships)
        .values({ userId: a, friendId: c, status: "accepted", initiatedBy: a });
      await expect(join(s.sessionId, c)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await repo.visibility(a, s.sessionId, key(), {
        audience: "friends",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      });
      expect((await repo.discovery(c, { audience: "friends" })).data).toEqual(
        [],
      );
      expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(
        2,
      );
    },
  );
});

describe("explicit group closure", () => {
  async function group() {
    const s = await pair(),
      d = key();
    await db.insert(schema.profiles).values({ id: d, fullName: "D" });
    await db.insert(schema.userSubscriptions).values({
      userId: d,
      tierName: "premium",
      paymentStatus: "active" as never,
      startsAt: new Date(0),
    });
    for (const userId of [c, d]) {
      const invite = await repo.invite(a, s.sessionId, key(), {
        expiresInMinutes: 15,
      });
      const request = await repo.requestJoin(userId, key(), {
        inviteToken: invite.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      });
      await repo.decide(a, s.sessionId, request.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      });
    }
    return { ...s, d };
  }
  async function closeBody(sessionId: string, mode: "finish_all" | "save_own") {
    const snapshot = await repo.snapshot(a, sessionId);
    return {
      mode,
      expectedRevision: snapshot.revision,
      expectedOwnRevision: snapshot.completion.ownRevision,
    };
  }
  it("finish-all freezes four separate acknowledged executions, leaves empties without histories and retries once", async () => {
    const s = await group(),
      pid = s.plan.exercises[0].planExerciseId;
    for (const user of [a, b]) await run(user, s.sessionId, cmd(user, pid));
    await run(
      c,
      s.sessionId,
      cmd(c, pid, 0, {
        type: "upsertSet",
        planExerciseId: pid,
        set: { ...set(), completed: false },
      }),
    );
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const k = key(),
      body = await closeBody(s.sessionId, "finish_all");
    const result = await repo.close(a, s.sessionId, k, body);
    expect(result).toMatchObject({
      status: "pending",
      sharingActive: false,
      recoveryMayBePending: true,
      acknowledgedStateOnly: true,
      ownRevision: 1,
    });
    expect(await repo.close(a, s.sessionId, k, body)).toEqual(result);
    const members = await db.select().from(schema.togetherParticipants);
    expect(members.filter((p) => p.status === "finalizing")).toHaveLength(2);
    expect(members.filter((p) => p.status === "finished_empty")).toHaveLength(
      2,
    );
    expect(
      members.every(
        (p) => !p.allowPartnerLogging && p.frozenPlan?.name === s.plan.name,
      ),
    ).toBe(true);
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(2);
    expect(
      (await db.select().from(schema.togetherEvents)).filter(
        (e) => (e.event as { type: string }).type === "session_closed",
      ),
    ).toHaveLength(1);
    expect(
      (await db.select().from(schema.togetherInvites)).find(
        (i) => i.id === invite.tokenId,
      )?.revoked,
    ).toBe(true);
    await expect(run(b, s.sessionId, cmd(b, pid, 1))).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    for (const user of [a, b]) await repo.processJob(s.sessionId, user);
    const histories = await db.select().from(schema.workoutSessions);
    expect(histories).toHaveLength(2);
    expect(new Set(histories.map((h) => h.userId))).toEqual(new Set([a, b]));
    expect((await repo.close(a, s.sessionId, k, body)).historyId).toBeTruthy();
    for (const user of [a, b, c, s.d]) {
      const snapshot = await repo.snapshot(user, s.sessionId);
      expect(snapshot.participants.map((p) => p.userId)).toEqual([user]);
      expect(snapshot.completion.recoveryMayBePending).toBe(true);
    }
  });
  it("save-own closes invitations, pending requests and peer access while guests continue private execution", async () => {
    const s = await pair(),
      pid = s.plan.exercises[0].planExerciseId;
    await run(a, s.sessionId, cmd(a, pid));
    const grant = await repo.delegation(b, s.sessionId, key(), {
      allowPartnerLogging: true,
    });
    const ticket = await repo.ticket(b, s.sessionId, key());
    await repo.consumeTicket(ticket.ticket, "guest-connection");
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    await repo.requestJoin(c, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    await repo.close(
      a,
      s.sessionId,
      key(),
      await closeBody(s.sessionId, "save_own"),
    );
    expect(
      (await db.select().from(schema.togetherJoinRequests)).every(
        (r) => r.status !== "pending",
      ),
    ).toBe(true);
    expect(
      (await db.select().from(schema.togetherConnections))[0].revoked,
    ).toBe(true);
    expect((await repo.active(b)).data).toContainEqual({
      sessionId: s.sessionId,
      status: "active",
    });
    const before = await repo.snapshot(b, s.sessionId);
    expect(before.continuation).toBe("solo");
    expect(before.sharingActive).toBe(false);
    await run(b, s.sessionId, cmd(b, pid));
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.map((p) => p.userId),
    ).toEqual([a]);
    await expect(
      repo.command(b, s.sessionId, key(), {
        ...cmd(a, pid),
        delegationGeneration: grant.generation,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      repo.command(b, s.sessionId, key(), {
        commandId: key(),
        expectedVersion: 1,
        target: { kind: "plan" },
        operation: { type: "replacePlan", plan: s.plan },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      repo.requestJoin(c, key(), {
        inviteToken: invite.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(
      await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 }),
    ).toMatchObject({ status: "pending" });
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(2);
  });
  it("rejects stale revisions and nonhosts without completing anyone, and serializes competing host closes", async () => {
    const s = await pair(),
      body = await closeBody(s.sessionId, "finish_all");
    await expect(repo.close(b, s.sessionId, key(), body)).rejects.toMatchObject(
      { code: "FORBIDDEN" },
    );
    await expect(
      repo.close(a, s.sessionId, key(), { ...body, expectedOwnRevision: 10 }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await expect(
      repo.close(a, s.sessionId, key(), { ...body, expectedRevision: 0 }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    expect(
      (await db.select().from(schema.togetherParticipants)).every(
        (p) => p.status === "active",
      ),
    ).toBe(true);
    const results = await Promise.allSettled([
      repo.close(a, s.sessionId, key(), body),
      repo.close(a, s.sessionId, key(), { ...body, mode: "save_own" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "INVALID_STATE" },
    });
    expect(
      (await db.select().from(schema.togetherEvents)).filter(
        (e) => (e.event as { type: string }).type === "session_closed",
      ),
    ).toHaveLength(1);
  });
  it("preserves an already-saved guest result when the host finishes the group", async () => {
    const s = await pair(),
      pid = s.plan.exercises[0].planExerciseId;
    await run(b, s.sessionId, cmd(b, pid));
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
    await repo.processJob(s.sessionId, b);
    const saved = (await repo.snapshot(b, s.sessionId)).completion.historyId;
    await repo.close(
      a,
      s.sessionId,
      key(),
      await closeBody(s.sessionId, "finish_all"),
    );
    expect((await repo.snapshot(b, s.sessionId)).completion.historyId).toBe(
      saved,
    );
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(1);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(1);
  });
  it.each([false, true])(
    "legacy host finish ends sharing but does not finish guests (leave=%s)",
    async (leave) => {
      const s = await pair();
      await repo.finish(
        a,
        s.sessionId,
        key(),
        { expectedOwnRevision: 0 },
        leave,
      );
      const guest = await repo.snapshot(b, s.sessionId);
      expect(guest).toMatchObject({
        state: "closed",
        sharingActive: false,
        continuation: "solo",
      });
      expect(guest.participants).toHaveLength(1);
      expect(guest.participants[0].status).toBe("active");
      await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    },
  );
  it("cannot finalize someone else's private recovery after sharing authority is lost", async () => {
    const s = await pair();
    await db.insert(schema.socialBlocks).values({ actorId: b, subjectId: a });
    const body = await closeBody(s.sessionId, "finish_all");
    await expect(repo.close(a, s.sessionId, key(), body)).rejects.toMatchObject(
      { code: "FORBIDDEN" },
    );
    await repo.close(a, s.sessionId, key(), { ...body, mode: "save_own" });
    expect((await repo.snapshot(b, s.sessionId)).continuation).toBe("solo");
  });
});

// Real historical rows exercise the authorized projection; no repository reads are mocked.
describe("recipient-scoped previous values", () => {
  const previousDate = new Date("2025-01-01T12:00:00.000Z");
  async function history(
    owner = a,
    exerciseId = exercise,
    options: {
      weight?: string | null;
      reps?: number | null;
      setNumber?: number;
      completedAt?: Date | null;
      startedAt?: Date | null;
      status?: "completed" | "cancelled" | "in_progress";
      substituted?: boolean;
      id?: string;
    } = {},
  ) {
    const sessionId = options.id ?? key(),
      rowId = key();
    await db.insert(schema.workoutSessions).values({
      id: sessionId,
      userId: owner,
      status: options.status ?? "completed",
      name: "Private history title",
      userNotes: "Never disclose",
      trainerFeedback: "Private feedback",
      completedAt:
        options.completedAt === undefined ? previousDate : options.completedAt,
      startedAt:
        options.startedAt === undefined ? previousDate : options.startedAt,
    });
    await db.insert(schema.sessionExercises).values({
      id: rowId,
      sessionId,
      exerciseId,
      sortOrder: 0,
      isSubstituted: options.substituted ?? false,
      notes: "Private exercise notes",
    });
    await db.insert(schema.exerciseSets).values({
      sessionExerciseId: rowId,
      setNumber: options.setNumber ?? 1,
      weightKg: options.weight === undefined ? "60.25" : options.weight,
      reps: options.reps === undefined ? 8 : options.reps,
      isCompleted: true,
      isPersonalRecord: true,
      rpe: 9,
    });
  }
  async function grant(
    id: string,
    recipientIds = [b],
    expectedVersion = 0,
    owner = a,
    k = key(),
  ) {
    return repo.previousConsent(owner, id, k, {
      expectedVersion,
      recipientIds,
    });
  }
  async function joinC(id: string) {
    const invite = await repo.invite(a, id, key(), { expiresInMinutes: 15 });
    const request = await repo.requestJoin(c, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    await repo.decide(a, id, request.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, id)).revision,
    });
  }
  it("is private by default despite friendship, joining and delegated logging", async () => {
    const s = await pair();
    await history();
    await db
      .insert(schema.friendships)
      .values({ userId: a, friendId: b, initiatedBy: a, status: "accepted" });
    await repo.delegation(a, s.sessionId, key(), { allowPartnerLogging: true });
    await expect(repo.previousValues(b, s.sessionId, a)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const snapshot = await repo.snapshot(b, s.sessionId);
    expect(snapshot.participants.find((p) => p.userId === a)).toMatchObject({
      previousValuesAvailable: false,
    });
    expect(
      snapshot.participants.find((p) => p.userId === a),
    ).not.toHaveProperty("previousConsent");
    expect(
      snapshot.participants.find((p) => p.userId === b)?.previousConsent,
    ).toEqual({ version: 0, recipientIds: [] });
    expect((await repo.previousValues(a, s.sessionId, a)).values).toEqual([
      {
        exerciseId: exercise,
        setNumber: 1,
        weightKg: 60.25,
        reps: 8,
        recordedAt: previousDate.toISOString(),
      },
    ]);
  });
  it("exposes only the chosen owner's projection, with no durable or broadcast history", async () => {
    const s = await pair();
    await history();
    await history(b, exercise, { weight: "100" });
    expect(await grant(s.sessionId)).toEqual({
      sessionId: s.sessionId,
      ownerId: a,
      version: 1,
      recipientIds: [b],
    });
    const values = await repo.previousValues(b, s.sessionId, a);
    expect(values).toMatchObject({
      sessionId: s.sessionId,
      ownerId: a,
      consentVersion: 1,
      ownRevision: 0,
      planVersion: 1,
      values: [{ weightKg: 60.25, reps: 8 }],
    });
    await expect(repo.previousValues(a, s.sessionId, b)).rejects.toMatchObject({
      status: 403,
    });
    const snapshot = await repo.snapshot(b, s.sessionId);
    expect(
      snapshot.participants.find((p) => p.userId === a)
        ?.previousValuesAvailable,
    ).toBe(true);
    expect(
      snapshot.participants.find((p) => p.userId === a)?.allowPartnerLogging,
    ).toBe(false);
    const evs = await db.select().from(schema.togetherEvents);
    expect(
      evs.find(
        (e) =>
          (e.event as { type: string }).type === "previous_consent_changed",
      )?.event,
    ).toEqual({ type: "previous_consent_changed", userId: a, version: 1 });
    const receipts = await db.select().from(schema.togetherReceipts);
    expect(
      receipts.find((r) => r.route.startsWith("previous-consent:"))?.result,
    ).toEqual({ version: 1 });
    const serialized = JSON.stringify([snapshot, evs, receipts]);
    expect(serialized).not.toContain("60.25");
    expect(serialized).not.toContain("Never disclose");
  });
  it("does not grant new participants or another session access; grants remain owner-specific", async () => {
    const s = await pair();
    await history();
    await grant(s.sessionId);
    await joinC(s.sessionId);
    await expect(repo.previousValues(c, s.sessionId, a)).rejects.toMatchObject({
      status: 403,
    });
    await expect(repo.previousValues(a, key(), a)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      repo.previousValues(key(), s.sessionId, a),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      repo.previousValues(a, s.sessionId, key()),
    ).rejects.toMatchObject({ status: 404 });
    expect((await repo.previousValues(b, s.sessionId, a)).values).toHaveLength(
      1,
    );
    await grant(s.sessionId, [c], 1);
    await expect(repo.previousValues(b, s.sessionId, a)).rejects.toMatchObject({
      status: 403,
    });
    expect((await repo.previousValues(c, s.sessionId, a)).values).toHaveLength(
      1,
    );
    await grant(s.sessionId, [], 2);
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 0 });
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 });
    await repo.finish(c, s.sessionId, key(), { expectedOwnRevision: 0 });
    const next = await pair();
    await expect(
      repo.previousValues(b, next.sessionId, a),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("revokes with CAS and sanitizes old successful retries instead of restoring consent", async () => {
    const s = await pair(),
      k = key();
    await history();
    await grant(s.sessionId, [b], 0, a, k);
    await grant(s.sessionId, [], 1);
    expect(await grant(s.sessionId, [b], 0, a, k)).toMatchObject({
      version: 2,
      recipientIds: [],
    });
    await expect(grant(s.sessionId, [b], 0)).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
      currentRevision: 2,
    });
    await expect(grant(s.sessionId, [], 0, a, k)).rejects.toMatchObject({
      code: "IDEMPOTENCY_MISMATCH",
    });
    await expect(repo.previousValues(b, s.sessionId, a)).rejects.toMatchObject({
      status: 403,
    });
    await grant(s.sessionId, [b], 2);
    expect(await grant(s.sessionId, [b], 0, a, k)).toMatchObject({
      version: 3,
      recipientIds: [b],
    });
    expect(
      (await db.select().from(schema.togetherEvents)).filter(
        (e) =>
          (e.event as { type: string }).type === "previous_consent_changed",
      ),
    ).toHaveLength(3);
  });
  it("rejects invalid, self, duplicate, excessive and unknown recipients without mutations", async () => {
    const s = await pair();
    for (const recipientIds of [
      [a],
      [b, b],
      [b, c, key(), key()],
      [c],
      [key()],
    ])
      await expect(grant(s.sessionId, recipientIds)).rejects.toMatchObject({
        code: "INVALID_PREVIOUS_CONSENT",
      });
    for (const expectedVersion of [-1, 0.1, Number.NaN])
      await expect(
        grant(s.sessionId, [b], expectedVersion),
      ).rejects.toMatchObject({ status: 400 });
    await expect(grant(s.sessionId, [], 0, c)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === a,
      )?.previousConsent?.version,
    ).toBe(0);
  });
  it.each([
    "owner_finish",
    "reader_finish",
    "leave",
    "close",
    "expiry",
    "block",
    "paid_loss",
  ])(
    "stops subsequent reads and grant retries after %s while retaining owner history and revocation",
    async (reason) => {
      const s = await pair(),
        k = key();
      await history();
      await grant(s.sessionId, [b], 0, a, k);
      if (reason === "owner_finish")
        await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 0 });
      if (reason === "reader_finish")
        await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 });
      if (reason === "leave")
        await repo.finish(
          b,
          s.sessionId,
          key(),
          { expectedOwnRevision: 0 },
          true,
        );
      if (reason === "close")
        await repo.close(a, s.sessionId, key(), {
          expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
          expectedOwnRevision: 0,
          mode: "save_own",
        });
      if (reason === "expiry")
        await db
          .update(schema.togetherSessions)
          .set({ expiresAt: new Date(0) });
      if (reason === "block")
        await withActors([a, b], (tx) => revokePair(tx, a, b, "block"));
      if (reason === "paid_loss")
        await db
          .delete(schema.userSubscriptions)
          .where(eq(schema.userSubscriptions.userId, a));
      await expect(
        repo.previousValues(b, s.sessionId, a),
      ).rejects.toMatchObject({ status: 403 });
      const revokedVersion = reason === "leave" ? 2 : 1;
      expect(await grant(s.sessionId, [b], 0, a, k)).toMatchObject({
        version: revokedVersion,
        recipientIds: [],
      });
      await expect(
        grant(s.sessionId, [b], revokedVersion),
      ).rejects.toMatchObject({
        status: ["reader_finish", "leave"].includes(reason) ? 400 : 403,
      });
      expect(
        (await repo.previousValues(a, s.sessionId, a)).values,
      ).toHaveLength(1);
      expect(await grant(s.sessionId, [], revokedVersion)).toMatchObject({
        version: revokedVersion + 1,
        recipientIds: [],
      });
      const own = (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === a,
      );
      expect(own?.previousConsent).toEqual({
        version: revokedVersion + 1,
        recipientIds: [],
      });
    },
  );
  it("revokes a finished nonhost's grant independently of live session sharing and logging authority", async () => {
    const s = await pair();
    await history(b);
    await grant(s.sessionId, [a], 0, b);
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 });
    expect((await repo.snapshot(a, s.sessionId)).sharingActive).toBe(true);
    await expect(repo.previousValues(a, s.sessionId, b)).rejects.toMatchObject({
      status: 403,
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === b,
      )?.previousValuesAvailable,
    ).toBe(false);
    expect(await grant(s.sessionId, [], 1, b)).toMatchObject({
      version: 2,
      recipientIds: [],
    });
    await expect(grant(s.sessionId, [a], 2, b)).rejects.toMatchObject({
      status: 403,
    });
  });
  it("does not revoke explicit in-session consent merely because friendship is removed", async () => {
    const s = await pair();
    await history();
    await grant(s.sessionId);
    await withActors([a, b], (tx) => revokePair(tx, a, b, "friend_removed"));
    expect((await repo.previousValues(b, s.sessionId, a)).values).toHaveLength(
      1,
    );
  });
  it("filters owner, relevance, status, substituted rows, missing numbers, bounds and post-start results", async () => {
    const s = await pair();
    await grant(s.sessionId);
    await history(a, exercise, {
      weight: "20",
      completedAt: new Date("2024-01-01"),
    });
    await history(a, exercise, { weight: "30" });
    await history(a, exercise, {
      weight: "40",
      completedAt: null,
      startedAt: new Date("2025-06-01"),
    });
    await history(a, exercise, {
      weight: "999",
      completedAt: null,
      startedAt: null,
    });
    await history(a, exercise, {
      weight: "999",
      completedAt: new Date(Date.now() + 100000),
    });
    await history(a, exercise, { weight: "999", substituted: true });
    await history(a, exercise, { weight: "999", status: "cancelled" });
    await history(a, exercise, { weight: "999", status: "in_progress" });
    await history(a, exercise, { weight: null });
    await history(a, exercise, { reps: null });
    await history(a, exercise, { setNumber: 0 });
    await history(a, exercise, { setNumber: 101 });
    await history(a, exercise, { setNumber: 100 });
    await history(a, otherExercise);
    await history(b, exercise, { weight: "999" });
    const values = (await repo.previousValues(b, s.sessionId, a)).values;
    expect(values).toEqual([
      {
        exerciseId: exercise,
        setNumber: 1,
        weightKg: 40,
        reps: 8,
        recordedAt: new Date("2025-06-01").toISOString(),
      },
      {
        exerciseId: exercise,
        setNumber: 100,
        weightKg: 60.25,
        reps: 8,
        recordedAt: previousDate.toISOString(),
      },
    ]);
  });
  it("uses deterministic ties and strictly excludes records at the current session start", async () => {
    const s = await pair();
    await grant(s.sessionId);
    const session = (await db.select().from(schema.togetherSessions))[0];
    await history(a, exercise, {
      id: "00000000-0000-4000-8000-000000000001",
      weight: "10",
    });
    await history(a, exercise, {
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      weight: "20",
    });
    await history(a, exercise, {
      completedAt: session.createdAt,
      weight: "999",
    });
    expect(
      (await repo.previousValues(b, s.sessionId, a)).values[0].weightKg,
    ).toBe(20);
  });
  it("selects effective substitutes, excludes skipped exercises and respects private frozen continuation", async () => {
    const s = await pair(),
      pid = s.plan.exercises[0].planExerciseId;
    await history();
    await history(a, otherExercise, { weight: "22" });
    await grant(s.sessionId);
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 0, {
        type: "substitute",
        planExerciseId: pid,
        exerciseId: otherExercise,
      }),
    );
    expect((await repo.previousValues(b, s.sessionId, a)).values).toMatchObject(
      [{ exerciseId: otherExercise, weightKg: 22 }],
    );
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 1, { type: "skip", planExerciseId: pid, skipped: true }),
    );
    expect((await repo.previousValues(b, s.sessionId, a)).values).toEqual([]);
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 2, { type: "skip", planExerciseId: pid, skipped: false }),
    );
    await run(
      a,
      s.sessionId,
      cmd(a, pid, 3, {
        type: "substitute",
        planExerciseId: pid,
        exerciseId: null,
      }),
    );
    expect(
      (await repo.previousValues(b, s.sessionId, a)).values[0].exerciseId,
    ).toBe(exercise);
    await repo.close(a, s.sessionId, key(), {
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      expectedOwnRevision: 4,
      mode: "save_own",
    });
    await history(b, exercise, { weight: "75" });
    // A later change to shared plan storage must not alter the private frozen plan.
    await db
      .update(schema.togetherSessions)
      .set({ plan: { name: "Changed", exercises: [] } });
    expect(
      (await repo.previousValues(b, s.sessionId, b)).values[0].weightKg,
    ).toBe(75);
    await expect(repo.previousValues(a, s.sessionId, b)).rejects.toMatchObject({
      status: 403,
    });
  });
  it("migration defaults to no consent, is rerunnable/reversible and preserves server-only access", async () => {
    const filename = "20261001133310_together_previous_consent.sql";
    const migrationText = readFileSync(
      new URL(
        `../../../../../../supabase/migrations/${filename}`,
        import.meta.url,
      ),
      "utf8",
    );
    const rollback = readFileSync(
      new URL(
        `../../../../../../supabase/rollbacks/${filename}`,
        import.meta.url,
      ),
      "utf8",
    );
    const s = await pair();
    await grant(s.sessionId);
    await pg.exec(migrationText);
    await pg.exec(migrationText);
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === a,
      )?.previousConsent?.version,
    ).toBe(1);
    for (const role of ["anon", "authenticated"]) {
      expect(
        (
          await pg.query<{ ok: boolean }>(
            "select has_table_privilege($1,'together_participants','SELECT') as ok",
            [role],
          )
        ).rows[0].ok,
      ).toBe(false);
      await pg.exec(`SET ROLE ${role}`);
      try {
        await expect(
          pg.query("SELECT previous_recipient_ids FROM together_participants"),
        ).rejects.toThrow(/permission denied/);
      } finally {
        await pg.exec("RESET ROLE");
      }
    }
    await pg.exec(rollback);
    await pg.exec(rollback);
    await pg.exec(migrationText);
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === a,
      )?.previousConsent,
    ).toEqual({ version: 0, recipientIds: [] });
    expect(
      (
        await pg.query<{ ok: boolean }>(
          "select relrowsecurity as ok from pg_class where relname='together_participants'",
        )
      ).rows[0].ok,
    ).toBe(true);
  });
});

describe("independent current numeric consent", () => {
  it("admission, PREV and delegation never disclose numeric snapshots or event replay", async () => {
    const s = await pair();
    const pid = s.plan.exercises[0].planExerciseId;
    const grant = await repo.delegation(b, s.sessionId, key(), {
      allowPartnerLogging: true,
    });
    await repo.previousConsent(b, s.sessionId, key(), {
      expectedVersion: 0,
      recipientIds: [a],
    });
    await run(b, s.sessionId, cmd(b, pid));
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === b,
      )?.execution,
    ).toBeNull();
    const delegated = {
      ...cmd(b, pid, 1),
      delegationGeneration: grant.generation,
    };
    await expect(run(a, s.sessionId, delegated)).rejects.toMatchObject({
      code: "DELEGATION_REVOKED",
    });
    expect(
      JSON.stringify((await repo.events(a, s.sessionId, 0)).data),
    ).not.toContain('"weightKg"');
    await repo.numbersConsent(b, s.sessionId, key(), {
      expectedVersion: 0,
      recipientIds: [a],
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === b,
      )?.execution?.exercises[0].sets,
    ).toHaveLength(1);
    await run(a, s.sessionId, delegated);
    await repo.numbersConsent(b, s.sessionId, key(), {
      expectedVersion: 1,
      recipientIds: [],
    });
    expect(
      (await repo.snapshot(a, s.sessionId)).participants.find(
        (p) => p.userId === b,
      )?.execution,
    ).toBeNull();
    expect(
      JSON.stringify((await repo.events(a, s.sessionId, 0)).data),
    ).not.toContain('"weightKg"');
    expect(
      (await repo.snapshot(b, s.sessionId)).participants.find(
        (p) => p.userId === b,
      )?.execution?.exercises[0].sets,
    ).toHaveLength(2);
    await expect(
      repo.numbersConsent(b, s.sessionId, key(), {
        expectedVersion: 1,
        recipientIds: [a],
      }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });
  it("reads and cancels only the requesting account's pending admission", async () => {
    const s = await create();
    const invitation = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const request = await repo.requestJoin(b, key(), {
      inviteToken: invitation.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    expect(await repo.joinStatus(b, request.requestId)).toMatchObject({
      sessionId: s.sessionId,
      status: "pending",
    });
    await expect(repo.joinStatus(c, request.requestId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const mutation = key();
    await repo.cancelJoin(b, request.requestId, mutation);
    await repo.cancelJoin(b, request.requestId, mutation);
    // A new HTTP key still confirms the already-cancelled state. It must not
    // report ALREADY_ADMITTED merely because no pending row needed updating.
    expect(await repo.cancelJoin(b, request.requestId, key())).toEqual({
      cancelled: true,
    });
    expect(await repo.joinStatus(b, request.requestId)).toMatchObject({
      status: "rejected",
    });
  });
  it.each(["cancel", "approve"] as const)(
    "keeps cancellation and admission mutually exclusive when %s starts first",
    async (first) => {
      const s = await create();
      const invitation = await repo.invite(a, s.sessionId, key(), {
        expiresInMinutes: 15,
      });
      const request = await repo.requestJoin(b, key(), {
        inviteToken: invitation.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      });
      const revision = (await repo.snapshot(a, s.sessionId)).revision;
      const cancel = () => repo.cancelJoin(b, request.requestId, key());
      const approve = () =>
        repo.decide(a, s.sessionId, request.requestId, key(), {
          decision: "approve",
          expectedRevision: revision,
        });
      const results = await Promise.allSettled(
        first === "cancel" ? [cancel(), approve()] : [approve(), cancel()],
      );
      const cancellation = results[first === "cancel" ? 0 : 1];
      const approval = results[first === "approve" ? 0 : 1];
      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      const current = await repo.joinStatus(b, request.requestId);
      const members = (await repo.snapshot(a, s.sessionId)).participants;
      if (cancellation.status === "fulfilled") {
        expect(cancellation.value).toEqual({ cancelled: true });
        expect(current.status).toBe("rejected");
        expect(members.some((member) => member.userId === b)).toBe(false);
        expect(approval).toMatchObject({
          status: "rejected",
          reason: { code: "INVALID_STATE" },
        });
      } else {
        expect(current.status).toBe("approved");
        expect(members.some((member) => member.userId === b)).toBe(true);
        expect(cancellation.reason).toMatchObject({ code: "ALREADY_ADMITTED" });
      }
    },
  );
});

describe("roster removal preserves independent own continuation", () => {
  it("retains private empty completion time for later reviewed own work without shared activity", async () => {
    const s = await pair();
    await repo.removeParticipant(a, s.sessionId, b, key(), {
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    const revision = (await repo.snapshot(a, s.sessionId)).revision;
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 });
    const [job] = await db
      .select()
      .from(schema.togetherJobs)
      .where(eq(schema.togetherJobs.userId, b));
    expect(job).toMatchObject({ status: "saved", effectsDone: true });
    expect(await db.select().from(schema.workoutSessions)).toEqual([]);
    const completedAt = job.completedAt;
    await new TogetherCompletionRepository().reviewCloud(
      b,
      s.sessionId,
      key(),
      {
        expectedOwnRevision: 0,
        execution: {
          exercises: [
            {
              planExerciseId: s.plan.exercises[0].planExerciseId,
              skipped: false,
              sets: [{ setId: key(), reps: 8, weightKg: 40, completed: true }],
            },
          ],
        },
      },
    );
    const [history] = await db
      .select()
      .from(schema.workoutSessions)
      .where(eq(schema.workoutSessions.userId, b));
    expect(history.completedAt?.toISOString()).toBe(completedAt.toISOString());
    expect(await repo.events(a, s.sessionId, revision)).toEqual({
      data: [],
      revision,
    });
  });
  it("removes only the selected guest, purges grants and keeps remaining peers sharing", async () => {
    const s = await pair();
    const invitation = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const pending = await repo.requestJoin(c, key(), {
      inviteToken: invitation.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    await repo.decide(a, s.sessionId, pending.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    const pid = s.plan.exercises[0].planExerciseId;
    await run(b, s.sessionId, cmd(b, pid));
    await repo.numbersConsent(b, s.sessionId, key(), {
      expectedVersion: 0,
      recipientIds: [a, c],
    });
    await expect(
      repo.removeParticipant(b, s.sessionId, c, key(), {
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const revision = (await repo.snapshot(a, s.sessionId)).revision;
    await expect(
      repo.removeParticipant(a, s.sessionId, b, key(), {
        expectedRevision: revision - 1,
      }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    const mutation = key();
    await repo.removeParticipant(a, s.sessionId, b, mutation, {
      expectedRevision: revision,
    });
    await repo.removeParticipant(a, s.sessionId, b, mutation, {
      expectedRevision: revision,
    });
    const remaining = await repo.snapshot(a, s.sessionId);
    expect(remaining.sharingActive).toBe(true);
    expect(new Set(remaining.participants.map((p) => p.userId))).toEqual(
      new Set([a, c]),
    );
    expect(
      remaining.participants.find((p) => p.userId === a)?.numbersConsent
        ?.recipientIds,
    ).toEqual([]);
    const own = await repo.snapshot(b, s.sessionId);
    expect(own.sharingActive).toBe(false);
    expect(own.participants.map((p) => p.userId)).toEqual([b]);
    expect(own.participants[0].status).toBe("active");
    expect(own.participants[0].execution!.exercises[0].sets).toHaveLength(1);
    await expect(repo.events(b, s.sessionId, 0)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(repo.ticket(b, s.sessionId, key())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const privateRevision = (await repo.snapshot(a, s.sessionId)).revision;
    for (const event of await repo.listPendingEvents())
      await repo.acknowledgeEvent(event.sessionId, event.revision);
    const ticket = await repo.ticket(a, s.sessionId, key());
    await repo.consumeTicket(ticket.ticket, "remaining-host");
    await run(b, s.sessionId, cmd(b, pid, 1));
    await repo.numbersConsent(b, s.sessionId, key(), {
      expectedVersion: own.participants[0].numbersConsent!.version,
      recipientIds: [],
    });
    await repo.previousConsent(b, s.sessionId, key(), {
      expectedVersion: own.participants[0].previousConsent!.version,
      recipientIds: [],
    });
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 2 });
    const socket = { hint: vi.fn(), disconnect: vi.fn() };
    await drainTogether({ repository: repo, socket });
    expect(socket.hint).not.toHaveBeenCalled();
    const eventsResponse = await togetherRoutes.handle(
      new Request(
        `http://localhost/together/sessions/${s.sessionId}/events?afterRevision=${privateRevision}`,
        { headers: { authorization: `Bearer ${a}` } },
      ),
    );
    expect(eventsResponse.status).toBe(200);
    expect(await eventsResponse.json()).toEqual({
      data: [],
      revision: privateRevision,
    });
    expect(await repo.events(a, s.sessionId, privateRevision)).toEqual({
      data: [],
      revision: privateRevision,
    });
    const response = await togetherRoutes.handle(
      new Request(`http://localhost/together/sessions/${s.sessionId}`, {
        headers: { authorization: `Bearer ${b}` },
      }),
    );
    expect(response.status).toBe(200);
    const recovered = (
      (await response.json()) as {
        data: Awaited<ReturnType<TogetherRepository["snapshot"]>>;
      }
    ).data;
    expect(
      recovered.participants.map((member: { userId: string }) => member.userId),
    ).toEqual([b]);
    expect(recovered.participants[0].status).toBe("saved");
    expect(recovered.participants[0].execution!.exercises[0].sets).toHaveLength(
      2,
    );
    expect(recovered.completion.historyId).toBeTruthy();
    expect((await repo.snapshot(a, s.sessionId)).sharingActive).toBe(true);
    await expect(
      repo.requestJoin(b, key(), {
        inviteToken: invitation.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      }),
    ).rejects.toBeDefined();
  });
  it("deliberate guest leave finishes only their own result while peers continue", async () => {
    const s = await pair();
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 }, true);
    expect((await repo.snapshot(a, s.sessionId)).sharingActive).toBe(true);
    expect((await repo.snapshot(b, s.sessionId)).participants[0].status).toBe(
      "finished_empty",
    );
  });
  it("versions and announces finished guest leave once, rejecting pre-leave consent updates", async () => {
    const s = await pair();
    await repo.numbersConsent(a, s.sessionId, key(), {
      expectedVersion: 0,
      recipientIds: [b],
    });
    await repo.previousConsent(a, s.sessionId, key(), {
      expectedVersion: 0,
      recipientIds: [b],
    });
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 });
    const before = (await repo.snapshot(a, s.sessionId)).revision;
    const leaveKey = key();
    await repo.finish(
      b,
      s.sessionId,
      leaveKey,
      { expectedOwnRevision: 0 },
      true,
    );
    const after = await repo.snapshot(a, s.sessionId);
    expect(after.participants[0].numbersConsent).toEqual({
      version: 2,
      recipientIds: [],
    });
    expect(after.participants[0].previousConsent).toEqual({
      version: 2,
      recipientIds: [],
    });
    expect((await repo.events(a, s.sessionId, before)).data).toEqual([
      { revision: before + 1, event: { type: "membership_changed" } },
    ]);
    await expect(
      repo.numbersConsent(a, s.sessionId, key(), {
        expectedVersion: 1,
        recipientIds: [],
      }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await expect(
      repo.previousConsent(a, s.sessionId, key(), {
        expectedVersion: 1,
        recipientIds: [],
      }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await repo.finish(
      b,
      s.sessionId,
      leaveKey,
      { expectedOwnRevision: 0 },
      true,
    );
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 0 }, true);
    expect(await repo.snapshot(a, s.sessionId)).toEqual(after);
  });
});

describe("cloud personal start and durable admission recovery", () => {
  it("retains an old workout start without backdating shared session creation", async () => {
    const p = plan();
    const startedAt = "2020-01-01T09:00:00.000Z";
    const now = Date.now();
    const created = await repo.create(a, key(), {
      clientDraftId: key(),
      startedAt,
      plan: p,
      ownExecution: { exercises: [] },
    });
    const [stored] = await db
      .select()
      .from(schema.togetherSessions)
      .where(eq(schema.togetherSessions.id, created.sessionId));
    expect(stored.createdAt.getTime()).toBeGreaterThanOrEqual(now);
    await run(a, created.sessionId, cmd(a, p.exercises[0].planExerciseId));
    await repo.finish(a, created.sessionId, key(), { expectedOwnRevision: 1 });
    await repo.processJob(created.sessionId, a);
    const [history] = await db
      .select()
      .from(schema.workoutSessions)
      .where(eq(schema.workoutSessions.userId, a));
    expect(history.startedAt?.toISOString()).toBe(startedAt);
  });
  it("records an existing guest workout from its original start independently of the host", async () => {
    const s = await create();
    const startedAt = new Date(Date.now() - 600_000).toISOString();
    const invitation = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const request = await repo.requestJoin(b, key(), {
      inviteToken: invitation.token,
      consentVersion: "together-v1",
      consentAccepted: true,
      startedAt,
    });
    await repo.decide(a, s.sessionId, request.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
    await repo.processJob(s.sessionId, b);
    const [history] = await db
      .select()
      .from(schema.workoutSessions)
      .where(eq(schema.workoutSessions.userId, b));
    expect(history.startedAt?.toISOString()).toBe(startedAt);
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 0 });
    expect(await repo.joinStatus(b, request.requestId)).toMatchObject({
      status: "approved",
    });
    await expect(
      repo.cancelJoin(b, request.requestId, key()),
    ).rejects.toMatchObject({ code: "ALREADY_ADMITTED" });
  });
  it("refuses future personal starts before creating any join request", async () => {
    const s = await create();
    await expect(
      repo.requestJoin(b, key(), {
        sessionId: s.sessionId,
        consentVersion: "together-v1",
        consentAccepted: true,
        startedAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCHEMA" });
    expect(await db.select().from(schema.togetherJoinRequests)).toEqual([]);
  });
  it("starts a session from a phone whose clock runs a little ahead, recorded as starting now", async () => {
    // Android phones a few seconds fast got "could not be shared in its
    // current format" (INVALID_SCHEMA) on every Online start.
    const p = plan();
    const before = Date.now();
    const created = await repo.create(a, key(), {
      clientDraftId: key(),
      startedAt: new Date(before + 30_000).toISOString(),
      plan: p,
      ownExecution: { exercises: [] },
    });
    const [host] = await db
      .select()
      .from(schema.togetherParticipants)
      .where(eq(schema.togetherParticipants.sessionId, created.sessionId));
    expect(host.originalStartedAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(host.originalStartedAt!.getTime()).toBeLessThanOrEqual(Date.now());
    await expect(
      repo.create(b, key(), {
        clientDraftId: key(),
        startedAt: new Date(Date.now() + 10 * 60_000).toISOString(),
        plan: plan(),
        ownExecution: { exercises: [] },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCHEMA" });
  });
  it("admits a guest whose phone clock runs a little ahead", async () => {
    const s = await create();
    const invitation = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const request = await repo.requestJoin(b, key(), {
      inviteToken: invitation.token,
      consentVersion: "together-v1",
      consentAccepted: true,
      startedAt: new Date(Date.now() + 30_000).toISOString(),
    });
    const [stored] = await db
      .select()
      .from(schema.togetherJoinRequests)
      .where(eq(schema.togetherJoinRequests.id, request.requestId));
    expect(stored.originalStartedAt!.getTime()).toBeLessThanOrEqual(Date.now());
  });
});

describe("four concurrent seats after removal", () => {
  it("refills a removed seat once, keeps the removed own workout private and excludes it from finish-all", async () => {
    const fresh = async () => {
      const user = key();
      await db
        .insert(schema.profiles)
        .values({ id: user, fullName: "New athlete" });
      await db.insert(schema.userSubscriptions).values({
        userId: user,
        tierName: "premium",
        paymentStatus: "active" as never,
        startsAt: new Date(0),
      });
      return user;
    };
    const request = async (id: string, user: string) => {
      const invite = await repo.invite(a, id, key(), { expiresInMinutes: 15 });
      return repo.requestJoin(user, key(), {
        inviteToken: invite.token,
        consentVersion: "together-v1",
        consentAccepted: true,
      });
    };
    const admit = async (id: string, user: string) => {
      const r = await request(id, user);
      await repo.decide(a, id, r.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, id)).revision,
      });
    };
    const s = await pair();
    const d = await fresh(),
      e = await fresh(),
      f = await fresh();
    await admit(s.sessionId, c);
    await admit(s.sessionId, d);
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await repo.removeParticipant(a, s.sessionId, b, key(), {
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
    });
    await withActors([b, c], (tx) => revokePair(tx, b, c, "block"));
    expect((await repo.snapshot(a, s.sessionId)).sharingActive).toBe(true);
    const pendingE = await request(s.sessionId, e),
      pendingF = await request(s.sessionId, f);
    const revision = (await repo.snapshot(a, s.sessionId)).revision;
    const outcomes = await Promise.allSettled(
      [pendingE, pendingF].map((r) =>
        repo.decide(a, s.sessionId, r.requestId, key(), {
          decision: "approve",
          expectedRevision: revision,
        }),
      ),
    );
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await repo.snapshot(a, s.sessionId)).participants).toHaveLength(4);
    const g = await fresh();
    await expect(request(s.sessionId, g)).rejects.toMatchObject({
      code: "SESSION_FULL",
    });
    await expect(request(s.sessionId, b)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const removed = await repo.snapshot(b, s.sessionId);
    expect(removed.participants).toHaveLength(1);
    expect(removed.participants[0].execution!.exercises[0].sets).toHaveLength(
      1,
    );
    await repo.close(a, s.sessionId, key(), {
      mode: "finish_all",
      expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      expectedOwnRevision: 0,
    });
    expect((await repo.snapshot(b, s.sessionId)).participants[0].status).toBe(
      "active",
    );
  });
});

it.each([a, b])(
  "stop sharing keeps %s unfinished with no history and allows further own logging",
  async (actor) => {
    const s = await pair();
    await run(
      actor,
      s.sessionId,
      cmd(actor, s.plan.exercises[0].planExerciseId),
    );
    const path = `/together/sessions/${s.sessionId}/stop-sharing`;
    expect((await http(path, null, "POST", {})).status).toBe(401);
    expect((await http(path, c, "POST", {})).status).toBe(404);
    const token = key();
    expect((await http(path, actor, "POST", {}, token)).status).toBe(200);
    expect((await http(path, actor, "POST", {}, token)).status).toBe(200);
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(0);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    const own = await repo.snapshot(actor, s.sessionId);
    expect(own.completion.status).toBe("active");
    expect(own.sharingActive).toBe(false);
    await run(
      actor,
      s.sessionId,
      cmd(actor, s.plan.exercises[0].planExerciseId, 1),
    );
    const after = await repo.snapshot(actor, s.sessionId);
    expect(
      after.participants.find((p) => p.userId === actor)?.execution
        ?.exercises[0].sets,
    ).toHaveLength(2);
    const peer = await repo.snapshot(actor === a ? b : a, s.sessionId);
    expect(peer.completion.status).toBe("active");
    expect(peer.sharingActive).toBe(actor === b);
  },
);

describe("an ended Online session no longer locks the host out (PER-248)", () => {
  const start = (actor = a) =>
    http("/together/sessions", actor, "POST", {
      clientDraftId: key(),
      plan: plan(),
      ownExecution: { exercises: [] },
    });
  const member = async (sessionId: string, userId: string) =>
    (
      await db
        .select()
        .from(schema.togetherParticipants)
        .where(eq(schema.togetherParticipants.sessionId, sessionId))
    ).find((p) => p.userId === userId)!;
  const session = async (id: string) =>
    (
      await db
        .select()
        .from(schema.togetherSessions)
        .where(eq(schema.togetherSessions.id, id))
    )[0];
  it("the host ends the session from End and can start a new one", async () => {
    const s = await pair();
    const close = await http(
      `/together/sessions/${s.sessionId}/close`,
      a,
      "POST",
      {
        mode: "save_own",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
        expectedOwnRevision: 0,
      },
    );
    expect(close.status).toBe(200);
    const next = await start();
    expect(next.status).toBe(200);
    // The guest's private continuation is theirs alone, untouched.
    expect((await member(s.sessionId, b)).status).toBe("active");
  });
  it("a host who stopped sharing and never finished is finished as empty, then starts again", async () => {
    const s = await pair();
    expect(
      (
        await http(
          `/together/sessions/${s.sessionId}/stop-sharing`,
          a,
          "POST",
          {},
        )
      ).status,
    ).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("active");
    const next = await start();
    expect(next.status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("finished_empty");
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(0);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    // Healing the host never finishes another athlete's membership.
    expect((await member(s.sessionId, b)).status).toBe("active");
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
  });
  it("a stuck membership from before the fix keeps its completed sets: they are recorded", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    // The production shape: the session closed, the host's row left active.
    await db
      .update(schema.togetherSessions)
      .set({ state: "closed", collaborationRevoked: true })
      .where(eq(schema.togetherSessions.id, s.sessionId));
    const next = await start();
    expect(next.status).toBe(200);
    const jobs = await db.select().from(schema.togetherJobs);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ sessionId: s.sessionId, userId: a });
    expect((await member(s.sessionId, a)).status).toBe("saved");
    const history = await db.select().from(schema.workoutSessions);
    expect(history).toHaveLength(1);
    expect(history[0].userId).toBe(a);
    expect(await db.select().from(schema.exerciseSets)).toHaveLength(1);
  });
  it("a recording that cannot be saved refuses as pending and leaves the private workout as it was", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await repo.stopSharing(a, s.sessionId, key());
    vi.spyOn(
      TogetherRepository.prototype as unknown as {
        recordIn: () => Promise<void>;
      },
      "recordIn",
    ).mockRejectedValueOnce(new Error("down"));
    const refused = await start();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "RESULT_PENDING" },
    });
    // The finish rolled back with the refused start: still private, sets kept.
    const kept = await member(s.sessionId, a);
    expect(kept.status).toBe("active");
    expect(kept.execution.exercises[0].sets).toHaveLength(1);
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(0);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    expect(await db.select().from(schema.togetherSessions)).toHaveLength(1);
    expect((await start()).status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("saved");
    expect(await db.select().from(schema.exerciseSets)).toHaveLength(1);
  });
  it("an expired session releases its host and closes once nobody is left in it", async () => {
    const s = await create();
    await db
      .update(schema.togetherSessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.togetherSessions.id, s.sessionId));
    const next = await start();
    expect(next.status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("finished_empty");
    expect((await session(s.sessionId)).state).toBe("closed");
  });
  it("an expired session another athlete is still in stays open for them", async () => {
    const s = await pair();
    await db
      .update(schema.togetherSessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.togetherSessions.id, s.sessionId));
    expect((await start()).status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("finished_empty");
    expect((await session(s.sessionId)).state).toBe("active");
    expect((await member(s.sessionId, b)).status).toBe("active");
  });
  it("a genuinely live session still refuses a second one, changing nothing", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    const next = await start();
    expect(next.status).toBe(409);
    expect(await next.json()).toMatchObject({
      error: { code: "ACTIVE_SESSION_EXISTS" },
    });
    expect((await member(s.sessionId, a)).status).toBe("active");
    expect((await session(s.sessionId)).state).toBe("active");
    expect(await db.select().from(schema.togetherSessions)).toHaveLength(1);
  });
  it("a guest who finished while the host trains on has the recording saved, then starts", async () => {
    const s = await pair();
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
    expect((await member(s.sessionId, b)).status).toBe("finalizing");
    expect((await session(s.sessionId)).state).toBe("active");
    // Before the worker runs: recorded in-request, then the start goes ahead.
    expect((await start(b)).status).toBe(200);
    expect((await member(s.sessionId, b)).status).toBe("saved");
    expect(await db.select().from(schema.exerciseSets)).toHaveLength(1);
    expect((await member(s.sessionId, a)).status).toBe("active");
    expect((await session(s.sessionId)).state).toBe("active");
  });
  it("a finished guest whose recording fails gets RESULT_PENDING, the job kept for the worker", async () => {
    const s = await pair();
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await repo.finish(b, s.sessionId, key(), { expectedOwnRevision: 1 });
    vi.spyOn(
      TogetherRepository.prototype as unknown as {
        recordIn: () => Promise<void>;
      },
      "recordIn",
    ).mockRejectedValueOnce(new Error("down"));
    const refused = await start(b);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "RESULT_PENDING" },
    });
    expect((await member(s.sessionId, b)).status).toBe("finalizing");
    const [job] = await db.select().from(schema.togetherJobs);
    expect(job.status).not.toBe("saved");
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    await repo.processJob(s.sessionId, b);
    expect((await member(s.sessionId, b)).status).toBe("saved");
    expect((await start(b)).status).toBe(200);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(1);
  });
  it("a finished workout still being recorded in an ended session is saved, then the start goes ahead", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await repo.finish(a, s.sessionId, key(), { expectedOwnRevision: 1 });
    expect((await member(s.sessionId, a)).status).toBe("finalizing");
    expect((await session(s.sessionId)).state).toBe("closed");
    expect((await start()).status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("saved");
    const history = await db.select().from(schema.workoutSessions);
    expect(history).toHaveLength(1);
    expect(await db.select().from(schema.exerciseSets)).toHaveLength(1);
  });
  /**
   * Inspector lead on #689: a refused start or join must not end a private
   * workout. b trains on privately in a's closed session with one set logged.
   */
  async function privateLeftover() {
    const s = await pair();
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await repo.stopSharing(a, s.sessionId, key());
    return s;
  }
  async function expectUntouched(sessionId: string) {
    const row = await member(sessionId, b);
    expect(row.status).toBe("active");
    expect(row.execution.exercises[0].sets).toHaveLength(1);
    expect(row.execution.exercises[0].sets[0].completed).toBe(true);
    expect(await db.select().from(schema.togetherJobs)).toHaveLength(0);
    expect(await db.select().from(schema.workoutSessions)).toHaveLength(0);
    return row;
  }
  /** The private workout still carries on: the next set is accepted. */
  async function stillLogs(sessionId: string) {
    const row = await expectUntouched(sessionId);
    await run(
      b,
      sessionId,
      cmd(b, row.execution.exercises[0].planExerciseId, 1),
    );
  }
  async function hostedByC() {
    const other = await repo.create(c, key(), {
      clientDraftId: key(),
      plan: plan(),
      ownExecution: { exercises: [] },
    });
    const invite = await repo.invite(c, other.sessionId, key(), {
      expiresInMinutes: 15,
    });
    return { sessionId: other.sessionId, invite };
  }
  const joinBody = (token: string) => ({
    inviteToken: token,
    consentVersion: "together-v1" as const,
    consentAccepted: true as const,
  });
  it("a refused start leaves the private workout and its sets alone", async () => {
    const s = await privateLeftover();
    // Paywall.
    await db
      .delete(schema.userSubscriptions)
      .where(eq(schema.userSubscriptions.userId, b));
    const unpaid = await start(b);
    expect(await unpaid.json()).toMatchObject({
      error: { code: "PAID_REQUIRED" },
    });
    await expectUntouched(s.sessionId);
    await db.insert(schema.userSubscriptions).values({
      userId: b,
      tierName: "premium",
      paymentStatus: "active" as never,
      startsAt: new Date(0),
    });
    // A plan the server refuses.
    const invalid = await http("/together/sessions", b, "POST", {
      clientDraftId: key(),
      plan: {
        name: "Session",
        exercises: [
          {
            planExerciseId: key(),
            exerciseId: randomUUID(),
            order: 0,
            targetSets: 3,
          },
        ],
      },
      ownExecution: { exercises: [] },
    });
    expect(invalid.status).toBeGreaterThanOrEqual(400);
    expect(invalid.status).toBeLessThan(500);
    await expectUntouched(s.sessionId);
    // The rate limit.
    await db
      .insert(schema.togetherRateLimits)
      .values({
        actorId: b,
        bucket: "together-http",
        windowStart: new Date(),
        attempts: 120,
      })
      .onConflictDoUpdate({
        target: [
          schema.togetherRateLimits.actorId,
          schema.togetherRateLimits.bucket,
        ],
        set: { windowStart: new Date(), attempts: 120 },
      });
    expect((await start(b)).status).toBe(429);
    await stillLogs(s.sessionId);
  });
  it("a refused join (full, paywall, invalid invite, rate limit) leaves the private workout alone", async () => {
    const s = await privateLeftover();
    const other = await hostedByC();
    // Full: three more athletes already in c's session.
    const extra = [randomUUID(), randomUUID(), randomUUID()];
    await db
      .insert(schema.profiles)
      .values(extra.map((id) => ({ id, fullName: "X" })));
    await db.insert(schema.userSubscriptions).values(
      extra.map((userId) => ({
        userId,
        tierName: "premium",
        paymentStatus: "active" as never,
        startsAt: new Date(0),
      })),
    );
    await db.insert(schema.togetherParticipants).values(
      extra.map((userId) => ({
        sessionId: other.sessionId,
        userId,
        execution: { exercises: [] },
        exerciseDefinitions: {},
        consentVersion: "together-v1",
      })),
    );
    await expect(
      repo.requestJoin(b, key(), joinBody(other.invite.token)),
    ).rejects.toMatchObject({ code: "SESSION_FULL" });
    await expectUntouched(s.sessionId);
    await db
      .delete(schema.togetherParticipants)
      .where(eq(schema.togetherParticipants.sessionId, other.sessionId));
    await db.insert(schema.togetherParticipants).values({
      sessionId: other.sessionId,
      userId: c,
      execution: { exercises: [] },
      exerciseDefinitions: {},
      consentVersion: "together-v1",
    });
    // Invalid invite.
    await expect(
      repo.requestJoin(b, key(), joinBody("not-a-real-invite")),
    ).rejects.toMatchObject({ status: 404 });
    await expectUntouched(s.sessionId);
    // Paywall.
    await db
      .delete(schema.userSubscriptions)
      .where(eq(schema.userSubscriptions.userId, b));
    await expect(
      repo.requestJoin(b, key(), joinBody(other.invite.token)),
    ).rejects.toMatchObject({ code: "PAID_REQUIRED" });
    await expectUntouched(s.sessionId);
    await db.insert(schema.userSubscriptions).values({
      userId: b,
      tierName: "premium",
      paymentStatus: "active" as never,
      startsAt: new Date(0),
    });
    // Rate limit.
    await db
      .insert(schema.togetherRateLimits)
      .values({
        actorId: b,
        bucket: "join",
        windowStart: new Date(),
        attempts: 1000,
      })
      .onConflictDoUpdate({
        target: [
          schema.togetherRateLimits.actorId,
          schema.togetherRateLimits.bucket,
        ],
        set: { windowStart: new Date(), attempts: 1000 },
      });
    await expect(
      repo.requestJoin(b, key(), joinBody(other.invite.token)),
    ).rejects.toMatchObject({ status: 429 });
    await stillLogs(s.sessionId);
  });
  it("a pending request keeps the private workout; a refused approval too; an accepted one records it", async () => {
    const s = await privateLeftover();
    const other = await hostedByC();
    const request = await repo.requestJoin(
      b,
      key(),
      joinBody(other.invite.token),
    );
    expect(request.status).toBe("pending");
    await expectUntouched(s.sessionId);
    // The invite is revoked before the host approves: refused, nothing ended.
    await repo.revokeInvite(c, other.sessionId, other.invite.tokenId, key());
    await expect(
      repo.decide(c, other.sessionId, request.requestId, key(), {
        decision: "approve",
        expectedRevision: (await repo.snapshot(c, other.sessionId)).revision,
      }),
    ).rejects.toMatchObject({ code: "INVITE_EXPIRED" });
    await stillLogs(s.sessionId);
    // A fresh request, approved: the leftover is recorded, then b is let in.
    const invite = await repo.invite(c, other.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const again = await repo.requestJoin(b, key(), joinBody(invite.token));
    await repo.decide(c, other.sessionId, again.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(c, other.sessionId)).revision,
    });
    expect((await member(s.sessionId, b)).status).toBe("saved");
    expect(await db.select().from(schema.exerciseSets)).toHaveLength(2);
    expect((await member(other.sessionId, b)).status).toBe("active");
  });
  it("a guest still in the host's live session is refused, and their workout untouched", async () => {
    const s = await pair();
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    const refused = await start(b);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "ACTIVE_SESSION_EXISTS" },
    });
    expect((await member(s.sessionId, b)).status).toBe("active");
  });
  it.each(["stopped sharing", "was removed", "lost collaboration"])(
    "a guest who %s can start their own session while the host's stays live; their sets are recorded",
    async (exit) => {
      const s = await pair();
      await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
      if (exit === "stopped sharing")
        await repo.stopSharing(b, s.sessionId, key());
      else if (exit === "was removed")
        await repo.removeParticipant(a, s.sessionId, b, key(), {
          expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
        });
      else
        await db
          .update(schema.togetherSessions)
          .set({ collaborationRevoked: true })
          .where(eq(schema.togetherSessions.id, s.sessionId));
      expect((await session(s.sessionId)).state).toBe("active");
      expect((await start(b)).status).toBe(200);
      expect((await member(s.sessionId, b)).status).toBe("saved");
      expect(await db.select().from(schema.exerciseSets)).toHaveLength(1);
      // The host carries on in their session, untouched and still open.
      expect((await member(s.sessionId, a)).status).toBe("active");
      expect((await session(s.sessionId)).state).toBe("active");
      await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    },
  );
  it("a guest stuck in an ended session can join someone else's", async () => {
    const s = await pair();
    await repo.stopSharing(a, s.sessionId, key());
    // c hosts; b, still active in a's closed session, asks to join.
    const other = await repo.create(c, key(), {
      clientDraftId: key(),
      plan: plan(),
      ownExecution: { exercises: [] },
    });
    const invite = await repo.invite(c, other.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const request = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    await repo.decide(c, other.sessionId, request.requestId, key(), {
      decision: "approve",
      expectedRevision: (await repo.snapshot(c, other.sessionId)).revision,
    });
    expect((await member(s.sessionId, b)).status).toBe("finished_empty");
    expect((await member(other.sessionId, b)).status).toBe("active");
    // a's own membership is a's to settle: still active.
    expect((await member(s.sessionId, a)).status).toBe("active");
  });
});
describe("a same-workout restart after the session ended records its sets once (PER-250)", () => {
  const member = async (sessionId: string, userId: string) =>
    (
      await db
        .select()
        .from(schema.togetherParticipants)
        .where(eq(schema.togetherParticipants.sessionId, sessionId))
    ).find((p) => p.userId === userId)!;
  /** The whole workout so far, as the app carries it into the new session. */
  const restart = (
    actor: string,
    replacesSessionId?: string,
    sets = [set()],
  ) => {
    const p = plan();
    return http("/together/sessions", actor, "POST", {
      clientDraftId: key(),
      plan: p,
      ownExecution: {
        exercises: [
          {
            planExerciseId: p.exercises[0].planExerciseId,
            skipped: false,
            sets,
          },
        ],
      },
      ...(replacesSessionId ? { replacesSessionId } : {}),
    });
  };
  const counts = async () => ({
    jobs: (await db.select().from(schema.togetherJobs)).length,
    history: (await db.select().from(schema.workoutSessions)).length,
    sets: (await db.select().from(schema.exerciseSets)).length,
  });
  /** A logged set, as the command that logged it carries it. */
  const logged = (body: TogetherCommand) =>
    (body.operation as { set: ReturnType<typeof set> }).set;
  it("the old leftover is settled unrecorded and the new session's Finish records the sets once", async () => {
    const s = await create();
    const first = cmd(a, s.plan.exercises[0].planExerciseId);
    await run(a, s.sessionId, first);
    await repo.stopSharing(a, s.sessionId, key());
    // The app carries the set with the identity it already had.
    const next = await restart(a, s.sessionId, [logged(first)]);
    expect(next.status).toBe(200);
    const { data } = (await next.json()) as { data: { sessionId: string } };
    expect((await member(s.sessionId, a)).status).toBe("finished_empty");
    expect(await counts()).toEqual({ jobs: 0, history: 0, sets: 0 });
    await repo.finish(a, data.sessionId, key(), { expectedOwnRevision: 0 });
    await repo.processJob(data.sessionId, a);
    expect(await counts()).toMatchObject({ history: 1, sets: 1 });
  });
  it.each([
    ["a set the server holds that the new session lacks", false],
    ["a set the new session has only as not completed", true],
  ])(
    "%s is recorded with the leftover rather than lost",
    async (_label, uncompleted) => {
      const s = await create();
      const first = cmd(a, s.plan.exercises[0].planExerciseId);
      // A partner-logged or conflicting set the phone never merged.
      const extra = cmd(a, s.plan.exercises[0].planExerciseId, 1);
      await run(a, s.sessionId, first);
      await run(a, s.sessionId, extra);
      await repo.stopSharing(a, s.sessionId, key());
      const carriedSets = uncompleted
        ? [logged(first), { ...logged(extra), completed: false }]
        : [logged(first)];
      expect((await restart(a, s.sessionId, carriedSets)).status).toBe(200);
      expect((await member(s.sessionId, a)).status).toBe("saved");
      expect(await counts()).toEqual({ jobs: 1, history: 1, sets: 2 });
    },
  );
  it("an id that does not match the leftover keeps PER-248: the leftover is recorded", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    await repo.stopSharing(a, s.sessionId, key());
    expect((await restart(a, randomUUID())).status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("saved");
    expect(await counts()).toEqual({ jobs: 1, history: 1, sets: 1 });
  });
  it("no id keeps PER-248, and only the caller's own membership is settled", async () => {
    const s = await pair();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    const bs = cmd(b, s.plan.exercises[0].planExerciseId);
    await run(b, s.sessionId, bs);
    await repo.stopSharing(a, s.sessionId, key());
    // b replaces its own membership: a's is untouched, nothing recorded.
    expect((await restart(b, s.sessionId, [logged(bs)])).status).toBe(200);
    expect((await member(s.sessionId, b)).status).toBe("finished_empty");
    const kept = await member(s.sessionId, a);
    expect(kept.status).toBe("active");
    expect(kept.execution.exercises[0].sets).toHaveLength(1);
    expect(await counts()).toEqual({ jobs: 0, history: 0, sets: 0 });
    // a starts with no id: its leftover is recorded as before.
    expect((await restart(a)).status).toBe(200);
    expect((await member(s.sessionId, a)).status).toBe("saved");
    const history = await db.select().from(schema.workoutSessions);
    expect(history.map((h) => h.userId)).toEqual([a]);
  });
  it("naming someone else's session settles nothing there and records the caller's own leftover", async () => {
    const s = await pair();
    await run(b, s.sessionId, cmd(b, s.plan.exercises[0].planExerciseId));
    await repo.stopSharing(a, s.sessionId, key());
    const mine = await restart(a, s.sessionId, []);
    expect(mine.status).toBe(200);
    const { data } = (await mine.json()) as { data: { sessionId: string } };
    // b names a's new live session, which it is not in.
    expect((await restart(b, data.sessionId)).status).toBe(200);
    expect((await member(data.sessionId, a)).status).toBe("active");
    expect(await member(data.sessionId, b)).toBeUndefined();
    expect((await member(s.sessionId, b)).status).toBe("saved");
    expect(await counts()).toMatchObject({ history: 1, sets: 1 });
  });
  it("a membership still live refuses with ACTIVE_SESSION_EXISTS, changing nothing", async () => {
    const s = await create();
    await run(a, s.sessionId, cmd(a, s.plan.exercises[0].planExerciseId));
    const refused = await restart(a, s.sessionId);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "ACTIVE_SESSION_EXISTS" },
    });
    expect((await member(s.sessionId, a)).status).toBe("active");
    expect(await counts()).toEqual({ jobs: 0, history: 0, sets: 0 });
  });
  it("rejects a malformed replaced session id", async () => {
    const p = plan();
    const bad = await http("/together/sessions", a, "POST", {
      clientDraftId: key(),
      plan: p,
      ownExecution: { exercises: [] },
      replacesSessionId: "not-a-session",
    });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(bad.status).toBeLessThan(500);
  });
});

describe("exercise names in the reader's language (PER-246)", () => {
  const custom = randomUUID();
  const mixed = () => ({
    name: "Session",
    exercises: [exercise, otherExercise, custom].map((exerciseId, order) => ({
      planExerciseId: key(),
      exerciseId,
      order,
      targetSets: 3,
    })),
  });
  const GERMAN = ["Kniebeuge", "Press", "My lift"];
  const ENGLISH = ["Squat", "Press", "My lift"];
  type Named = { name: string }[];
  type Snapshot = {
    participants: {
      userId: string;
      exerciseCatalog: Record<string, { name: string }>;
    }[];
  };
  const request = async (
    actor: string,
    method: string,
    path: string,
    lang?: string,
    body?: unknown,
    idempotencyKey = key(),
  ) => {
    const url = new URL(path, "http://localhost");
    if (lang) url.searchParams.set("lang", lang);
    const response = await togetherRoutes.handle(
      new Request(url, {
        method,
        headers: {
          authorization: `Bearer ${actor}`,
          ...(body
            ? {
                "content-type": "application/json",
                "idempotency-key": idempotencyKey,
              }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
    return {
      status: response.status,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...((await response.json()) as { data: any }),
    };
  };
  /** The host's, which holds every exercise in the plan. */
  const catalogue = (snapshot: Snapshot) => {
    const host = snapshot.participants.find((p) => p.userId === a)!;
    return [exercise, otherExercise, custom].map(
      (id) => host.exerciseCatalog[id]?.name,
    );
  };
  /** Runs a read in each language, and in German while that is hidden. */
  const inEach = async (read: (lang?: string) => Promise<unknown>) => {
    expect(await read("de")).toEqual(GERMAN);
    expect(await read()).toEqual(ENGLISH);
    expect(await read("en")).toEqual(ENGLISH);
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    expect(await read("de")).toEqual(ENGLISH);
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  };
  beforeEach(async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
    await db
      .insert(schema.exercises)
      .values({ id: custom, name: "My lift", createdBy: a, isPublic: false });
    await db.insert(schema.exerciseTranslations).values(
      [
        { exerciseId: exercise, name: "Kniebeuge" },
        // Can't happen today: a custom exercise keeps the name it was shared with.
        { exerciseId: custom, name: "Meine Übung" },
      ].map((row) => ({
        ...row,
        language: "de" as const,
        sourceHash: "x",
        status: "machine" as const,
      })),
    );
  });

  it("in the answer to starting one, sent again in another language", async () => {
    const body = {
      clientDraftId: key(),
      plan: mixed(),
      ownExecution: { exercises: [] },
    };
    const sameKey = key();
    await inEach(async (lang) => {
      const { status, data } = await request(
        a,
        "POST",
        "/together/sessions",
        lang,
        body,
        sameKey,
      );
      expect(status).toBe(200);
      return catalogue(data.snapshot);
    });
  });

  it("in the session, for the host and a partner, and never for anyone else", async () => {
    const s = await create(undefined, mixed());
    const invite = await repo.invite(a, s.sessionId, key(), {
      expiresInMinutes: 15,
    });
    const names = (data: { plan: Named }) => data.plan.map((e) => e.name);
    await inEach(async (lang) =>
      names(
        (
          await request(
            b,
            "GET",
            `/together/preview?inviteToken=${invite.token}`,
            lang,
          )
        ).data,
      ),
    );

    const join = await repo.requestJoin(b, key(), {
      inviteToken: invite.token,
      consentVersion: "together-v1",
      consentAccepted: true,
    });
    const decided = await request(
      a,
      "POST",
      `/together/sessions/${s.sessionId}/join-requests/${join.requestId}/decision`,
      "de",
      {
        decision: "approve",
        expectedRevision: (await repo.snapshot(a, s.sessionId)).revision,
      },
    );
    expect(catalogue(decided.data)).toEqual(GERMAN);

    for (const actor of [a, b])
      await inEach(async (lang) =>
        catalogue(
          (
            await request(
              actor,
              "GET",
              `/together/sessions/${s.sessionId}`,
              lang,
            )
          ).data,
        ),
      );
    const outsider = await request(
      c,
      "GET",
      `/together/sessions/${s.sessionId}`,
      "de",
    );
    expect(outsider.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(outsider)).not.toMatch(/My lift|Kniebeuge/);

    const removed = await request(
      a,
      "POST",
      `/together/sessions/${s.sessionId}/participants/${b}/remove`,
      "de",
      { expectedRevision: (await repo.snapshot(a, s.sessionId)).revision },
    );
    expect(catalogue(removed.data.snapshot)).toEqual(GERMAN);
    // What is saved is still the English.
    const [host] = await db
      .select()
      .from(schema.togetherParticipants)
      .where(eq(schema.togetherParticipants.userId, a));
    expect(host!.exerciseDefinitions[exercise]!.name).toBe("Squat");
  });

  it("in a friend's listing, with one lookup however many there are", async () => {
    await db.insert(schema.friendships).values([
      { userId: a, friendId: b, status: "accepted", initiatedBy: a },
      { userId: b, friendId: c, status: "accepted", initiatedBy: c },
    ]);
    const listing = {
      audience: "friends" as const,
      expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
    };
    const s = await create(undefined, mixed());
    await repo.visibility(a, s.sessionId, key(), listing);
    const second = await repo.create(c, key(), {
      clientDraftId: key(),
      plan: plan(),
      ownExecution: { exercises: [] },
    });
    await repo.visibility(c, second.sessionId, key(), listing);
    const listed = async (lang?: string) =>
      (await request(b, "GET", "/together/discovery?audience=friends", lang))
        .data as { sessionId: string; plan: Named }[];
    await inEach(async (lang) =>
      (await listed(lang))
        .find((row) => row.sessionId === s.sessionId)!
        .plan.map((e) => e.name),
    );
    const lookups: string[] = [];
    holder.db = drizzle(pg, {
      schema,
      logger: {
        logQuery: (query) =>
          void (query.includes("exercise_translations") && lookups.push(query)),
      },
    });
    try {
      expect(await listed("de")).toHaveLength(2);
      expect(lookups).toHaveLength(1);
      // English asks for nothing.
      await listed();
      expect(lookups).toHaveLength(1);
    } finally {
      holder.db = db;
    }
  });
});

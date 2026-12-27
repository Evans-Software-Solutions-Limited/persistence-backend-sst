import { createHmac, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import Elysia from "elysia";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

/**
 * PER-262: a coach changes a client's workout. Real Postgres with the shipped
 * migration, the real routes, jobs and chat webhook. Only sign-in and the push
 * itself are stand-ins.
 */
const holder = vi.hoisted(() => ({
  db: null as unknown,
  pushed: [] as { to: string; title: string; body: string }[],
}));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));
vi.mock(
  "../../notifications/push/expoPushClient",
  async (original): Promise<object> => ({
    ...(await original<object>()),
    sendExpoPushMessages: async (messages: (typeof holder)["pushed"]) => {
      holder.pushed.push(...messages);
      return messages.map(() => ({ status: "ok", id: "t" }));
    },
  }),
);

import { handleStreamWebhook } from "../../chat/streamWebhookHandler";
import {
  clientCopiesJob,
  heldPushesJob,
} from "../../coaching/scheduler/jobs/clientWorkouts";
import { NotificationDispatcher } from "../../notifications/push/notificationDispatcher";
import {
  type SharingAreas,
  writeSharingAreas,
} from "../../relationships/sharingAreas";
import {
  ExerciseRepository,
  SYSTEM_USER_ID,
} from "../../repositories/exerciseRepository";
import { ProgramAssignmentRepository } from "../../repositories/programAssignmentRepository";
import { sessionsGetHandler } from "../../sessions/get/sessionsGetHandler";
import { assignClientWorkoutOnBehalf } from "../../trainers/clients/assignClientWorkout";
import { swapClientProgrammeWorkoutOnBehalf } from "../../trainers/clients/swapClientProgrammeWorkout";
import { swapClientWorkoutOnBehalf } from "../../trainers/clients/swapClientWorkout";
import { trainersOnBehalfRoutes } from "../../trainersOnBehalfRoutes";
import {
  CLIENT_TEXT,
  COACH_TEXT,
  CONSENTS,
  drizzleOn,
  emptyDatabase,
  sqlFile,
  truncateAll,
} from "../../translation/__tests__/translationTestKit";
import { workoutsGetHandler } from "../../workouts/get/workoutsGetHandler";
import { workoutsListHandler } from "../../workouts/list/workoutsListHandler";
import { KEEP_UNUSED_DAYS } from "../cleanUpCopies";
import { REPLY_WINDOW_MS } from "../changeNotice";

const MIGRATION = "20261225120000_client_workout_versions";
const TODAY = "2026-12-25";
const DAY = 86_400_000;

/** Cora coaches Sam and Mia; Otto coaches Ella. */
const cora = randomUUID();
const otto = randomUUID();
const sam = randomUUID();
const mia = randomUUID();
const ella = randomUUID();
const rel = { sam: randomUUID(), mia: randomUUID(), ella: randomUUID() };
const BENCH = randomUUID();
const ROW = randomUUID();
const PRESS = randomUUID();
const PLANK = randomUUID();
/** Otto's own exercise: Cora can't use it. */
const OTTOS = randomUUID();

let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
const programmes = new ProgramAssignmentRepository();
const app = new Elysia()
  .use(trainersOnBehalfRoutes)
  .use(workoutsGetHandler)
  .use(workoutsListHandler)
  .use(sessionsGetHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function call(
  method: string,
  path: string,
  user: string | null,
  body?: object,
) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(user ? { authorization: `Bearer ${user}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const raw = await res.text();
  return { status: res.status, body: (raw ? JSON.parse(raw) : null) as Json };
}
const at = (client: string, workout: string) =>
  `/trainers/me/clients/${client}/workouts/${workout}`;
const list = async (client = sam, coach = cora) =>
  (await call("GET", `/trainers/me/clients/${client}/workouts`, coach)).body
    .data.workouts as Json[];
async function open(
  workout: string,
  client: string = sam,
  coach: string = cora,
) {
  const res = await call("GET", at(client, workout), coach);
  expect(res.status).toBe(200);
  return res.body.data as Json;
}

const insert = (table: PgTable, values: object | object[]) =>
  db.insert(table).values(values as never);

/** An exercise as the save screen sends it. */
const ex = (exerciseId: string, more: object = {}) => ({
  exerciseId,
  sortOrder: 0,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 8,
  restSeconds: 90,
  ...more,
});
/** What is stored, sent back unchanged. */
const asSent = (workout: Json) =>
  workout.exercises.map((e: Json, i: number) => ({
    exerciseId: e.exerciseId,
    sortOrder: i,
    supersetGroup: e.supersetGroup,
    targetSets: e.targetSets,
    targetRepsMin: e.targetRepsMin,
    targetRepsMax: e.targetRepsMax,
    targetDurationSeconds: e.targetDurationSeconds,
    restSeconds: e.restSeconds,
    notes: e.notes,
  }));
async function save(
  workout: string,
  reach: string,
  exercises: object[],
  more: { client?: string; coach?: string } & Record<string, unknown> = {},
) {
  const { client = sam, coach = cora, ...body } = more;
  const { revision } = body.revision ? body : await open(workout, client);
  return call("PUT", at(client, workout), coach, {
    reach,
    exercises,
    ...body,
    revision,
  });
}
async function saved(...args: Parameters<typeof save>) {
  const res = await save(...args);
  expect(res.body.code).toBeUndefined();
  expect(res.status).toBe(200);
  return res.body.data as Json;
}

async function makeWorkout(
  name: string,
  exercises: string[],
  owner: string | null = cora,
  more: object = {},
) {
  const id = randomUUID();
  await insert(schema.workouts, {
    id,
    name,
    createdBy: owner,
    visibility: "private",
    showInOwnerLibrary: true,
    updatedAt: new Date("2026-12-01"),
    createdAt: new Date("2026-12-01"),
    ...more,
  });
  if (exercises.length === 0) return id;
  await insert(
    schema.workoutExercises,
    exercises.map((exerciseId, sortOrder) => ({
      workoutId: id,
      exerciseId,
      sortOrder,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 8,
      restSeconds: 90,
    })),
  );
  return id;
}
async function makeProgramme(
  workoutIds: string[],
  owner = cora,
  durationWeeks: number | null = null,
) {
  const id = randomUUID();
  await insert(schema.workoutPrograms, {
    id,
    name: "Strength",
    createdBy: owner,
    durationWeeks,
    daysPerWeek: 2,
  });
  await insert(
    schema.programWorkouts,
    workoutIds.map((workoutId, position) => ({
      programId: id,
      workoutId,
      position,
    })),
  );
  return id;
}
const giveProgramme = async (
  programme: string,
  clientId = sam,
  coach = cora,
) => {
  const res = await programmes.assign(
    coach,
    programme,
    { clientId, scheduleMode: "sequence" } as never,
    TODAY,
  );
  expect(res).not.toHaveProperty("error");
};
async function single(
  workoutId: string,
  clientId = sam,
  coach = cora,
  more: object = {},
) {
  const id = randomUUID();
  await insert(schema.workoutAssignments, {
    id,
    trainerId: coach,
    clientId,
    workoutId,
    assignedDate: TODAY,
    status: "assigned",
    ...more,
  });
  return id;
}
const openRows = (clientId = sam) =>
  db
    .select()
    .from(schema.workoutAssignments)
    .where(
      and(
        eq(schema.workoutAssignments.clientId, clientId),
        eq(schema.workoutAssignments.status, "assigned"),
      ),
    )
    .orderBy(
      asc(schema.workoutAssignments.sequenceIndex),
      asc(schema.workoutAssignments.createdAt),
    );
const rowOf = async (id: string) =>
  (
    await db
      .select()
      .from(schema.workoutAssignments)
      .where(eq(schema.workoutAssignments.id, id))
  )[0]!;
const exercisesOf = async (workoutId: string) =>
  (
    await db
      .select({ id: schema.workoutExercises.exerciseId })
      .from(schema.workoutExercises)
      .where(eq(schema.workoutExercises.workoutId, workoutId))
      .orderBy(asc(schema.workoutExercises.sortOrder))
  ).map((e) => e.id);
const copies = () => db.select().from(schema.clientWorkouts);
const notices = () =>
  db
    .select()
    .from(schema.notifications)
    .orderBy(desc(schema.notifications.createdAt));

/** A finished workout, each exercise with its sets' [reps, kg]. */
async function finish(
  workoutId: string | null,
  exercises: { id: string; sets: [number, number][]; from?: string }[],
  more: { client?: string } & Record<string, unknown> = {},
) {
  const { client = sam, ...rest } = more;
  const id = randomUUID();
  await insert(schema.workoutSessions, {
    id,
    userId: client,
    workoutId,
    name: "Push",
    status: "completed",
    startedAt: new Date("2026-12-10T10:00:00Z"),
    completedAt: new Date("2026-12-10T11:00:00Z"),
    totalDurationSeconds: 3600,
    ...rest,
  });
  for (const [sortOrder, e] of exercises.entries()) {
    const sessionExerciseId = randomUUID();
    await insert(schema.sessionExercises, {
      id: sessionExerciseId,
      sessionId: id,
      exerciseId: e.id,
      sortOrder,
      isSubstituted: e.from !== undefined,
      originalExerciseId: e.from ?? null,
    });
    if (e.sets.length > 0)
      await insert(
        schema.exerciseSets,
        e.sets.map(([reps, kg], i) => ({
          sessionExerciseId,
          setNumber: i + 1,
          reps,
          weightKg: String(kg),
          isCompleted: true,
        })),
      );
  }
  return id;
}
const finishedAt = (client: string, session: string) =>
  `/trainers/me/clients/${client}/sessions/${session}`;

const ALL: SharingAreas = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: true,
  sleep: true,
};
const share = (areas: Partial<SharingAreas>) =>
  writeSharingAreas(db as never, {
    relationshipId: rel.sam,
    trainerId: cora,
    clientId: sam,
    areas: { ...ALL, ...areas },
    source: "client_update",
  });
const switchOff = (feature: string) =>
  insert(schema.coachClientSettings, {
    relationshipId: rel.sam,
    trainerId: cora,
    clientId: sam,
    features: { [feature]: false },
  });

beforeAll(async () => {
  pg = await emptyDatabase();
  await pg.exec(
    `create unique index on coach_data_sharing_areas (relationship_id);
     drop table client_workouts, workout_revisions;
     alter table notifications drop column push_held_until;`,
  );
  for (const name of [COACH_TEXT, CLIENT_TEXT, CONSENTS])
    await pg.exec(sqlFile("migrations", name));
  // Forward twice, back twice, and forward again.
  await pg.exec(sqlFile("migrations", MIGRATION));
  await pg.exec(sqlFile("migrations", MIGRATION));
  await pg.exec(sqlFile("rollbacks", MIGRATION));
  await pg.exec(sqlFile("rollbacks", MIGRATION));
  const gone = await pg.query(
    `select to_regclass('client_workouts') a, to_regclass('workout_revisions') b`,
  );
  expect(gone.rows).toEqual([{ a: null, b: null }]);
  await pg.exec(sqlFile("migrations", MIGRATION));
  db = drizzleOn(pg);
  holder.db = db;
});
afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  holder.pushed.length = 0;
  await truncateAll(pg);
  await insert(schema.subscriptionTiers, {
    tierName: "free",
    displayName: "Free",
    workoutLimit: null,
  });
  await insert(schema.profiles, [
    { id: cora, fullName: "Cora", role: "personal_trainer" },
    { id: otto, fullName: "Otto", role: "personal_trainer" },
    { id: sam, fullName: "Sam", role: "user" },
    { id: mia, fullName: "Mia", role: "user" },
    { id: ella, fullName: "Ella", role: "user" },
  ]);
  await insert(
    schema.userDevices,
    [sam, mia, ella].map((userId) => ({
      userId,
      deviceToken: userId,
      platform: "ios",
      isActive: true,
    })),
  );
  for (const [id, trainerId, clientId] of [
    [rel.sam, cora, sam],
    [rel.mia, cora, mia],
    [rel.ella, otto, ella],
  ])
    await insert(schema.ptClientRelationships, {
      id,
      trainerId,
      clientId,
      status: "active",
      isAiTrainer: false,
    });
  await share({});
  await insert(schema.exercises, [
    { id: BENCH, name: "Bench press" },
    { id: ROW, name: "Row" },
    { id: PRESS, name: "Press" },
    { id: PLANK, name: "Plank" },
    { id: OTTOS, name: "Otto special", createdBy: otto },
  ]);
});

describe("from now on", () => {
  it("gives the client their own version, and top-ups of an ongoing programme use it", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    const pull = await makeWorkout("Pull", [ROW, PLANK]);
    await giveProgramme(await makeProgramme([push, pull]));
    await giveProgramme(await makeProgramme([push]), mia);
    const before = (await openRows()).length;

    const res = await saved(push, "from_now_on", [ex(PRESS), ex(ROW)]);
    expect(res).toMatchObject({
      name: "Push",
      version: "ongoing",
      changes: [
        {
          kind: "swapped",
          fromExerciseId: BENCH,
          fromName: "Bench press",
          toExerciseId: PRESS,
          toName: "Press",
        },
      ],
      clientsChanged: [{ clientId: sam, name: "Sam" }],
      clientsKept: [],
    });
    const own = res.workoutId as string;
    expect(own).not.toBe(push);
    expect(await exercisesOf(own)).toEqual([PRESS, ROW]);
    expect(await exercisesOf(push)).toEqual([BENCH, ROW]);

    // Two done: the programme adds more, and they are the client's version.
    for (const row of (await openRows()).slice(0, 2))
      await programmes.linkCompletedSession(sam, row.workoutId, randomUUID());
    await programmes.ensureMaterializedForClient(sam, TODAY);
    const rows = await openRows();
    expect(rows.length).toBeGreaterThanOrEqual(before - 1);
    expect(Math.max(...rows.map((r) => r.sequenceIndex!))).toBeGreaterThan(
      before - 1,
    );
    expect(new Set(rows.map((r) => r.workoutId))).toEqual(new Set([own, pull]));
    expect(
      rows
        .filter((r) => r.workoutId === own)
        .every((r) => r.swappedFromWorkoutId === push),
    ).toBe(true);
    // Mia has the same workout and nothing changed for them.
    expect(new Set((await openRows(mia)).map((r) => r.workoutId))).toEqual(
      new Set([push]),
    );
  });

  it("updates the version there is instead of stacking copies, by its own or the Library id", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await single(push);
    const first = await saved(push, "from_now_on", [ex(PRESS), ex(ROW)]);
    const second = await saved(push, "from_now_on", [ex(PRESS), ex(PLANK)]);
    const third = await saved(first.workoutId, "from_now_on", [ex(PRESS)]);
    expect(second.workoutId).toBe(first.workoutId);
    expect(third.workoutId).toBe(first.workoutId);
    expect(third.changes).toEqual([
      { kind: "removed", exerciseId: PLANK, name: "Plank" },
    ]);
    expect(await copies()).toHaveLength(1);
  });

  it("is used for a workout or programme given later", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)]);
    const res = await programmes.createAdHoc(
      cora,
      sam,
      { workoutId: push },
      TODAY,
    );
    expect(res).not.toHaveProperty("error");
    await giveProgramme(await makeProgramme([push], cora, 2));
    expect(new Set((await openRows()).map((r) => r.workoutId))).toEqual(
      new Set([workoutId]),
    );
  });

  it("covers add, remove, reorder, sets, reps, rest, notes and supersets", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW, PLANK]);
    await single(push);
    const { changes, workoutId } = await saved(push, "from_now_on", [
      ex(ROW, { targetSets: 4, notes: "Slow", supersetGroup: 1 }),
      ex(BENCH, {
        setTargets: [{ reps: 10 }, { reps: 8, repsMax: 10 }],
        restSeconds: 60,
        supersetGroup: 1,
      }),
      ex(PRESS),
      ex(BENCH, { targetDurationSeconds: 30 }),
    ]);
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "edited",
          exerciseId: ROW,
          fields: ["sets", "notes", "superset"],
        }),
        expect.objectContaining({
          kind: "edited",
          exerciseId: BENCH,
          fields: ["sets", "reps", "rest", "superset"],
        }),
        { kind: "reordered" },
      ]),
    );
    const { workout } = await open(workoutId);
    expect(workout.exercises.map((e: Json) => e.exerciseId)).toEqual([
      ROW,
      BENCH,
      PRESS,
      BENCH,
    ]);
    expect(workout.exercises[1].setTargets).toEqual([
      { reps: 10 },
      { reps: 8, repsMax: 10 },
    ]);
    // Reps per set not sent stay; sent as null they are cleared.
    const kept = await saved(workoutId, "from_now_on", [
      ...asSent(workout),
      ex(PLANK),
    ]);
    expect(kept.changes).toEqual([
      { kind: "added", exerciseId: PLANK, name: "Plank" },
    ]);
    const flat = asSent(workout);
    flat[1].setTargets = null;
    await saved(workoutId, "from_now_on", flat);
    const after = (await open(workoutId)).workout.exercises[1];
    expect(after.setTargets ?? []).toEqual([]);
  });

  it("never changes a workout that is started or finished", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const done = await single(push, sam, cora, { status: "completed" });
    const started = await single(push, sam, cora, { status: "started" });
    const next = await single(push);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)]);
    expect((await rowOf(done)).workoutId).toBe(push);
    expect((await rowOf(started)).workoutId).toBe(push);
    expect((await rowOf(next)).workoutId).toBe(workoutId);

    // Started from the version itself: that one keeps the exercises it had.
    await db
      .update(schema.workoutAssignments)
      .set({ status: "started" })
      .where(eq(schema.workoutAssignments.id, next));
    await single(workoutId);
    await saved(workoutId, "from_now_on", [ex(PLANK)]);
    expect(await exercisesOf((await rowOf(next)).workoutId)).toEqual([PRESS]);
    expect(await exercisesOf(workoutId)).toEqual([PLANK]);
  });
});

describe("next time only", () => {
  it("changes one open workout, and changing it again keeps one copy", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await giveProgramme(await makeProgramme([push]));
    const { workoutId } = await saved(push, "next_time", [ex(PRESS), ex(ROW)]);
    let rows = await openRows();
    expect(rows[0]!.workoutId).toBe(workoutId);
    expect(rows.slice(1).every((r) => r.workoutId === push)).toBe(true);
    expect((await open(push)).version).toBe("once");

    const again = await saved(push, "next_time", [ex(PLANK), ex(ROW)]);
    expect(again.workoutId).toBe(workoutId);
    expect(await copies()).toHaveLength(1);

    // The same change, now from now on: allowed though nothing differs.
    const { workout } = await open(push);
    const kept = await saved(push, "from_now_on", asSent(workout));
    expect(kept.version).toBe("ongoing");
    expect(kept.changes).toEqual([
      expect.objectContaining({ kind: "swapped", toExerciseId: PLANK }),
    ]);
    rows = await openRows();
    expect(new Set(rows.map((r) => r.workoutId))).toEqual(
      new Set([kept.workoutId]),
    );
    // The one-off lets go of the version once it's done, and Next goes on.
    expect((await open(push)).version).toBe("ongoing");
  });

  it("isn't offered when nothing is open", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await giveProgramme(await makeProgramme([push]));
    await db.update(schema.workoutAssignments).set({ status: "completed" });
    const data = await open(push);
    expect(data).toMatchObject({
      assignmentId: null,
      reach: { nextTime: { available: false, reason: "no_open_workout" } },
    });
    const res = await save(push, "next_time", [ex(PRESS)]);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: "reach_unavailable",
      reason: "no_open_workout",
    });
    expect(await copies()).toHaveLength(0);
  });
});

describe("everyone", () => {
  it("names who it changes and who keeps their own, then changes just those", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const programme = await makeProgramme([push]);
    await giveProgramme(programme);
    await giveProgramme(programme, mia);
    const own = await saved(push, "from_now_on", [ex(ROW)], { client: mia });
    const { reach, library } = await open(push);
    expect(reach.everyone).toEqual({
      available: true,
      reason: null,
      changes: [{ clientId: sam, name: "Sam" }],
      keepsOwn: [{ clientId: mia, name: "Mia" }],
    });
    expect(library).toEqual({
      workoutId: push,
      name: "Push",
      programmes: [{ programmeId: programme, name: "Strength" }],
      clientCount: 2,
    });
    const res = await saved(push, "everyone", [ex(PRESS)]);
    expect(res).toMatchObject({
      workoutId: push,
      version: "library",
      clientsChanged: [{ clientId: sam, name: "Sam" }],
      clientsKept: [{ clientId: mia, name: "Mia" }],
    });
    expect(await exercisesOf(push)).toEqual([PRESS]);
    expect(await exercisesOf(own.workoutId)).toEqual([ROW]);

    // From Mia's own version it isn't offered.
    const res2 = await save(push, "everyone", [ex(PLANK)], { client: mia });
    expect(res2.body).toMatchObject({
      code: "reach_unavailable",
      reason: "client_has_own_version",
    });
  });

  it("tells every client it changed, once each, and not another coach's", async () => {
    const push = await makeWorkout("Push", [BENCH], cora, {
      visibility: "public",
    });
    await single(push);
    await single(push, mia);
    await single(push, ella, otto);
    const { reach } = await open(push);
    expect(reach.everyone.changes.map((c: Json) => c.name)).toEqual([
      "Mia",
      "Sam",
    ]);
    await saved(push, "everyone", [ex(PRESS)], { replyFollows: true });
    expect((await notices()).map((n) => n.userId).toSorted()).toEqual(
      [sam, mia].toSorted(),
    );
    // Only the client being replied to waits for the reply.
    expect(holder.pushed.map((p) => p.to)).toEqual([mia]);
  });

  it("isn't offered for a workout the coach doesn't own", async () => {
    const built = await makeWorkout("Built in", [BENCH], null, {
      visibility: "public",
    });
    await single(built);
    expect((await open(built)).reach.everyone).toMatchObject({
      available: false,
      reason: "not_your_workout",
    });
    const res = await save(built, "everyone", [ex(PRESS)]);
    expect(res.status).toBe(409);
    expect(await exercisesOf(built)).toEqual([BENCH]);
    // Their own version of it is fine.
    await saved(built, "from_now_on", [ex(PRESS)]);
    expect(await exercisesOf(built)).toEqual([BENCH]);
  });

  it("leaves a started workout as it was", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const started = await single(push, mia, cora, { status: "started" });
    await single(push);
    await saved(push, "everyone", [ex(PRESS)]);
    expect(await exercisesOf((await rowOf(started)).workoutId)).toEqual([
      BENCH,
    ]);
  });
});

describe("swapping it in other workouts too", () => {
  it("lists the workouts that have it and changes them in the same save", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    const upper = await makeWorkout("Upper A", [PLANK, BENCH]);
    await giveProgramme(await makeProgramme([push, upper]));
    const { otherWorkouts } = await open(push);
    expect(otherWorkouts).toEqual([
      { workoutId: upper, name: "Upper A", exerciseIds: [PLANK, BENCH] },
    ]);
    const res = await saved(push, "from_now_on", [ex(PRESS), ex(ROW)], {
      alsoSwap: [
        { fromExerciseId: BENCH, toExerciseId: PRESS, workoutIds: [upper] },
      ],
    });
    expect(res.alsoChanged).toEqual([
      { workoutId: expect.any(String), name: "Upper A" },
    ]);
    expect(await exercisesOf(res.alsoChanged[0].workoutId)).toEqual([
      PLANK,
      PRESS,
    ]);
    expect(await exercisesOf(upper)).toEqual([PLANK, BENCH]);
    expect(await notices()).toHaveLength(1);
  });

  it("keeps the other's one-time change to that one time", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const upper = await makeWorkout("Upper A", [PLANK, BENCH]);
    await giveProgramme(await makeProgramme([push, upper]));
    const { workoutId: once } = await saved(upper, "next_time", [ex(BENCH)]);
    const res = await saved(push, "from_now_on", [ex(PRESS)], {
      alsoSwap: [
        { fromExerciseId: BENCH, toExerciseId: PRESS, workoutIds: [once] },
      ],
    });
    expect(res.alsoChanged).toEqual([{ workoutId: once, name: "Upper A" }]);
    expect(await exercisesOf(once)).toEqual([PRESS]);
    const own = (await copies()).find(
      (c) => c.libraryWorkoutId === upper && c.scope === "ongoing",
    )!.workoutId;
    expect(await exercisesOf(own)).toEqual([PLANK, PRESS]);
    const [first, ...rest] = (await openRows())
      .map((r) => r.workoutId)
      .filter((id) => id !== res.workoutId);
    expect(first).toBe(once);
    expect(new Set(rest)).toEqual(new Set([own]));
  });

  it("makes no version when only the one-time copy has the exercise", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const upper = await makeWorkout("Upper A", [PLANK]);
    await giveProgramme(await makeProgramme([push, upper]));
    const { workoutId: once } = await saved(upper, "next_time", [
      ex(PLANK),
      ex(BENCH),
    ]);
    await saved(push, "from_now_on", [ex(PRESS)], {
      alsoSwap: [
        { fromExerciseId: BENCH, toExerciseId: PRESS, workoutIds: [once] },
      ],
    });
    expect(await exercisesOf(once)).toEqual([PLANK, PRESS]);
    expect(
      (await copies()).filter((c) => c.libraryWorkoutId === upper),
    ).toMatchObject([{ workoutId: once, scope: "once" }]);
  });

  it("refuses one that doesn't have it, isn't theirs, or goes with everyone, and saves nothing", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const pull = await makeWorkout("Pull", [ROW]);
    const mias = await makeWorkout("Mia's", [BENCH]);
    await single(push);
    await single(pull);
    await single(mias, mia);
    const swap = (workoutId: string) => ({
      alsoSwap: [
        { fromExerciseId: BENCH, toExerciseId: PRESS, workoutIds: [workoutId] },
      ],
    });
    for (const [reach, id] of [
      ["from_now_on", pull],
      ["from_now_on", mias],
      ["from_now_on", push],
      ["everyone", pull],
    ] as const) {
      const res = await save(push, reach, [ex(PRESS)], swap(id));
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("invalid_also_swap");
    }
    expect(await copies()).toHaveLength(0);
    expect(await exercisesOf(push)).toEqual([BENCH]);
    expect(await notices()).toHaveLength(0);
  });
});

describe("a built-in workout, changed by a coach who uses German", () => {
  const CHEST = "8-10 reps, focus on controlled movement";
  const BACK = "8-10 reps, squeeze shoulder blades";
  const ABOUT =
    "Machine-based upper body workout targeting chest, shoulders, back, biceps, and triceps.";
  beforeEach(async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
    await insert(schema.profiles, { id: SYSTEM_USER_ID, role: "user" });
  });
  afterEach(() => vi.unstubAllEnvs());

  const builtIn = async (name = "Upper Body") => {
    const id = await makeWorkout(name, [BENCH, ROW], SYSTEM_USER_ID, {
      visibility: "public",
      description: ABOUT,
    });
    for (const [exerciseId, notes] of [
      [BENCH, CHEST],
      [ROW, BACK],
    ] as const)
      await db
        .update(schema.workoutExercises)
        .set({ notes })
        .where(
          and(
            eq(schema.workoutExercises.workoutId, id),
            eq(schema.workoutExercises.exerciseId, exerciseId),
          ),
        );
    return id;
  };
  const german = async (workout: string) =>
    (await call("GET", `${at(sam, workout)}?lang=de`, cora)).body.data as Json;
  /** Saves what the editor loaded, in German, after `edit`. */
  const saveGerman = async (
    workout: string,
    reach: string,
    edit: (exercises: Json[]) => object[],
    more: object = {},
    lang = "?lang=de",
  ) => {
    const { revision, workout: shown } = await german(workout);
    return call("PUT", `${at(sam, workout)}${lang}`, cora, {
      revision,
      reach,
      exercises: edit(asSent(shown)),
      ...more,
    });
  };
  /** What a client whose app is in English reads. */
  const read = async (workout: string) => {
    const { body } = await call("GET", `/workouts/${workout}?lang=en`, sam);
    const { name, description, exercises } = body.data;
    return { name, description, notes: exercises.map((e: Json) => e.notes) };
  };
  const swapBench = ([bench, ...rest]: Json[]) => [
    { ...bench, exerciseId: PRESS },
    ...rest,
  ];

  it.each(["from_now_on", "next_time"])(
    "%s keeps the text an English client reads",
    async (reach) => {
      const upper = await builtIn();
      await single(upper);
      expect((await german(upper)).workout).toMatchObject({
        name: "Oberkörper",
        exercises: [
          {
            notes: "8–10 Wiederholungen, achte auf eine kontrollierte Bewegung",
          },
          { notes: "8–10 Wiederholungen, zieh die Schulterblätter zusammen" },
        ],
      });
      const { status, body } = await saveGerman(upper, reach, swapBench);
      expect(status).toBe(200);
      // The coach's answer is in German, and no note counts as changed.
      expect(body.data.name).toBe("Oberkörper");
      expect(body.data.changes).toEqual([
        expect.objectContaining({ kind: "swapped", toExerciseId: PRESS }),
      ]);
      expect(await read(body.data.workoutId)).toEqual({
        name: "Upper Body",
        description: ABOUT,
        notes: [CHEST, BACK],
      });
      // Opened again in German, only the swap is a difference.
      expect((await german(upper)).differences).toEqual([
        expect.objectContaining({ kind: "swapped", toExerciseId: PRESS }),
      ]);
    },
  );

  it("stores a note the coach did change as they wrote it", async () => {
    const upper = await builtIn();
    await single(upper);
    const { body } = await saveGerman(upper, "from_now_on", ([bench, row]) => [
      { ...bench, notes: "Langsam ablassen" },
      row!,
    ]);
    expect(body.data.changes).toEqual([
      expect.objectContaining({ exerciseId: BENCH, fields: ["notes"] }),
    ]);
    expect((await read(body.data.workoutId)).notes).toEqual([
      "Langsam ablassen",
      BACK,
    ]);
  });

  it("refuses a save without a change, also one that leaves the language out", async () => {
    const upper = await builtIn();
    await single(upper);
    for (const lang of ["?lang=de", ""]) {
      const res = await saveGerman(upper, "next_time", (e) => e, {}, lang);
      expect(res.body.code).toBe("no_changes");
    }
  });

  it("swapping in another built-in one too keeps that one's text", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const upper = await builtIn();
    await single(push);
    await single(upper);
    const { body } = await saveGerman(push, "from_now_on", swapBench, {
      alsoSwap: [
        { fromExerciseId: BENCH, toExerciseId: PRESS, workoutIds: [upper] },
      ],
    });
    const [also] = body.data.alsoChanged;
    expect(also.name).toBe("Oberkörper");
    expect(await read(also.workoutId)).toEqual({
      name: "Upper Body",
      description: ABOUT,
      notes: [CHEST, BACK],
    });
  });

  it("knows the copy an older app made of it, named in German", async () => {
    const upper = await builtIn();
    const id = await single(upper);
    const hidden = { showInOwnerLibrary: false, createdAt: new Date() };
    const other = await makeWorkout("Unterkörper", [PRESS], cora, hidden);
    await programmes.swapAssignment(cora, sam, id, other);
    expect(await copies()).toHaveLength(0);
    const next = await single(upper);
    const copy = await makeWorkout("Oberkörper", [PRESS], cora, hidden);
    await programmes.swapAssignment(cora, sam, next, copy);
    expect(await copies()).toMatchObject([
      { workoutId: copy, libraryWorkoutId: upper, scope: "once" },
    ]);
  });

  it("puts the text back in an older app's copy, but not what the coach wrote", async () => {
    const upper = await builtIn();
    await giveProgramme(await makeProgramme([upper]));
    const next = (await openRows())[0]!;
    // Made as those apps do: what was shown, sent on as a new hidden workout.
    const { workout: shown } = await german(upper);
    const [chest, back] = shown.exercises.map((e: Json) => e.notes);
    const copyWith = async (list: [string, string | null][]) => {
      const id = await makeWorkout(shown.name, [], cora, {
        showInOwnerLibrary: false,
        createdAt: new Date(),
        description: shown.description,
      });
      await insert(
        schema.workoutExercises,
        list.map(([exerciseId, notes], sortOrder) => ({
          workoutId: id,
          ...ex(exerciseId, { sortOrder, notes }),
        })),
      );
      return id;
    };
    const swapIn = (id: string) =>
      programmes.swapProgrammeWorkouts(
        cora,
        sam,
        next.programAssignmentId!,
        next.id,
        id,
      );

    const same = await copyWith([
      [BENCH, chest],
      [ROW, back],
    ]);
    expect((await swapIn(same)).result).toBe("swapped");
    expect(await read(same)).toEqual({
      name: "Upper Body",
      description: ABOUT,
      notes: [CHEST, BACK],
    });
    expect(await german(same)).toMatchObject({
      version: "ongoing",
      differences: [],
    });
    // Saved once more from the German text, after an answer that got lost.
    const again = await copyWith([
      [BENCH, chest],
      [ROW, "Nur zwei Sätze"],
    ]);
    expect((await swapIn(again)).result).toBe("swapped");
    expect(await read(again)).toMatchObject({
      name: "Upper Body",
      notes: [CHEST, "Nur zwei Sätze"],
    });
    // Workouts added later have it too.
    await programmes.linkCompletedSession(sam, again, randomUUID());
    await programmes.ensureMaterializedForClient(sam, TODAY);
    expect(new Set((await openRows()).map((r) => r.workoutId))).toEqual(
      new Set([again]),
    );

    // Partly built-in: one swapped in with the note it took over, one the
    // coach rewrote, one added with a note of another exercise, one with none.
    await single(upper, mia);
    const id = await single(upper, mia);
    const mixed = await copyWith([
      [PRESS, chest],
      [ROW, "Langsam ablassen"],
      [PLANK, back],
      [BENCH, null],
    ]);
    await programmes.swapAssignment(cora, mia, id, mixed);
    const notes = await db
      .select({ notes: schema.workoutExercises.notes })
      .from(schema.workoutExercises)
      .where(eq(schema.workoutExercises.workoutId, mixed))
      .orderBy(asc(schema.workoutExercises.sortOrder));
    expect(notes.map((n) => n.notes)).toEqual([
      CHEST,
      "Langsam ablassen",
      BACK,
      null,
    ]);
    // The built-in workout itself is as it was.
    expect((await german(upper)).workout.id).toBe(again);
    expect(await exercisesOf(upper)).toEqual([BENCH, ROW]);
  });

  const GERMAN = {
    name: "Oberkörper",
    description:
      "Oberkörper-Workout an Maschinen für Brust, Schultern, Rücken, Bizeps und Trizeps.",
    note: "8–10 Wiederholungen, achte auf eine kontrollierte Bewegung",
  };
  const ENGLISH = { name: "Upper Body", description: ABOUT, note: CHEST };
  const OWN = {
    name: "Upper Body – Sam",
    description: "Für Sam",
    note: "Langsam ablassen",
  };
  it.each([
    { of: "the built-in one", sent: "English", text: ENGLISH, kept: ENGLISH },
    { of: "the built-in one", sent: "German", text: GERMAN, kept: ENGLISH },
    // A new name makes it another workout, so that one stays the same here.
    {
      of: "the built-in one",
      sent: "the coach's",
      text: { ...OWN, name: GERMAN.name },
      kept: { ...OWN, name: ENGLISH.name },
    },
    { of: "a version", sent: "English", text: ENGLISH, kept: ENGLISH },
    { of: "a version", sent: "German", text: GERMAN, kept: ENGLISH },
    { of: "a version", sent: "the coach's", text: OWN, kept: OWN },
  ])(
    "an older app's copy of $of, with $sent text",
    async ({ of, text, kept }) => {
      const upper = await builtIn();
      const id = await single(upper);
      if (of === "a version") {
        const { body } = await saveGerman(upper, "from_now_on", swapBench);
        if (text === OWN)
          await db
            .update(schema.workouts)
            .set({ name: OWN.name })
            .where(eq(schema.workouts.id, body.data.workoutId));
      }
      const copy = await makeWorkout(text.name, [BENCH], cora, {
        showInOwnerLibrary: false,
        createdAt: new Date(),
        description: text.description,
      });
      await db
        .update(schema.workoutExercises)
        .set({ notes: text.note })
        .where(eq(schema.workoutExercises.workoutId, copy));
      await programmes.swapAssignment(cora, sam, id, copy);
      expect((await copies()).find((c) => c.workoutId === copy)).toMatchObject({
        libraryWorkoutId: upper,
        scope: "once",
      });
      expect(await read(copy)).toEqual({
        name: kept.name,
        description: kept.description,
        notes: [kept.note],
      });
    },
  );

  it("leaves a description the coach wrote, and exercises sharing one note", async () => {
    const upper = await builtIn();
    await db
      .update(schema.workoutExercises)
      .set({ notes: CHEST })
      .where(eq(schema.workoutExercises.workoutId, upper));
    const id = await single(upper);
    const { workout: shown } = await german(upper);
    const copy = await makeWorkout(shown.name, [ROW, BENCH], cora, {
      showInOwnerLibrary: false,
      createdAt: new Date(),
      description: "Für Sam",
    });
    await db
      .update(schema.workoutExercises)
      .set({ notes: shown.exercises[0].notes })
      .where(eq(schema.workoutExercises.workoutId, copy));
    await programmes.swapAssignment(cora, sam, id, copy);
    expect(await read(copy)).toEqual({
      name: "Upper Body",
      description: "Für Sam",
      notes: [CHEST, CHEST],
    });
    expect((await german(copy)).differences).toEqual([{ kind: "reordered" }]);
  });

  it("can't change it for everyone, and goes back to it", async () => {
    const upper = await builtIn();
    await single(upper);
    const everyone = await saveGerman(upper, "everyone", swapBench);
    expect(everyone.body).toMatchObject({
      code: "reach_unavailable",
      reason: "not_your_workout",
    });
    await saveGerman(upper, "from_now_on", swapBench);
    const { revision } = await german(upper);
    const { body } = await call(
      "DELETE",
      `${at(sam, upper)}/version?lang=de&revision=${encodeURIComponent(revision)}`,
      cora,
    );
    expect(body.data).toMatchObject({
      workoutId: upper,
      name: "Oberkörper",
      changes: [{ kind: "swapped", toExerciseId: BENCH }],
    });
  });
});

describe("the client's version and the Library copy", () => {
  it("shows what differs and goes back", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await giveProgramme(await makeProgramme([push]));
    await saved(push, "from_now_on", [ex(PRESS), ex(ROW, { targetSets: 5 })]);
    await saved(push, "next_time", [ex(PLANK), ex(ROW)]);
    const data = await open(push);
    expect(data.version).toBe("once");
    expect(data.differences).toEqual([
      expect.objectContaining({
        kind: "swapped",
        fromExerciseId: BENCH,
        toExerciseId: PLANK,
      }),
    ]);
    const back = (revision: string, more = "") =>
      call(
        "DELETE",
        `${at(sam, push)}/version?revision=${encodeURIComponent(revision)}${more}`,
        cora,
      );
    expect((await back("old")).body.code).toBe("workout_changed");
    const res = await back(data.revision, "&replyFollows=true");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      workoutId: push,
      version: "library",
      changes: [{ kind: "swapped", toExerciseId: BENCH }],
    });
    const rows = await openRows();
    expect(rows.every((r) => r.workoutId === push)).toBe(true);
    expect(rows.every((r) => r.swappedFromWorkoutId === null)).toBe(true);
    const now = await open(push);
    expect(now).toMatchObject({ version: "library", differences: [] });
    expect((await back(now.revision)).body.code).toBe("no_own_version");
    // Later ones are the Library copy again.
    await programmes.linkCompletedSession(sam, push, randomUUID());
    await programmes.ensureMaterializedForClient(sam, TODAY);
    expect((await openRows()).every((r) => r.workoutId === push)).toBe(true);
    // And they can have a version again.
    expect((await saved(push, "from_now_on", [ex(PRESS)])).version).toBe(
      "ongoing",
    );
  });

  it("opens the Library copy for the id of a version since removed", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const { workoutId: old } = await saved(push, "from_now_on", [ex(PRESS)]);
    const { revision } = await open(old);
    const back = await call(
      "DELETE",
      `${at(sam, old)}/version?revision=${encodeURIComponent(revision)}`,
      cora,
    );
    expect(back.status).toBe(200);
    // A list the coach's app kept may still have the old id.
    const opened = await open(old);
    expect(opened).toMatchObject({
      version: "library",
      workout: { id: push },
      differences: [],
    });
    expect(opened.workout.exercises[0].exerciseId).toBe(BENCH);
    // Saving on it works too, from the revision it gave.
    const again = await saved(old, "from_now_on", [ex(ROW)]);
    expect(again.version).toBe("ongoing");
    expect((await open(old)).workout.id).toBe(again.workoutId);
    // Still only for this client.
    expect((await call("GET", at(mia, old), cora)).status).toBe(404);
  });

  it("still works on a version whose Library copy is gone", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)]);
    await db.delete(schema.workouts).where(eq(schema.workouts.id, push));
    const data = await open(workoutId);
    expect(data).toMatchObject({
      library: null,
      version: "ongoing",
      reach: { everyone: { available: false, reason: "library_copy_deleted" } },
    });
    expect(await list()).toMatchObject([{ workoutId, libraryWorkoutId: null }]);
    const again = await saved(workoutId, "from_now_on", [ex(ROW)]);
    expect(again.workoutId).toBe(workoutId);
    const { revision } = await open(workoutId);
    const res = await call(
      "DELETE",
      `${at(sam, workoutId)}/version?revision=${encodeURIComponent(revision)}`,
      cora,
    );
    expect(res.body).toMatchObject({
      code: "reach_unavailable",
      reason: "library_copy_deleted",
    });
  });
});

describe("the list", () => {
  it("has each programme in order, then singles, with next and last done", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    const pull = await makeWorkout("Pull", [ROW]);
    const extra = await makeWorkout("Extra", [PLANK]);
    await giveProgramme(await makeProgramme([push, pull]));
    await single(extra);
    const session = await finish(push, [{ id: BENCH, sets: [[8, 60]] }]);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)]);
    const rows = await list();
    expect(rows).toMatchObject([
      {
        workoutId,
        libraryWorkoutId: push,
        name: "Push",
        exerciseCount: 1,
        version: "ongoing",
        isNext: true,
        programme: { name: "Strength", position: 1 },
        lastDone: {
          sessionId: session,
          completedAt: "2026-12-10T11:00:00.000Z",
        },
      },
      {
        workoutId: pull,
        version: "library",
        isNext: false,
        programme: { position: 2 },
        lastDone: null,
      },
      { workoutId: extra, programme: null, openCount: 1, isNext: false },
    ]);
    await share({ workouts: false });
    const hidden = await call(
      "GET",
      `/trainers/me/clients/${sam}/workouts`,
      cora,
    );
    expect(hidden.body.data.sharing).toEqual({ workouts: false });
    expect(hidden.body.data.workouts[0].lastDone).toBeNull();
  });

  it("keeps copies out of the coach's Library, and the client sees only the one in use", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push, sam, cora, { status: "completed" });
    await single(push);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)]);
    const ids = async (type: string, user: string) =>
      (await call("GET", `/workouts?type=${type}`, user)).body.data.map(
        (w: Json) => w.id,
      );
    expect(await ids("mine", cora)).toEqual([push]);
    expect(await ids("assigned", sam)).toEqual([workoutId]);
  });
});

describe("the client's list after a workout is done", () => {
  const assigned = async () =>
    (await call("GET", "/workouts?type=assigned", sam)).body.data.map(
      (w: Json) => w.id,
    );

  it("still has a single workout that was changed for one time", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const id = await single(push);
    const { workoutId: once } = await saved(push, "next_time", [ex(PRESS)]);
    await programmes.linkCompletedSession(sam, once, randomUUID());
    expect((await rowOf(id)).status).toBe("completed");
    expect(await assigned()).toEqual([once]);

    // Given and changed once more: only the newest of the two.
    await single(push);
    const { workoutId: second } = await saved(push, "next_time", [ex(ROW)]);
    expect(await assigned()).toEqual([second]);
    await programmes.linkCompletedSession(sam, second, randomUUID());
    expect(await assigned()).toEqual([second]);

    // The Library one takes its place again, then their own version does.
    await single(push);
    expect(await assigned()).toEqual([push]);
    const { workoutId: own } = await saved(push, "from_now_on", [ex(PLANK)]);
    expect(await assigned()).toEqual([own]);
  });

  it("doesn't bring back old copies when the Library one is deleted", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const legs = await makeWorkout("Legs", [BENCH]);
    const once: string[] = [];
    for (const workout of [push, push, legs]) {
      await single(workout);
      const { workoutId } = await saved(workout, "next_time", [ex(PRESS)]);
      await programmes.linkCompletedSession(sam, workoutId, randomUUID());
      once.push(workoutId);
    }
    const shown = [once[1], once[2]].toSorted();
    expect((await assigned()).toSorted()).toEqual(shown);
    for (const id of [push, legs])
      await db.delete(schema.workouts).where(eq(schema.workouts.id, id));
    expect((await assigned()).toSorted()).toEqual(shown);
  });

  it("still has the Library copy when their version was never given", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push, sam, cora, { status: "completed" });
    const id = await single(push);
    await saved(push, "from_now_on", [ex(PRESS)]);
    await db
      .delete(schema.workoutAssignments)
      .where(eq(schema.workoutAssignments.id, id));
    expect(await assigned()).toEqual([push]);
  });
});

describe("a finished workout", () => {
  it("has every set planned and done, against the plan of that day", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW, PLANK]);
    await single(push);
    const session = await finish(
      push,
      [
        {
          id: BENCH,
          sets: [
            [8, 60],
            [6, 62.5],
          ],
        },
        { id: PRESS, from: ROW, sets: [[8, 40]] },
      ],
      { overallRpe: 8, userNotes: "Shoulder", loggedByUserId: cora },
    );
    // Changed since: the plan shown stays the one from then.
    await saved(push, "everyone", [ex(ROW)]);
    const res = await call("GET", finishedAt(sam, session), cora);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      sessionId: session,
      workoutId: push,
      currentWorkoutId: push,
      name: "Push",
      loggedBy: "coach",
      durationSeconds: 3600,
      setsDone: 3,
      volumeKg: 1175,
      effort: 8,
      notes: "Shoulder",
    });
    const [bench, press, plank] = res.body.data.exercises;
    expect(bench).toMatchObject({
      name: "Bench press",
      insteadOf: null,
      planned: Array(3).fill({ reps: 8, repsMax: null, durationSeconds: null }),
      sets: [
        { setNumber: 1, reps: 8, weightKg: 60, belowPlan: false },
        { setNumber: 2, reps: 6, weightKg: 62.5, belowPlan: true },
      ],
    });
    expect(press).toMatchObject({
      exerciseId: PRESS,
      insteadOf: { exerciseId: ROW, name: "Row" },
    });
    expect(press.planned).toHaveLength(3);
    expect(plank).toMatchObject({ exerciseId: PLANK, sets: [] });
    // It is the last time they did it, too.
    const { lastTime } = await open(push);
    expect(lastTime).toMatchObject({
      status: "done",
      session: { sessionId: session, currentWorkoutId: push },
    });
  });

  it("offers no change when the training plan is switched off", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const session = await finish(push, [{ id: BENCH, sets: [[8, 60]] }]);
    await switchOff("trainingPlan");
    const { status, body } = await call("GET", finishedAt(sam, session), cora);
    expect(status).toBe(200);
    expect(body.data.currentWorkoutId).toBeNull();
  });

  it("is held against the plan their phone had, when it missed a swap", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await single(push);
    await saved(push, "everyone", [ex(PRESS), ex(ROW)]);
    const now = { startedAt: new Date(), completedAt: new Date() };
    const read = async (session: string) =>
      (
        await call("GET", finishedAt(sam, session), cora)
      ).body.data.exercises.map((e: Json) => [e.name, e.planned?.length]);
    const stale = await finish(push, [{ id: BENCH, sets: [[8, 60]] }], now);
    expect(await read(stale)).toEqual([
      ["Bench press", 3],
      ["Row", 3],
    ]);
    // They haven't seen the change, so it is still marked.
    const seen = await call("GET", `/workouts/${push}`, sam);
    expect(seen.body.data.coachChange.exerciseIds).toEqual([PRESS]);
    // One of their own besides the plan doesn't bring an old plan back.
    const extra = await finish(
      push,
      [
        { id: PRESS, sets: [[8, 40]] },
        { id: PLANK, sets: [[1, 0]] },
      ],
      now,
    );
    expect(await read(extra)).toEqual([
      ["Press", 3],
      ["Plank", undefined],
      ["Row", 3],
    ]);
  });

  it("keeps a coach's own exercise open to the client who did it, and to nobody else", async () => {
    const own = randomUUID();
    await insert(schema.exercises, {
      id: own,
      name: "Cora special",
      createdBy: cora,
    });
    const push = await makeWorkout("Push", [own]);
    await single(push);
    await single(push, mia);
    const done = [{ id: own, sets: [[8, 40]] as [number, number][] }];
    await finish(push, done);
    await finish(null, [{ id: OTTOS, sets: [[8, 40]] }]);
    await saved(push, "everyone", [ex(PRESS)]);
    const hidden = (user: string, id: string) =>
      new ExerciseRepository().findUnreadableExerciseIds(user, [id]);
    expect(await hidden(sam, own)).toEqual([]);
    expect(await hidden(mia, own)).toEqual([own]);
    // Doing it doesn't show an exercise of someone who never coached them.
    expect(await hidden(sam, OTTOS)).toEqual([OTTOS]);
  });

  it("has no plan once the workout is gone, and counts sets without a weight", async () => {
    const session = await finish(randomUUID(), [{ id: PLANK, sets: [[1, 5]] }]);
    const [plank] = await db
      .select()
      .from(schema.sessionExercises)
      .where(eq(schema.sessionExercises.sessionId, session));
    await insert(schema.exerciseSets, {
      sessionExerciseId: plank!.id,
      setNumber: 2,
      durationSeconds: 60,
      isCompleted: true,
    });
    const { body } = await call("GET", finishedAt(sam, session), cora);
    expect(body.data).toMatchObject({
      setsDone: 2,
      volumeKg: 5,
      exercises: [{ planned: null, sets: [{}, { durationSeconds: 60 }] }],
    });
  });

  it("has no plan for one done without a workout", async () => {
    const session = await finish(null, [{ id: BENCH, sets: [[5, 50]] }]);
    const { body } = await call("GET", finishedAt(sam, session), cora);
    expect(body.data).toMatchObject({
      workoutId: null,
      currentWorkoutId: null,
      loggedBy: "client",
      exercises: [{ planned: null, sets: [{ belowPlan: false }] }],
    });
  });

  it("respects what the client shares and what is switched on", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const session = await finish(push, [{ id: BENCH, sets: [[8, 60]] }]);
    await share({ workouts: false });
    const hidden = await call("GET", finishedAt(sam, session), cora);
    expect(hidden.status).toBe(403);
    expect(hidden.body).toMatchObject({ code: "not_shared", area: "workouts" });
    expect((await open(push)).lastTime).toEqual({
      status: "not_shared",
      session: null,
    });
    await share({});
    await switchOff("workoutLogging");
    const off = await call("GET", finishedAt(sam, session), cora);
    expect(off.status).toBe(403);
    expect(off.body.code).toBe("workout_logging_off");
  });

  it("is only the finished ones of that client, and the plain route stays the owner's", async () => {
    const mine = await finish(null, [{ id: BENCH, sets: [[8, 60]] }]);
    const mias = await finish(null, [{ id: BENCH, sets: [[8, 60]] }], {
      client: mia,
    });
    const going = await finish(null, [], { status: "in_progress" });
    for (const id of [mias, going, randomUUID()]) {
      const res = await call("GET", finishedAt(sam, id), cora);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("workout_session_not_found");
    }
    expect((await call("GET", `/sessions/${mine}`, sam)).status).toBe(200);
    expect((await call("GET", `/sessions/${mine}`, cora)).status).not.toBe(200);
  });

  it("records each time a coach looks", async () => {
    const session = await finish(null, [{ id: BENCH, sets: [[8, 60]] }]);
    await call("GET", finishedAt(sam, session), cora);
    const seen = await db.select().from(schema.clientDataAccessLog);
    expect(seen).toMatchObject([{ trainerId: cora, clientId: sam }]);
  });
});

describe("a dated programme, and one that is timed", () => {
  it("opens today's first, and one with a range or a time shows its plan", async () => {
    const push = await makeWorkout("Push", [BENCH, PLANK]);
    const dated = { programAssignmentId: null };
    await single(push, sam, cora, { ...dated, dueDate: "2020-01-01" });
    const later = await single(push, sam, cora, {
      ...dated,
      dueDate: "2099-01-01",
    });
    expect((await open(push)).assignmentId).toBe(later);
    const today = await single(push, sam, cora, {
      ...dated,
      dueDate: new Date().toISOString().slice(0, 10),
    });
    expect((await open(push)).assignmentId).toBe(today);

    await saved(push, "everyone", [
      ex(BENCH, { setTargets: [{ reps: 8, repsMax: 10 }, { reps: 6 }] }),
      ex(PLANK, { targetSets: 1, targetDurationSeconds: 60 }),
      ex(ROW, { targetSets: null, targetRepsMin: 6, targetRepsMax: 8 }),
    ]);
    const session = await finish(push, [{ id: BENCH, sets: [] }], {
      startedAt: null,
      completedAt: null,
      name: null,
      overallRpe: null,
      difficultyRanking: 6,
    });
    const { body } = await call("GET", finishedAt(sam, session), cora);
    expect(body.data).toMatchObject({
      name: "Push",
      startedAt: null,
      completedAt: null,
      effort: 6,
      volumeKg: 0,
    });
    expect(body.data.exercises.map((e: Json) => e.planned)).toEqual([
      [
        { reps: 8, repsMax: 10, durationSeconds: null },
        { reps: 6, repsMax: null, durationSeconds: null },
      ],
      [{ reps: null, repsMax: null, durationSeconds: 60 }],
      [{ reps: 6, repsMax: 8, durationSeconds: null }],
    ]);
  });

  it("says when the client is doing it now", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    expect((await open(push)).trainingNow).toBe(false);
    await finish(push, [], { status: "in_progress", startedAt: new Date() });
    expect((await open(push)).trainingNow).toBe(true);
    await share({ workouts: false });
    expect((await open(push)).trainingNow).toBe(false);
  });

  it("lists nothing for a client with nothing", async () => {
    expect(await list()).toEqual([]);
  });
});

describe("exercises the client did before", () => {
  it("has each one with a done set in a finished workout, and only theirs", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    expect((await open(push)).doneExerciseIds).toEqual([]);
    const set: [number, number][] = [[8, 60]];
    await finish(push, [
      { id: BENCH, sets: set },
      { id: ROW, sets: set },
    ]);
    const second = await finish(null, [
      { id: BENCH, sets: [...set, ...set] },
      { id: PLANK, sets: [] },
    ]);
    // Only in one not finished, only with a set not done, and only Mia's.
    await finish(push, [{ id: PRESS, sets: set }], { status: "in_progress" });
    const [plank] = await db
      .select()
      .from(schema.sessionExercises)
      .where(
        and(
          eq(schema.sessionExercises.sessionId, second),
          eq(schema.sessionExercises.exerciseId, PLANK),
        ),
      );
    await insert(schema.exerciseSets, {
      sessionExerciseId: plank!.id,
      setNumber: 1,
      reps: 1,
      isCompleted: false,
    });
    await finish(null, [{ id: OTTOS, sets: set }], { client: mia });
    expect((await open(push)).doneExerciseIds.toSorted()).toEqual(
      [BENCH, ROW].toSorted(),
    );
  });

  it("is empty when the client doesn't share, or logging is off", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    await finish(push, [{ id: BENCH, sets: [[8, 60]] }]);
    await share({ workouts: false });
    expect((await open(push)).doneExerciseIds).toEqual([]);
    await share({});
    expect((await open(push)).doneExerciseIds).toEqual([BENCH]);
    await switchOff("workoutLogging");
    expect((await open(push)).doneExerciseIds).toEqual([]);
  });
});

describe("who may", () => {
  it("answers 403 to a client, an unlinked coach, a former coach and another client's coach", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const session = await finish(push, [{ id: BENCH, sets: [[8, 60]] }]);
    const { revision } = await open(push);
    const former = randomUUID();
    const unlinked = randomUUID();
    await insert(schema.profiles, [
      { id: former, fullName: "Fay", role: "personal_trainer" },
      { id: unlinked, fullName: "Una", role: "physiotherapist" },
    ]);
    await insert(schema.ptClientRelationships, {
      trainerId: former,
      clientId: sam,
      status: "terminated",
      isAiTrainer: false,
    });
    const requests: [string, string, object?][] = [
      ["GET", `/trainers/me/clients/${sam}/workouts`],
      ["GET", at(sam, push)],
      [
        "PUT",
        at(sam, push),
        { revision, reach: "from_now_on", exercises: [ex(PRESS)] },
      ],
      ["DELETE", `${at(sam, push)}/version?revision=${revision}`],
      ["GET", finishedAt(sam, session)],
    ];
    for (const [method, path, body] of requests) {
      for (const [user, code] of [
        [sam, "not_a_trainer"],
        [mia, "not_a_trainer"],
        [unlinked, "not_your_client"],
        [former, "not_your_client"],
        [otto, "not_your_client"],
      ] as const) {
        const res = await call(method, path, user, body);
        expect([method, path, res.status, res.body.code]).toEqual([
          method,
          path,
          403,
          code,
        ]);
      }
      expect((await call(method, path, null, body)).status).toBe(401);
    }
    expect(await copies()).toHaveLength(0);
    expect(await notices()).toHaveLength(0);
  });

  it("never opens another client's workout or version, or another coach's", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const ottos = await makeWorkout("Otto's", [BENCH], otto);
    await single(push);
    await single(push, mia);
    // Sam has a second coach.
    await insert(schema.ptClientRelationships, {
      trainerId: otto,
      clientId: sam,
      status: "active",
      isAiTrainer: false,
    });
    await single(ottos, sam, otto);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)], {
      client: mia,
    });
    for (const id of [workoutId, ottos, randomUUID()]) {
      const res = await call("GET", at(sam, id), cora);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("workout_not_on_plan");
      const put = await save(id, "from_now_on", [ex(ROW)], { revision: "x" });
      expect(put.status).toBe(404);
    }
    expect((await list()).map((w) => w.workoutId)).toEqual([push]);
    expect((await list(sam, otto)).map((w) => w.workoutId)).toEqual([ottos]);
  });

  it("needs the training plan switched on", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const { revision } = await open(push);
    await switchOff("trainingPlan");
    for (const [method, path, body] of [
      ["GET", `/trainers/me/clients/${sam}/workouts`],
      ["GET", at(sam, push)],
      [
        "PUT",
        at(sam, push),
        { revision, reach: "from_now_on", exercises: [ex(PRESS)] },
      ],
      ["DELETE", `${at(sam, push)}/version?revision=${revision}`],
    ] as [string, string, object?][]) {
      const res = await call(method, path, cora, body);
      expect([res.status, res.body.code]).toEqual([403, "training_plan_off"]);
    }
  });

  it("stops a save when the link ends in between", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const { ClientWorkoutsRepository } =
      await import("../clientWorkoutsRepository");
    await db
      .update(schema.ptClientRelationships)
      .set({ status: "terminated" })
      .where(eq(schema.ptClientRelationships.id, rel.sam));
    const res = await new ClientWorkoutsRepository().save({
      trainerId: cora,
      clientId: sam,
      language: "en",
      workoutId: push,
      revision: "x",
      reach: "from_now_on",
      exercises: [ex(PRESS)],
      alsoSwap: [],
    });
    expect(res).toEqual({ ok: false, refusal: { code: "not_your_client" } });
  });
});

describe("what a save refuses", () => {
  it("409 when the workout changed since it was opened, whoever's change it was", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const { revision } = await open(push);
    await saved(push, "everyone", [ex(PRESS)]);
    const stale = await save(push, "from_now_on", [ex(ROW)], { revision });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("workout_changed");
    expect(await copies()).toHaveLength(0);
    // Swapped for another version meanwhile.
    const second = (await open(push)).revision;
    await saved(push, "from_now_on", [ex(ROW)]);
    const moved = await save(push, "from_now_on", [ex(PLANK)], {
      revision: second,
    });
    expect(moved.body.code).toBe("workout_changed");
  });

  it("nothing changed, reps the wrong way round, or an exercise the coach can't use", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const none = await save(push, "from_now_on", [ex(BENCH)]);
    expect([none.status, none.body.code]).toEqual([422, "no_changes"]);
    const reps = await save(push, "from_now_on", [
      ex(BENCH),
      ex(ROW, { targetRepsMin: 12, targetRepsMax: 8 }),
    ]);
    expect(reps.body).toMatchObject({ code: "invalid_reps_range", index: 1 });
    const theirs = await save(push, "from_now_on", [ex(OTTOS)]);
    expect(theirs.status).toBe(422);
    expect(theirs.body).toMatchObject({
      code: "exercise_not_found",
      exerciseIds: [OTTOS],
    });
    const empty = await save(push, "from_now_on", []);
    expect(empty.status).toBe(422);
    expect(await copies()).toHaveLength(0);
  });

  it("allows an exercise that was already in the workout", async () => {
    const push = await makeWorkout("Push", [OTTOS, BENCH]);
    await single(push);
    await saved(push, "from_now_on", [ex(OTTOS), ex(ROW)]);
  });
});

describe("telling the client", () => {
  const channelId = `coach-${rel.sam}`;
  const SECRET = "stream-secret";
  const reply = (changeId: unknown, sender = cora) => {
    vi.stubEnv("STREAM_API_KEY", "key");
    vi.stubEnv("STREAM_API_SECRET", SECRET);
    const raw = JSON.stringify({
      type: "message.new",
      channel_type: "coaching",
      channel_id: channelId,
      message: {
        id: randomUUID(),
        type: "regular",
        text: "Swapped it",
        user: { id: sender },
        workout_change_id: changeId,
      },
    });
    return handleStreamWebhook(
      new Request("http://localhost/chat/stream-webhook", {
        method: "POST",
        body: raw,
        headers: {
          "x-signature": createHmac("sha256", SECRET).update(raw).digest("hex"),
        },
      }),
      new NotificationDispatcher(),
    );
  };
  const runHeld = (now = new Date(Date.now() + REPLY_WINDOW_MS + 1000)) =>
    heldPushesJob.run({ now, dispatcher: new NotificationDispatcher() });
  const change = async (more: Record<string, unknown> = {}) => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    return saved(push, "from_now_on", [ex(PRESS)], more);
  };
  beforeEach(() =>
    insert(schema.chatChannels, {
      relationshipId: rel.sam,
      streamChannelId: channelId,
      trainerId: cora,
      clientId: sam,
      state: "active",
    }),
  );
  const held = () =>
    db
      .select()
      .from(schema.notifications)
      .where(isNotNull(schema.notifications.pushHeldUntil));

  it("once for each save, straight away without a reply", async () => {
    const { workoutId, changeId } = await change();
    expect(await notices()).toMatchObject([
      {
        userId: sam,
        relatedEntityId: changeId,
        data: { deepLink: `/workouts/${workoutId}` },
      },
    ]);
    expect(holder.pushed).toMatchObject([
      {
        to: sam,
        title: "Your coach changed a workout",
        body: "Cora changed one of your workouts",
      },
    ]);
    expect(await runHeld()).toEqual({ sent: 0 });
  });

  it("not twice when the reply says the same", async () => {
    const { changeId } = await change({ replyFollows: true });
    expect(holder.pushed).toEqual([]);
    expect((await reply(changeId)).status).toBe(200);
    expect(await held()).toHaveLength(0);
    const own = (await notices()).find((n) => n.relatedEntityId === changeId);
    expect(own).toMatchObject({ isRead: true });
    expect(await runHeld()).toEqual({ sent: 0 });
    expect(holder.pushed).toEqual([]);
  });

  it("not for earlier changes either, when one reply follows several", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await single(push);
    const save = (id: string) =>
      saved(push, "from_now_on", [ex(id)], { replyFollows: true });
    const first = await save(PRESS);
    await new Promise((done) => setTimeout(done, 5));
    const second = await save(ROW);
    await new Promise((done) => setTimeout(done, 5));
    const third = await save(PLANK);
    await reply(second.changeId);
    // One saved after the change the reply is about still waits for its own.
    expect((await held()).map((n) => n.relatedEntityId)).toEqual([
      third.changeId,
    ]);
    const read = (await notices()).filter((n) => n.isRead);
    expect(read.map((n) => n.relatedEntityId)).toEqual(
      expect.arrayContaining([first.changeId, second.changeId]),
    );
    expect(await runHeld()).toEqual({ sent: 1 });
    expect(holder.pushed).toHaveLength(1);
  });

  it("by push after all when no reply comes, once", async () => {
    await change({ replyFollows: true });
    expect(await runHeld(new Date())).toEqual({ sent: 0 });
    expect(await runHeld()).toEqual({ sent: 1 });
    expect(await runHeld()).toEqual({ sent: 0 });
    expect(holder.pushed).toHaveLength(1);
  });

  it("only lets that coach's own message about that change stop it", async () => {
    await change({ replyFollows: true });
    await insert(schema.trainerActionsAudit, {
      id: rel.ella,
      trainerId: otto,
      clientId: ella,
      actionType: "workout_swapped",
      targetTable: "workouts",
      targetRowId: BENCH,
      payload: {},
    });
    for (const id of [undefined, 5, "nope", randomUUID(), rel.ella])
      expect((await reply(id)).status).toBe(200);
    expect(await held()).toHaveLength(1);
  });

  it("doesn't let one coach's message stop another coach's push", async () => {
    const changeId = randomUUID();
    await insert(schema.trainerActionsAudit, {
      id: changeId,
      trainerId: otto,
      clientId: sam,
      actionType: "workout_swapped",
      targetTable: "workouts",
      targetRowId: BENCH,
      payload: {},
    });
    await insert(schema.notifications, {
      userId: sam,
      type: "workout_assigned",
      title: "t",
      relatedEntityType: "workout_change",
      relatedEntityId: changeId,
      isRead: false,
      pushHeldUntil: new Date(),
    });
    await reply(changeId);
    expect(await held()).toHaveLength(1);
  });

  it("keeps the message working when the change can't be looked up", async () => {
    const { noteChangeReply } = await import("../changeNotice");
    vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = null;
    await expect(
      noteChangeReply({ trainerId: cora, clientId: sam }, randomUUID()),
    ).resolves.toBeUndefined();
    holder.db = db;
  });
});

describe("Changed by your coach", () => {
  const seen = async (workoutId: string, user = sam) =>
    (await call("GET", `/workouts/${workoutId}`, user)).body.data.coachChange;

  it("marks what changed until the client has done it", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await single(push);
    expect(await seen(push)).toBeUndefined();
    const { workoutId } = await saved(push, "from_now_on", [
      ex(PRESS),
      ex(ROW),
    ]);
    expect(await seen(workoutId)).toEqual({
      coachId: cora,
      coachName: "Cora",
      exerciseIds: [PRESS],
    });
    expect(await seen(workoutId, cora)).toBeUndefined();
    await finish(workoutId, [{ id: PRESS, sets: [[8, 40]] }], {
      startedAt: new Date(),
      completedAt: new Date(),
    });
    expect(await seen(workoutId)).toBeUndefined();
  });

  it("also for a change to the Library copy", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await single(push);
    await finish(push, [{ id: BENCH, sets: [[8, 60]] }]);
    await saved(push, "everyone", [ex(BENCH), ex(ROW, { targetSets: 5 })]);
    expect(await seen(push)).toMatchObject({ exerciseIds: [ROW] });
  });
});

describe("the coach's list of changes", () => {
  it("says what changed in which workout", async () => {
    const push = await makeWorkout("Push", [BENCH, ROW]);
    await single(push);
    await saved(push, "from_now_on", [ex(PRESS), ex(ROW)]);
    await saved(push, "from_now_on", [ex(PRESS), ex(ROW), ex(PLANK)]);
    const { ClientSectionsRepository } =
      await import("../../coaching/clientSections/clientSectionsRepository");
    const rows = await new ClientSectionsRepository().coachChanges(cora, sam);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "workout_swapped",
          fromName: "Bench press",
          name: "Press",
          workoutName: "Push",
          changes: [expect.objectContaining({ kind: "swapped" })],
        }),
        expect.objectContaining({
          fromName: "Push",
          name: "Push",
          changes: [{ kind: "added", exerciseId: PLANK, name: "Plank" }],
        }),
      ]),
    );
    expect(
      await new ClientSectionsRepository().coachChanges(otto, sam),
    ).toEqual([]);
  });
});

describe("a workout finished after the coach changed it", () => {
  it("counts for the client's version, and keeps what was done", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const id = await single(push);
    await saved(push, "from_now_on", [ex(PRESS)]);
    const session = randomUUID();
    await programmes.linkCompletedSession(sam, push, session);
    expect(await rowOf(id)).toMatchObject({
      status: "completed",
      completedSessionId: session,
      workoutId: push,
    });
  });

  it("is the one that was due, not next week's of the same workout", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const today = new Date().toISOString().slice(0, 10);
    const due = await single(push, sam, cora, { dueDate: today });
    const later = await single(push, sam, cora, { dueDate: "2099-01-01" });
    await saved(push, "next_time", [ex(PRESS)]);
    await programmes.linkCompletedSession(sam, push, randomUUID());
    expect(await rowOf(due)).toMatchObject({
      status: "completed",
      workoutId: push,
    });
    expect((await rowOf(later)).status).toBe("assigned");
    expect(await openRows()).toHaveLength(1);
    // Nothing else due: doing next week's early counts for next week's.
    await programmes.linkCompletedSession(sam, push, randomUUID());
    expect((await rowOf(later)).status).toBe("completed");
  });

  it("is also the one that was due after two changes", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const today = new Date().toISOString().slice(0, 10);
    const due = await single(push, sam, cora, { dueDate: today });
    const later = await single(push, sam, cora, { dueDate: "2099-01-01" });
    await saved(push, "from_now_on", [ex(PRESS)]);
    await saved(push, "next_time", [ex(ROW)]);
    await programmes.linkCompletedSession(sam, push, randomUUID());
    expect((await rowOf(due)).status).toBe("completed");
    expect((await rowOf(later)).status).toBe("assigned");
  });

  it("leaves a change to the next one only for next time, unless it's all there is", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const first = await single(push);
    const { workoutId: once } = await saved(push, "next_time", [ex(PRESS)]);
    const { workoutId: own } = await saved(push, "from_now_on", [ex(ROW)]);
    expect((await rowOf(first)).workoutId).toBe(own);
    // `once` is no longer open, so doing the Library one takes the version.
    await programmes.linkCompletedSession(sam, once, randomUUID());
    expect((await rowOf(first)).status).toBe("completed");

    const next = await single(own);
    await saved(push, "next_time", [ex(PLANK)]);
    await programmes.linkCompletedSession(sam, push, randomUUID());
    expect(await rowOf(next)).toMatchObject({
      status: "completed",
      workoutId: push,
    });
  });
});

describe("giving or swapping in a workout the client has a version of", () => {
  const links = async () => (await notices()).map((n) => n.data?.deepLink);

  it("gives the version, and the alert opens it", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const legs = await makeWorkout("Legs", [ROW]);
    await single(legs);
    const { workoutId: own } = await saved(legs, "from_now_on", [ex(PLANK)]);
    await db.delete(schema.notifications);
    const body = { workoutId: legs, showInPlan: true, showInLibrary: true };
    const given = await assignClientWorkoutOnBehalf({
      trainerId: cora,
      clientId: sam,
      body: body as never,
    });
    expect(given).toMatchObject({ ok: true, assignment: { workoutId: own } });
    expect(await links()).toEqual([`/workouts/${own}`]);

    await db.delete(schema.notifications);
    const assignmentId = await single(push);
    const swap = (workoutId: string) =>
      swapClientWorkoutOnBehalf({
        trainerId: cora,
        clientId: sam,
        assignmentId,
        body: { workoutId } as never,
      });
    expect(await swap(legs)).toMatchObject({
      ok: true,
      assignment: { workoutId: own },
    });
    expect(await links()).toEqual([`/workouts/${own}`]);
    // The same request sent twice is still the same swap.
    expect(await swap(legs)).toMatchObject({
      ok: false,
      body: { code: "same_workout" },
    });
    // Where the version stands in for that workout, the Library copy is meant.
    const { id } = (await openRows()).find(
      (r) => r.swappedFromWorkoutId === legs,
    )!;
    const back = () => programmes.swapAssignment(cora, sam, id, legs);
    expect(await back()).toMatchObject({ assignment: { workoutId: legs } });
    expect(await back()).toEqual({ result: "same_workout" });
  });

  it("also for the rest of a programme", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const legs = await makeWorkout("Legs", [ROW]);
    await single(legs);
    const { workoutId: own } = await saved(legs, "from_now_on", [ex(PLANK)]);
    await giveProgramme(await makeProgramme([push]));
    const next = (await openRows()).find((r) => r.programAssignmentId)!;
    await db.delete(schema.notifications);
    const res = await swapClientProgrammeWorkoutOnBehalf({
      trainerId: cora,
      clientId: sam,
      programAssignmentId: next.programAssignmentId!,
      body: { fromAssignmentId: next.id, toWorkoutId: legs },
    });
    expect(res.ok).toBe(true);
    expect((await rowOf(next.id)).workoutId).toBe(own);
    expect(await links()).toEqual([`/workouts/${own}`]);
  });
});

describe("Quick edit from apps before this", () => {
  const programmeOf = async () =>
    (await openRows()).find((r) => r.programAssignmentId)!;

  it("becomes the client's version, so top-ups keep it", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await giveProgramme(await makeProgramme([push]));
    const next = await programmeOf();
    const copy = await makeWorkout("Push", [PRESS], cora, {
      showInOwnerLibrary: false,
      createdAt: new Date(),
    });
    const res = await programmes.swapProgrammeWorkouts(
      cora,
      sam,
      next.programAssignmentId!,
      next.id,
      copy,
    );
    expect(res.result).toBe("swapped");
    expect(await copies()).toMatchObject([
      { workoutId: copy, libraryWorkoutId: push, scope: "ongoing" },
    ]);
    // Edited again the old way: the new copy takes over.
    const second = await makeWorkout("Push", [ROW], cora, {
      showInOwnerLibrary: false,
      createdAt: new Date(),
    });
    await programmes.swapProgrammeWorkouts(
      cora,
      sam,
      next.programAssignmentId!,
      next.id,
      second,
    );
    await programmes.linkCompletedSession(sam, second, randomUUID());
    await programmes.ensureMaterializedForClient(sam, TODAY);
    expect(new Set((await openRows()).map((r) => r.workoutId))).toEqual(
      new Set([second]),
    );
    expect(
      (await copies()).map((c) => [c.workoutId, c.scope]).toSorted(),
    ).toEqual(
      [
        [copy, "retired"],
        [second, "ongoing"],
      ].toSorted(),
    );
  });

  it("for one workout is that one's; another Library workout is no version", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const other = await makeWorkout("Other", [ROW]);
    const id = await single(push);
    await programmes.swapAssignment(cora, sam, id, other);
    expect(await copies()).toHaveLength(0);
    const copy = await makeWorkout("Other", [PRESS], cora, {
      showInOwnerLibrary: false,
      createdAt: new Date(),
    });
    await programmes.swapAssignment(cora, sam, id, copy);
    expect(await copies()).toMatchObject([
      { workoutId: copy, libraryWorkoutId: other, scope: "once" },
    ]);
  });

  it("isn't a version when someone else has the workout or a programme does", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const hidden = { showInOwnerLibrary: false, createdAt: new Date() };
    const shared = await makeWorkout("Push", [PRESS], cora, hidden);
    const planned = await makeWorkout("Push", [PRESS], cora, hidden);
    await single(shared, mia);
    await makeProgramme([planned]);
    const id = await single(push);
    await programmes.swapAssignment(cora, sam, id, shared);
    await programmes.swapAssignment(cora, sam, id, planned);
    expect(await copies()).toHaveLength(0);
  });
});

describe("cleaning up (PER-231)", () => {
  const inDays = (days: number) => new Date(Date.now() + days * DAY);
  const later = inDays(KEEP_UNUSED_DAYS + 8);
  const clean = (now = later) =>
    clientCopiesJob.run({ now, dispatcher: new NotificationDispatcher() });
  const exists = async (id: string) =>
    (await db.select().from(schema.workouts).where(eq(schema.workouts.id, id)))
      .length === 1;

  it("removes a copy nothing uses, after a while, and nothing else", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const hidden = await makeWorkout("Hidden", [ROW], cora, {
      showInOwnerLibrary: false,
    });
    await single(push);
    const { workoutId } = await saved(push, "from_now_on", [ex(PRESS)]);
    expect(await clean()).toEqual({ deleted: 0 });
    const { revision } = await open(push);
    await call(
      "DELETE",
      `${at(sam, push)}/version?revision=${encodeURIComponent(revision)}`,
      cora,
    );
    expect(await clean(new Date())).toEqual({ deleted: 0 });
    expect(await clean()).toEqual({ deleted: 1 });
    expect(await exists(workoutId)).toBe(false);
    expect(await copies()).toHaveLength(0);
    expect(await exists(push)).toBe(true);
    // Not one of ours: a coach's hidden workout is left alone.
    expect(await exists(hidden)).toBe(true);
  });

  it("never removes one a past workout refers to, a programme brings back, or a setup came from", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    await giveProgramme(await makeProgramme([push]));
    const { workoutId: own } = await saved(push, "from_now_on", [ex(PRESS)]);
    const { workoutId: once } = await saved(push, "next_time", [ex(ROW)]);
    const session = await finish(once, [{ id: ROW, sets: [[8, 40]] }]);
    // Nothing open any more; the programme is still ongoing.
    await db.delete(schema.workoutAssignments);
    expect(await clean()).toEqual({ deleted: 0 });
    expect(await exists(own)).toBe(true);

    await db.update(schema.programAssignments).set({ status: "completed" });
    const child = await makeWorkout("Hotel", [ROW], cora, {
      parentWorkoutId: own,
    });
    expect(await clean()).toEqual({ deleted: 0 });
    await db.delete(schema.workouts).where(eq(schema.workouts.id, child));
    expect(await clean(inDays(2 * KEEP_UNUSED_DAYS + 16))).toEqual({
      deleted: 1,
    });
    expect(await exists(own)).toBe(false);
    // Their history still has its workout.
    expect(await exists(once)).toBe(true);
    const { body } = await call("GET", finishedAt(sam, session), cora);
    expect(body.data.workoutId).toBe(once);
  });
});

describe("cleaning up a copy that was in use for long", () => {
  it("keeps it for the full time after its last use, however it stopped", async () => {
    const push = await makeWorkout("Push", [BENCH]);
    const id = await single(push);
    const { workoutId } = await saved(push, "next_time", [ex(PRESS)]);
    const day = (n: number) =>
      clientCopiesJob.run({
        now: new Date(Date.now() + n * DAY),
        dispatcher: new NotificationDispatcher(),
      });
    // In use for 100 days, then its only workout is taken away.
    for (let n = 1; n <= 100; n++) expect(await day(n)).toEqual({ deleted: 0 });
    await db
      .delete(schema.workoutAssignments)
      .where(eq(schema.workoutAssignments.id, id));
    let gone = 0;
    for (let n = 101; !gone; n++)
      if ((await day(n)).deleted === 1) gone = n - 100;
    expect(gone).toBeGreaterThanOrEqual(KEEP_UNUSED_DAYS);
    expect(gone).toBeLessThanOrEqual(KEEP_UNUSED_DAYS + 9);
    expect(await exercisesOf(workoutId)).toEqual([]);
  });
});

describe("the migration, on the copies Quick edit already made", () => {
  it("marks only those it can tell, by what happened to them", async () => {
    const at0 = new Date("2026-12-01T10:00:00Z");
    const push = await makeWorkout("Push", [BENCH]);
    const copyOf = (name: string, seconds: number, more: object = {}) =>
      makeWorkout(name, [PRESS], cora, {
        showInOwnerLibrary: false,
        createdAt: new Date(at0.getTime() + seconds * 1000),
        ...more,
      });
    const swap = (toWorkoutId: string, seconds: number, table: string) =>
      insert(schema.trainerActionsAudit, {
        trainerId: cora,
        clientId: sam,
        actionType: "workout_swapped",
        targetTable: table,
        targetRowId: randomUUID(),
        payload: { fromWorkoutId: push, toWorkoutId, slotWorkoutId: push },
        createdAt: new Date(at0.getTime() + seconds * 1000),
      });
    const older = await copyOf("Push", 0);
    const newer = await copyOf("Push", 100);
    const once = await copyOf("Push", 200);
    const renamed = await copyOf("Legs", 300);
    const slow = await copyOf("Push", 400);
    const shared = await copyOf("Push", 1000);
    const library = await copyOf("Push", 1100, { showInOwnerLibrary: true });
    await swap(older, 5, "program_assignments");
    await swap(newer, 105, "program_assignments");
    await swap(once, 205, "workout_assignments");
    await swap(renamed, 305, "program_assignments");
    await swap(slow, 800, "program_assignments");
    await swap(shared, 1005, "program_assignments");
    await swap(library, 1105, "program_assignments");
    await single(newer);
    await single(once);
    await single(shared, mia);
    await pg.exec(sqlFile("migrations", MIGRATION));
    await pg.exec(sqlFile("migrations", MIGRATION));
    expect(
      (await copies())
        .map((c) => [c.workoutId, c.scope, c.libraryWorkoutId])
        .toSorted(),
    ).toEqual(
      [
        [older, "retired", push],
        [newer, "ongoing", push],
        [once, "once", push],
      ].toSorted(),
    );
  });
});

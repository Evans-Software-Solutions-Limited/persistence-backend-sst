import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { and, eq, is, SQL } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import * as schema from "@persistence/db/schema";

/**
 * PER-108 (BE-A1) — design A's D7 tests, run against the REAL migration on
 * PGlite through the real HTTP handlers. Only the edges are stubbed: the JWT
 * (bearer token = user id), push delivery, and the subscription seat
 * evaluator (its own suite covers the tier maths; here a coach is either
 * "full" or not).
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));
vi.mock("@persistence/db", async (original) => ({
  ...(await original<object>()),
  getDb: () => holder.db,
}));

vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

const push = vi.hoisted(() => ({
  createAndDispatch: null as unknown as Mock<
    (userId: string, input: Record<string, unknown>) => Promise<unknown>
  >,
  dispatchExisting: null as unknown as Mock<
    (userId: string, row: Record<string, unknown>) => Promise<void>
  >,
}));
vi.mock("../../notifications/push/notificationDispatcher", () => {
  push.createAndDispatch = vi.fn(async () => ({}));
  push.dispatchExisting = vi.fn(async () => {});
  return {
    NotificationDispatcher: class {
      createAndDispatch = push.createAndDispatch;
      dispatchExisting = push.dispatchExisting;
    },
  };
});

// The invite email (Resend). Recorded, never sent.
const mail = vi.hoisted(() => ({
  send: null as unknown as ReturnType<typeof vi.fn>,
}));
vi.mock("../../leads/resendClient", async (original) => {
  mail.send = vi.fn(async () => {});
  return { ...(await original<object>()), sendEmail: mail.send };
});

// The invite delivery queue (SQS). Messages are kept here; `drainInvites`
// hands them to the real worker, the way the queue would.
const queue = vi.hoisted(() => ({
  sent: [] as Array<{ trainerId: string; profileId: string; code: string }>,
  send: null as unknown as ReturnType<typeof vi.fn>,
}));
vi.mock("../clientInviteQueue", async (original) => {
  queue.send = vi.fn(async (message: (typeof queue.sent)[number]) => {
    queue.sent.push(message);
  });
  return {
    ...(await original<object>()),
    sqsClientInviteQueue: { send: queue.send },
  };
});

const seats = vi.hoisted(() => ({ full: new Set<string>() }));
vi.mock("../../trainers/seats/trainerSeats", async (original) => {
  const { EntitlementError } =
    await import("../../entitlement/assertEntitlement");
  const deny = {
    allowed: false as const,
    reason: "limit" as const,
    currentTier: "individual_trainer" as const,
    upgradeTo: "coach" as const,
    upgradePriceMonthly: 30,
  };
  return {
    ...(await original<object>()),
    evaluateTrainerJoinSeat: async (id: string) =>
      seats.full.has(id) ? deny : { allowed: true },
    assertTrainerCanInvite: async (id: string) => {
      if (seats.full.has(id))
        throw new EntitlementError(deny, "trainer_clients");
    },
    notifyTrainerClientLimitReached: vi.fn(async () => {}),
  };
});

// The roster's `data` comes from TrainerRepository.getClients (its own suite).
// Pinned here to prove `data` passes through byte-for-byte (D5).
const ROSTER = vi.hoisted(() => [
  {
    clientId: "11111111-1111-4111-8111-111111111111",
    name: "Lena",
    status: "active",
    adherence: 0.8,
  },
]);
vi.mock("../../repositories/trainerService", async () => {
  const { default: Elysia } = await import("elysia");
  return {
    TrainerService: new Elysia({ name: "TrainerServiceMock" }).decorate(
      "TrainerRepository",
      {
        isTrainer: async () => true,
        getClients: async () => ROSTER,
        getTrainerClientLimit: async () => null,
      },
    ),
  };
});

// PER-202 / PER-226: programme lines and in person / online read tables this
// database doesn't build; they're
// covered by rosterExtras' own PGlite suite.
vi.mock("../../trainers/clients/rosterExtras", () => ({
  rosterProgrammes: async () => new Map(),
  rosterDelivery: async () => new Map(),
  rosterDeliveryPlaces: async () => new Map(),
}));

import Elysia from "elysia";
import { coreErrorHandler } from "../../../shared/errorHandler";
import { coachingRoutes } from "../../coachingRoutes";
import { trainersAcceptInviteCodeHandler } from "../../trainers/invite-codes/trainersAcceptInviteCodeHandler";
import { trainersInviteCodeCreateHandler } from "../../trainers/invite-codes/trainersInviteCodeCreateHandler";
import { trainersClientsListHandler } from "../../trainers/clients/trainersClientsListHandler";
import { clientSharingHandlers } from "../../trainers/relationships/clientSharingHandlers";
import { endCoachClientRelationship } from "../../relationships/endCoachClientRelationship";
import { resolveCoachScope } from "../../relationships/resolveCoachScope";
import { resetRateLimits } from "../../leads/rateLimit";
import {
  deliverClientInvite,
  type DeliveryDeps,
} from "../clientInviteDelivery";
import { handleClientInviteEvent } from "../clientInviteWorker";
import { NotificationRepository } from "../../repositories/notificationRepository";
import {
  ClientProfileRepository,
  isUniqueViolation,
} from "../clientProfileRepository";
import {
  DEFAULT_COACH_DECLARATION_VERSION,
  currentDeclarationVersion,
} from "../declaration";
import {
  registerSetupSectionHandler,
  type SetupSectionHandler,
} from "../setupSections";
import {
  ACCOUNT_DELETION_STEPS,
  buildStatement,
} from "../../account/accountDeletionPlan";
import contract from "./fixtures/contract-1.2.0.json";

// PER-188 adds `checkIn` beside it (null: no active relationship here).
const WITH_ADHERENCE = ROSTER.map((c) => ({
  ...c,
  adherenceByArea: null,
  checkIn: null,
  // PER-202 / PER-226: programme lines and delivery, likewise empty here.
  programmes: [],
  delivery: null,
  // PER-208: the in-person place, likewise empty.
  deliveryPlace: null,
  // PER-212: per-area sharing (null: not an active relationship here).
  sharing: null,
}));

const MIGRATIONS = "../../../../../../supabase/migrations/";
const ROLLBACKS = "../../../../../../supabase/rollbacks/";
const read = (dir: string, file: string) =>
  readFile(new URL(`${dir}${file}`, import.meta.url), "utf8");
const MIGRATION = "20261120120000_coaching_relationships_client_profiles.sql";

const dialect = new PgDialect();

/** Tables the migration builds on, created from the Drizzle mirror. */
const BASE_TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachDataSharingAreas,
  // PER-123: offboarding also cancels this relationship's future bookings.
  schema.coachSessions,
  schema.coachSessionAttendees,
  schema.dataSharingConsents,
  schema.trainerClientNotes,
  schema.nutritionTargets,
  schema.notifications,
  schema.trainerActionsAudit,
  schema.workoutPrograms,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.clientAiSummaries,
  // PER-118: the offboarding teardown and the meal_plan set-up section read these.
  schema.nutritionPlans,
  schema.nutritionPlanAssignments,
  // PER-122: offboarding also removes this coach's resource assignments.
  schema.coachResources,
  schema.coachResourceAssignments,
];

function ddl(table: PgTable): string {
  const cfg = getTableConfig(table);
  const columns = cfg.columns.map((c) => {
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
    columns.push(
      `primary key (${pk.columns.map((c) => `"${c.name}"`).join(",")})`,
    );
  // Plain unique indexes only; partial ones come from the real SQL.
  for (const idx of cfg.indexes.filter(
    (i) => i.config.unique && !i.config.where,
  )) {
    const cols = idx.config.columns.map((c) =>
      "name" in c ? `"${c.name}"` : "",
    );
    if (cols.every(Boolean)) columns.push(`unique (${cols.join(",")})`);
  }
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

/** A database as it was BEFORE this migration, then (optionally) after it. */
async function baseDatabase(): Promise<PGlite> {
  const pg = await PGlite.create();
  await pg.exec(
    "create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';",
  );
  for (const table of BASE_TABLES) await pg.exec(ddl(table));
  // The Drizzle mirror already carries this migration's two columns.
  await pg.exec(
    "alter table pt_client_relationships drop column activated_at, drop column client_profile_id;",
  );
  await pg.exec(
    await read(MIGRATIONS, "20260626110000_trainer_invite_codes.sql"),
  );
  return pg;
}

const COACH_A = randomUUID();
const COACH_B = randomUUID();
const COACH_D = randomUUID();
const ATHLETE_C = randomUUID();
const ATHLETE_E = randomUUID();
const ATHLETE_F = randomUUID();

const TRUNCATE = [
  "coach_form_responses",
  "coach_form_requests",
  "coach_form_schedule_clients",
  "coach_form_schedules",
  "coach_form_versions",
  "coach_forms",
  "trainer_declarations",
  "coach_client_settings",
  "coach_client_setup_items",
  "trainer_invite_codes",
  "coach_client_profiles",
  ...BASE_TABLES.map((t) => getTableConfig(t).name),
];

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

const app = new Elysia()
  .use(coreErrorHandler)
  .use(coachingRoutes)
  .use(trainersAcceptInviteCodeHandler)
  .use(trainersInviteCodeCreateHandler)
  .use(trainersClientsListHandler)
  // PER-239 round 2: the Coach-tab sharing PUT re-stamps the consent version.
  .use(clientSharingHandlers);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function http(
  method: string,
  path: string,
  actor: string | null,
  body?: unknown,
  key?: string,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...extraHeaders,
        ...(actor ? { authorization: `Bearer ${actor}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(key ? { "idempotency-key": key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const TARGET = { dailyKcal: 2200, proteinG: 160, carbsG: 220, fatG: 70 };

async function newProfile(coach: string, extra: object = {}) {
  const res = await http("POST", "/trainers/me/client-profiles", coach, {
    displayName: "Lena",
    goal: "Run a 10k",
    privateNotes: "Knee niggle — go easy on lunges",
    ...extra,
  });
  expect(res.status).toBe(201);
  return res.json.data as Json;
}

async function declare(coach: string) {
  const res = await http("POST", "/trainers/me/declaration", coach, {
    statementVersion: currentDeclarationVersion(),
  });
  expect(res.status).toBe(200);
}

async function setUp(coach: string, profileId: string) {
  let res = await http(
    "PUT",
    `/trainers/me/client-profiles/${profileId}/setup/nutrition_target`,
    coach,
    { items: [{ config: TARGET, sortOrder: 0 }] },
  );
  expect(res.status).toBe(200);
  res = await http(
    "PUT",
    `/trainers/me/client-profiles/${profileId}/setup/welcome_message`,
    coach,
    { items: [{ config: { text: "Welcome aboard!" }, sortOrder: 0 }] },
  );
  expect(res.status).toBe(200);
  return res.json.data as Json;
}

async function invite(coach: string, profileId: string, key?: string) {
  const res = await http(
    "POST",
    `/trainers/me/client-profiles/${profileId}/invite`,
    coach,
    undefined,
    key,
  );
  expect(res.status).toBe(201);
  return res.json.data as { code: string; link: string; expiresAt: string };
}

const accept = (athlete: string, code: string) =>
  http("POST", "/trainers/accept-invite-code", athlete, {
    code,
    consent: true,
    consentVersion: "v1-2026-07",
  });

/** A ready-to-accept personal code from coach A. */
async function readyCode(coach = COACH_A) {
  const profile = await newProfile(coach);
  await setUp(coach, profile.id);
  await declare(coach);
  const { code } = await invite(coach, profile.id);
  return { profile, code };
}

const relationship = async (trainerId: string, clientId: string) =>
  (
    await db
      .select()
      .from(schema.ptClientRelationships)
      .where(
        and(
          eq(schema.ptClientRelationships.trainerId, trainerId),
          eq(schema.ptClientRelationships.clientId, clientId),
        ),
      )
  )[0];

beforeAll(async () => {
  pg = await baseDatabase();
  await pg.exec(await read(MIGRATIONS, MIGRATION));
  // PER-116: the forms set-up sections and offboarding hook read these.
  await pg.exec(await read(MIGRATIONS, "20261120235941_coach_forms.sql"));
  await pg.exec(
    await read(MIGRATIONS, "20261224181000_athlete_dismissed_forms.sql"),
  );
  // PER-117: accept, responses and sessions now write coach events.
  await pg.exec(
    "DO $$ BEGIN CREATE TYPE notification_type AS ENUM ('coach_brief'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;",
  );
  await pg.exec(
    await read(MIGRATIONS, "20261123120117_coach_events_notifications.sql"),
  );
  await pg.exec(
    await read(MIGRATIONS, "20261224182000_coach_events_dismissed_at.sql"),
  );
  // PER-150: /users/me/coaching counts resource assignments.
  await pg.exec(
    await read(MIGRATIONS, "20261123230832_progress_photos_private_media.sql"),
  );
  await pg.exec(await read(MIGRATIONS, "20261125101829_coach_resources.sql"));
  await pg.exec(
    await read(MIGRATIONS, "20261206120000_coach_resource_open_count.sql"),
  );
  db = drizzle(pg, { schema });
  holder.db = db;
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  vi.unstubAllEnvs();
  resetRateLimits();
  seats.full.clear();
  push.createAndDispatch.mockClear();
  push.dispatchExisting.mockClear();
  mail.send.mockReset();
  mail.send.mockResolvedValue(undefined);
  queue.sent.length = 0;
  queue.send.mockClear();
  await pg.exec(`truncate ${TRUNCATE.map((t) => `"${t}"`).join(",")} cascade`);
  await db.insert(schema.profiles).values([
    { id: COACH_A, fullName: "Ellie", role: "personal_trainer" },
    { id: COACH_B, fullName: "Marcus", role: "physiotherapist" },
    { id: COACH_D, fullName: "Dana", role: "personal_trainer" },
    { id: ATHLETE_C, fullName: "Chris", role: "user" },
    { id: ATHLETE_E, fullName: "Lena Park", role: "user" },
    { id: ATHLETE_F, fullName: "Frankie", role: "user" },
  ]);
  // A and B both coach C. D coaches nobody.
  await db.insert(schema.ptClientRelationships).values([
    { trainerId: COACH_A, clientId: ATHLETE_C, status: "active" },
    { trainerId: COACH_B, clientId: ATHLETE_C, status: "active" },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// ─── D7.1 Isolation ──────────────────────────────────────────────────────────

describe("isolation (two coaches, one athlete; a coach with nobody)", () => {
  it("an invited profile ID from A is a 404 to B on every profile route", async () => {
    const profile = await newProfile(COACH_A);
    const base = `/trainers/me/client-profiles/${profile.id}`;
    const calls: [string, string, unknown?][] = [
      ["GET", base],
      ["PATCH", base, { goal: "x" }],
      ["PUT", `${base}/setup/welcome_message`, { items: [] }],
      ["POST", `${base}/setup/copy-from`, { sourceProfileId: profile.id }],
      ["GET", `${base}/preview`],
      ["DELETE", `${base}/invite`],
      ["DELETE", base],
    ];
    await declare(COACH_B);
    calls.push(["POST", `${base}/invite`]);
    for (const [method, path, body] of calls) {
      const res = await http(method, path, COACH_B, body);
      expect([method, path, res.status]).toEqual([method, path, 404]);
    }
    const list = await http("GET", "/trainers/me/client-profiles", COACH_B);
    expect(list.json.data).toEqual([]);
    // And A's profile is untouched.
    const mine = await http("GET", base, COACH_A);
    expect(mine.json.data).toMatchObject({ goal: "Run a 10k", revision: 1 });
  });

  it("each coach reads and writes only their own settings for the shared athlete", async () => {
    const a = await http(
      "PATCH",
      `/trainers/me/clients/${ATHLETE_C}/settings`,
      COACH_A,
      { trackCalories: true, alertMode: "mute", features: { photos: false } },
    );
    expect(a.status).toBe(200);
    const b = await http(
      "GET",
      `/trainers/me/clients/${ATHLETE_C}/settings`,
      COACH_B,
    );
    expect(b.status).toBe(200);
    expect(b.json.data).toMatchObject({
      trackCalories: false,
      alertMode: "default",
      features: { photos: true },
      updatedAt: null,
    });
    expect(b.json.data.relationshipId).not.toBe(a.json.data.relationshipId);
  });

  it("a coach with no relationship gets 403 on every client route", async () => {
    for (const method of ["GET", "PATCH"]) {
      const res = await http(
        method,
        `/trainers/me/clients/${ATHLETE_C}/settings`,
        COACH_D,
        method === "PATCH" ? { trackTraining: true } : undefined,
      );
      expect(res.status).toBe(403);
      expect(res.json.code).toBe("not_your_client");
    }
  });

  it("copy-from never copies another coach's items", async () => {
    // C's target was set by B, so A copying from C gets nothing for it.
    await db.insert(schema.nutritionTargets).values({
      userId: ATHLETE_C,
      dailyKcal: "2000",
      proteinG: "150",
      carbsG: "200",
      fatG: "60",
      setByUserId: COACH_B,
    });
    const profile = await newProfile(COACH_A);
    const fromC = await http(
      "POST",
      `/trainers/me/client-profiles/${profile.id}/setup/copy-from`,
      COACH_A,
      { sourceClientId: ATHLETE_C },
    );
    expect(fromC.status).toBe(200);
    expect(fromC.json.data.setup).toEqual({});

    // B copying from B's own client does get it.
    const bProfile = await newProfile(COACH_B);
    const bCopy = await http(
      "POST",
      `/trainers/me/client-profiles/${bProfile.id}/setup/copy-from`,
      COACH_B,
      { sourceClientId: ATHLETE_C, sections: ["nutrition_target"] },
    );
    expect(bCopy.json.data.setup.nutrition_target[0].config).toMatchObject({
      dailyKcal: 2000,
      fatG: 60,
    });

    // A can't copy from a client who isn't A's, nor from B's profile.
    const notMine = await http(
      "POST",
      `/trainers/me/client-profiles/${profile.id}/setup/copy-from`,
      COACH_A,
      { sourceClientId: ATHLETE_E },
    );
    expect(notMine.status).toBe(403);
    const bad = await http(
      "POST",
      `/trainers/me/client-profiles/${profile.id}/setup/copy-from`,
      COACH_A,
      { sourceClientId: "not-a-uuid" },
    );
    expect(bad.status).toBe(403);
    const othersProfile = await http(
      "POST",
      `/trainers/me/client-profiles/${profile.id}/setup/copy-from`,
      COACH_A,
      { sourceProfileId: bProfile.id },
    );
    expect(othersProfile.status).toBe(404);
  });

  it("resolveCoachScope returns the caller's own relationship and settings", async () => {
    const a = await resolveCoachScope(COACH_A, ATHLETE_C);
    const b = await resolveCoachScope(COACH_B, ATHLETE_C);
    const d = await resolveCoachScope(COACH_D, ATHLETE_C);
    expect(a.allowed && b.allowed).toBe(true);
    if (!a.allowed || !b.allowed) return;
    expect(a.scope.relationshipId).not.toBe(b.scope.relationshipId);
    expect(a.scope.activatedAt).not.toBeNull();
    expect(d).toMatchObject({ allowed: false, status: 403 });
  });
});

// ─── D7.2 Wrong role ─────────────────────────────────────────────────────────

describe("wrong role", () => {
  it("an athlete gets 403 on every client-profile and declaration route", async () => {
    const profile = await newProfile(COACH_A);
    const base = `/trainers/me/client-profiles/${profile.id}`;
    const calls: [string, string, unknown?][] = [
      ["POST", "/trainers/me/client-profiles", { displayName: "x" }],
      ["GET", "/trainers/me/client-profiles"],
      ["GET", base],
      ["PATCH", base, { goal: "x" }],
      ["PUT", `${base}/setup/welcome_message`, { items: [] }],
      ["POST", `${base}/setup/copy-from`, { sourceProfileId: profile.id }],
      ["GET", `${base}/preview`],
      ["POST", `${base}/invite`],
      ["DELETE", `${base}/invite`],
      ["DELETE", base],
      ["GET", "/trainers/me/declaration"],
      ["POST", "/trainers/me/declaration", { statementVersion: "x" }],
    ];
    for (const [method, path, body] of calls) {
      const res = await http(method, path, ATHLETE_C, body);
      expect([method, path, res.status]).toEqual([method, path, 403]);
    }
  });

  it("a soft-deleted coach is refused too, and no token is a 401", async () => {
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, COACH_D));
    const res = await http("GET", "/trainers/me/client-profiles", COACH_D);
    expect(res.status).toBe(403);
    const anon = await http("GET", "/trainers/me/client-profiles", null);
    expect(anon.status).toBe(401);
  });
});

// ─── D7.3 Accept ─────────────────────────────────────────────────────────────

describe("accepting a personal code", () => {
  it("creates an active relationship and materialises every section exactly once", async () => {
    const { profile, code } = await readyCode();
    const res = await accept(ATHLETE_E, code);
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({
      success: true,
      trainerName: "Ellie",
      relationshipStatus: "active",
      message: "You're now connected with Ellie",
      ready: {
        sections: [
          { section: "nutrition_target", count: 1 },
          { section: "welcome_message", count: 1 },
        ],
        welcomeMessage: "Welcome aboard!",
      },
    });

    const rel = await relationship(COACH_A, ATHLETE_E);
    expect(rel).toMatchObject({
      id: res.json.data.relationshipId,
      status: "active",
      initiatedBy: "trainer",
      clientProfileId: profile.id,
      consentVersion: "v1-2026-07",
    });
    expect(rel!.activatedAt).toBeInstanceOf(Date);

    const consents = await db.select().from(schema.dataSharingConsents);
    expect(consents).toEqual([
      expect.objectContaining({
        trainerId: COACH_A,
        clientId: ATHLETE_E,
        action: "grant",
        source: "personal_invite_redeem",
      }),
    ]);
    const target = await db.select().from(schema.nutritionTargets);
    expect(target).toEqual([
      expect.objectContaining({
        userId: ATHLETE_E,
        dailyKcal: "2200",
        setByUserId: COACH_A,
      }),
    ]);
    const notes = await db.select().from(schema.trainerClientNotes);
    expect(notes).toEqual([
      expect.objectContaining({
        trainerId: COACH_A,
        clientId: ATHLETE_E,
        isPrivate: true,
        content: "Knee niggle — go easy on lunges",
      }),
    ]);
    const welcome = await db.select().from(schema.notifications);
    expect(welcome).toEqual([
      expect.objectContaining({
        userId: ATHLETE_E,
        type: "coach_brief",
        title: "Welcome from Coach Ellie",
        message: "Welcome aboard!",
      }),
    ]);
    const settings = await db.select().from(schema.coachClientSettings);
    expect(settings).toEqual([
      expect.objectContaining({
        relationshipId: rel!.id,
        trackCalories: true,
        trackTraining: false,
      }),
    ]);
    const items = await db.select().from(schema.coachClientSetupItems);
    expect(items.every((i) => i.materialisedAt !== null)).toBe(true);
    expect(
      items.find((i) => i.section === "welcome_message")!.materialisedRefId,
    ).toBe(welcome[0]!.id);

    const after = await http(
      "GET",
      `/trainers/me/client-profiles/${profile.id}`,
      COACH_A,
    );
    expect(after.json.data).toMatchObject({
      status: "active",
      clientId: ATHLETE_E,
      relationshipId: rel!.id,
      invite: { status: "used" },
    });

    // Post-commit: the coach hears about it, the welcome push goes out.
    expect(push.createAndDispatch).toHaveBeenCalledWith(
      COACH_A,
      expect.objectContaining({
        type: "pt_accepted",
        message: "Lena Park accepted your invite",
      }),
    );
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
  });

  it("a replay with the same request returns the first result and duplicates nothing", async () => {
    const { code } = await readyCode();
    const first = await accept(ATHLETE_E, code);
    const replay = await accept(ATHLETE_E, code);
    expect(replay.status).toBe(200);
    expect(replay.json.data.relationshipId).toBe(
      first.json.data.relationshipId,
    );
    expect(replay.json.data.ready).toEqual(first.json.data.ready);
    expect(await db.select().from(schema.notifications)).toHaveLength(1);
    expect(await db.select().from(schema.trainerClientNotes)).toHaveLength(1);
    expect(await db.select().from(schema.dataSharingConsents)).toHaveLength(1);
    expect(push.createAndDispatch).toHaveBeenCalledTimes(1);
  });

  it("a second request racing the first creates no duplicates", async () => {
    const { code } = await readyCode();
    const results = await Promise.all([
      accept(ATHLETE_E, code),
      accept(ATHLETE_E, code),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(
      await db
        .select()
        .from(schema.ptClientRelationships)
        .where(eq(schema.ptClientRelationships.clientId, ATHLETE_E)),
    ).toHaveLength(1);
    expect(await db.select().from(schema.notifications)).toHaveLength(1);
  });

  it("another athlete can't reuse a code that was already redeemed", async () => {
    const { code } = await readyCode();
    await accept(ATHLETE_E, code);
    const res = await accept(ATHLETE_F, code);
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("invalid_code");
  });

  it("an expired, resent-old or cancelled code is 404 invalid_code", async () => {
    const { profile, code } = await readyCode();
    await db
      .update(schema.trainerInviteCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.trainerInviteCodes.code, code));
    expect((await accept(ATHLETE_E, code)).json.code).toBe("invalid_code");

    const resent = await invite(COACH_A, profile.id);
    const old = await accept(ATHLETE_E, code);
    expect(old.status).toBe(404);

    const cancel = await http(
      "DELETE",
      `/trainers/me/client-profiles/${profile.id}/invite`,
      COACH_A,
    );
    expect(cancel.status).toBe(204);
    const cancelled = await accept(ATHLETE_E, resent.code);
    expect(cancelled.status).toBe(404);
    expect(cancelled.json.code).toBe("invalid_code");
    expect(await relationship(COACH_A, ATHLETE_E)).toBeUndefined();
  });

  it("an athlete already active with this coach gets 409 exists", async () => {
    const { code } = await readyCode();
    const res = await accept(ATHLETE_C, code);
    expect(res.status).toBe(409);
    expect(res.json.code).toBe("exists");
  });

  it("a coach who soft-deleted their account can't be joined, and nothing is written", async () => {
    const { profile, code } = await readyCode();
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, COACH_A));
    const res = await accept(ATHLETE_E, code);
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("invalid_code");
    expect(await relationship(COACH_A, ATHLETE_E)).toBeUndefined();
    expect(await db.select().from(schema.dataSharingConsents)).toEqual([]);
    expect(await db.select().from(schema.nutritionTargets)).toEqual([]);

    // Restoring the account brings the code back.
    await db
      .update(schema.profiles)
      .set({ deletedAt: null })
      .where(eq(schema.profiles.id, COACH_A));
    expect((await accept(ATHLETE_E, code)).status).toBe(201);
    expect((await relationship(COACH_A, ATHLETE_E))!.clientProfileId).toBe(
      profile.id,
    );
  });

  it("the coach can't redeem their own personal code", async () => {
    const { code } = await readyCode();
    const res = await accept(COACH_A, code);
    expect(res.status).toBe(400);
    expect(res.json.code).toBe("self_invite");
  });

  it("with the seat cap full: 409 coach_client_limit_reached, nothing materialised", async () => {
    const { profile, code } = await readyCode();
    seats.full.add(COACH_A);
    const res = await accept(ATHLETE_E, code);
    expect(res.status).toBe(409);
    expect(res.json).toEqual({
      code: "coach_client_limit_reached",
      message: "This coach's client list is full.",
    });
    expect(await relationship(COACH_A, ATHLETE_E)).toBeUndefined();
    expect(await db.select().from(schema.nutritionTargets)).toEqual([]);
    expect(await db.select().from(schema.notifications)).toEqual([]);
    const items = await db.select().from(schema.coachClientSetupItems);
    expect(items.every((i) => i.materialisedAt === null)).toBe(true);
    const detail = await http(
      "GET",
      `/trainers/me/client-profiles/${profile.id}`,
      COACH_A,
    );
    expect(detail.json.data).toMatchObject({
      status: "invited",
      invite: { status: "active" },
    });
  });

  it("revives a dormant relationship as active", async () => {
    await db.insert(schema.ptClientRelationships).values({
      trainerId: COACH_A,
      clientId: ATHLETE_E,
      status: "terminated",
      initiatedBy: "client",
      endDate: "2026-01-01",
    });
    const { profile, code } = await readyCode();
    const res = await accept(ATHLETE_E, code);
    expect(res.status).toBe(201);
    expect(await relationship(COACH_A, ATHLETE_E)).toMatchObject({
      status: "active",
      initiatedBy: "trainer",
      endDate: null,
      clientProfileId: profile.id,
    });
  });

  it("a section that lands later plugs in through the hook and runs once", async () => {
    const materialise = vi.fn(async () => ({ refId: null }));
    const handler: SetupSectionHandler = {
      validate: async (_db, _t, item) => ({ ok: true, item }),
      materialise,
      preview: async () => ({
        programmes: [{ name: "Strength block", workouts: 3 }],
        plans: [{ name: "Cut" }],
        forms: [{ title: "Starter" }],
      }),
    };
    const restore = registerSetupSectionHandler("programme", handler);
    try {
      const profile = await newProfile(COACH_A, { privateNotes: null });
      const put = await http(
        "PUT",
        `/trainers/me/client-profiles/${profile.id}/setup/programme`,
        COACH_A,
        { items: [{ config: { sessionsPerWeek: 4 }, sortOrder: 0 }] },
      );
      expect(put.status).toBe(200);
      await declare(COACH_A);
      const { code } = await invite(COACH_A, profile.id);
      const res = await accept(ATHLETE_E, code);
      expect(res.json.data.ready).toMatchObject({
        programmes: [{ name: "Strength block", workouts: 3 }],
        plans: [{ name: "Cut" }],
        forms: [{ title: "Starter" }],
      });
      await accept(ATHLETE_E, code);
      expect(materialise).toHaveBeenCalledTimes(1);
      const settings = await db.select().from(schema.coachClientSettings);
      expect(settings[0]).toMatchObject({
        trackTraining: true,
        sessionsPerWeek: 4,
        trackCalories: false,
      });
      expect(await db.select().from(schema.trainerClientNotes)).toEqual([]);
    } finally {
      restore();
    }
  });

  it("a post-commit failure never fails the accept", async () => {
    const { code } = await readyCode();
    push.createAndDispatch.mockRejectedValueOnce(new Error("push down"));
    push.dispatchExisting.mockRejectedValueOnce(new Error("push down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await accept(ATHLETE_E, code);
    spy.mockRestore();
    expect(res.status).toBe(201);
  });
});

// ─── D7.4 Second coach ───────────────────────────────────────────────────────

describe("a second coach", () => {
  it("accepting B while active with A leaves A untouched, and ending B leaves A intact", async () => {
    await http("PATCH", `/trainers/me/clients/${ATHLETE_C}/settings`, COACH_A, {
      trackTraining: true,
      sessionsPerWeek: 3,
    });
    const before = await relationship(COACH_A, ATHLETE_C);
    const aSettings = await db.select().from(schema.coachClientSettings);

    // B's existing relationship with C is ended so B can invite them afresh.
    await endCoachClientRelationship({
      trainerId: COACH_B,
      clientId: ATHLETE_C,
      initiatedBy: "trainer",
    });
    const { profile, code } = await readyCode(COACH_B);
    const res = await accept(ATHLETE_C, code);
    expect(res.status).toBe(201);

    expect(await relationship(COACH_A, ATHLETE_C)).toEqual(before);
    const allSettings = await db.select().from(schema.coachClientSettings);
    expect(allSettings.find((s) => s.trainerId === COACH_A)).toEqual(
      aSettings[0],
    );

    const coaching = await http("GET", "/users/me/coaching", ATHLETE_C);
    expect(
      coaching.json.data.coaches.map((c: Json) => c.trainerId).sort(),
    ).toEqual([COACH_A, COACH_B].sort());

    const ended = await endCoachClientRelationship({
      trainerId: COACH_B,
      clientId: ATHLETE_C,
      initiatedBy: "client",
    });
    expect(ended.ok).toBe(true);
    expect(await relationship(COACH_A, ATHLETE_C)).toEqual(before);
    const bProfile = await http(
      "GET",
      `/trainers/me/client-profiles/${profile.id}`,
      COACH_B,
    );
    expect(bProfile.json.data.status).toBe("ended");
    expect((await resolveCoachScope(COACH_A, ATHLETE_C)).allowed).toBe(true);
  });
});

// ─── D7.5 Old-client contract ────────────────────────────────────────────────

describe("1.2.0 contract fixtures", () => {
  const checkFields = (data: Json, fields: Record<string, string>) => {
    for (const [key, type] of Object.entries(fields)) {
      if (type === "boolean:true") expect(data[key]).toBe(true);
      else expect(typeof data[key]).toBe(type);
    }
  };

  it("a 1.2.0 accept request for a GENERAL code still gets the 1.2.0 response", async () => {
    const created = await http("POST", "/trainers/me/invite-codes", COACH_D);
    expect(created.status).toBe(201);
    const { body } = contract.acceptInviteCode.request;
    const res = await http(
      "POST",
      contract.acceptInviteCode.request.path,
      ATHLETE_E,
      { ...body, code: created.json.data.code },
    );
    expect(res.status).toBe(201);
    checkFields(res.json.data, contract.acceptInviteCode.successFields);
    expect(res.json.data.message).toBe("Training request sent to Dana");
    expect(res.json.data.relationshipStatus).toBe("pending");
    expect(res.json.data.ready).toBeNull();
    expect((await relationship(COACH_D, ATHLETE_E))!.status).toBe("pending");
  });

  it("a 1.2.0 accept request for a PERSONAL code passes the same shape", async () => {
    const { code } = await readyCode();
    const res = await http(
      "POST",
      contract.acceptInviteCode.request.path,
      ATHLETE_E,
      { ...contract.acceptInviteCode.request.body, code },
    );
    const [lo, hi] = contract.acceptInviteCode.successStatusRange;
    expect(res.status).toBeGreaterThanOrEqual(lo!);
    expect(res.status).toBeLessThanOrEqual(hi!);
    checkFields(res.json.data, contract.acceptInviteCode.successFields);
  });

  it("every error keeps the 1.2.0 { code, message } shape and known codes", async () => {
    const { code } = await readyCode();
    const errors = [
      await accept(ATHLETE_E, "ZZZZZZ"),
      await accept(ATHLETE_C, code),
      await accept(COACH_A, code),
      await http("POST", "/trainers/accept-invite-code", ATHLETE_E, { code }),
    ];
    for (const res of errors) {
      checkFields(res.json, contract.acceptInviteCode.errorFields);
      expect(contract.acceptInviteCode.errorCodes).toContain(res.json.code);
    }
  });

  it("GET /trainers/me/clients keeps `data` byte-for-byte and adds `invited`", async () => {
    const profile = await newProfile(COACH_A);
    await setUp(COACH_A, profile.id);
    await newProfile(COACH_A, { displayName: "Sam" }).then((p) =>
      http("DELETE", `/trainers/me/client-profiles/${p.id}`, COACH_A),
    );
    const before = await http(
      "GET",
      contract.trainerClients.request.path,
      COACH_A,
    );
    // PER-114 adds `adherenceByArea` per item (null here: not an active
    // relationship in this database); every 1.2.0 field is unchanged.
    expect(before.json.data).toEqual(WITH_ADHERENCE);
    expect(before.json.invited).toEqual([
      {
        profileId: profile.id,
        displayName: "Lena",
        goal: "Run a 10k",
        inviteExpiresAt: null,
        inviteStatus: "not_sent",
        readyCount: 2,
      },
    ]);
    await declare(COACH_A);
    const { expiresAt } = await invite(COACH_A, profile.id);
    const after = await http("GET", "/trainers/me/clients", COACH_A);
    expect(after.json.invited[0]).toMatchObject({
      inviteStatus: "active",
      inviteExpiresAt: expiresAt,
    });
    const none = await http("GET", "/trainers/me/clients", COACH_D);
    expect(none.json).toEqual({
      data: WITH_ADHERENCE,
      invited: [],
      seatLimit: null,
    });
  });
});

// ─── D7.6 Code lifecycle ─────────────────────────────────────────────────────

describe("personal code lifecycle", () => {
  it("resend expires the old code, and only one active personal code exists per profile", async () => {
    const { profile, code } = await readyCode();
    const second = await invite(COACH_A, profile.id);
    expect(second.code).not.toBe(code);
    expect(second.link).toBe(
      `persistencemobile://accept-invite?code=${second.code}`,
    );
    const rows = await db
      .select()
      .from(schema.trainerInviteCodes)
      .where(eq(schema.trainerInviteCodes.clientProfileId, profile.id));
    expect(rows.map((r) => r.status).sort()).toEqual(["active", "expired"]);
    await expect(
      db.insert(schema.trainerInviteCodes).values({
        trainerId: COACH_A,
        code: "QQQQQQ",
        status: "active",
        expiresAt: new Date(Date.now() + 1000),
        clientProfileId: profile.id,
      }),
    ).rejects.toSatisfy(isUniqueViolation);
  });

  it("resend, cancel and delete lock the code before the profile, like accept", async () => {
    // PGlite is one connection, so a real deadlock can't be staged. What
    // prevents one is that every path takes the two row locks in ONE order:
    // trainer_invite_codes, then coach_client_profiles. Record the order.
    const locks: string[] = [];
    const logged = drizzle(pg, {
      schema,
      logger: {
        logQuery: (query: string) => {
          const m =
            /from "(trainer_invite_codes|coach_client_profiles)"[\s\S]*for update/i.exec(
              query,
            );
          if (m) locks.push(m[1]!);
        },
      },
    });
    const lockOrder = async (run: () => Promise<unknown>) => {
      locks.length = 0;
      holder.db = logged;
      try {
        await run();
      } finally {
        holder.db = db;
      }
      return locks.slice(0, 2);
    };
    const codeFirst = ["trainer_invite_codes", "coach_client_profiles"];

    const { profile } = await readyCode();
    const path = `/trainers/me/client-profiles/${profile.id}`;
    expect(
      await lockOrder(() => http("POST", `${path}/invite`, COACH_A)),
    ).toEqual(codeFirst);
    expect(
      await lockOrder(() => http("DELETE", `${path}/invite`, COACH_A)),
    ).toEqual(codeFirst);
    const { code } = await invite(COACH_A, profile.id);
    expect(await lockOrder(() => http("DELETE", path, COACH_A))).toEqual(
      codeFirst,
    );

    const other = await readyCode();
    expect(await lockOrder(() => accept(ATHLETE_E, other.code))).toEqual(
      codeFirst,
    );
    expect(code).toBeTruthy();
  });

  it("expires 7 days after issue, enforced on the server", async () => {
    const profile = await newProfile(COACH_A);
    await declare(COACH_A);
    const before = Date.now();
    const { expiresAt } = await invite(COACH_A, profile.id);
    const ms = new Date(expiresAt).getTime() - before;
    expect(ms).toBeGreaterThan(7 * 86400_000 - 5000);
    expect(ms).toBeLessThanOrEqual(7 * 86400_000 + 5000);
  });

  it("a replayed Idempotency-Key returns the same code", async () => {
    const profile = await newProfile(COACH_A);
    await declare(COACH_A);
    const one = await invite(COACH_A, profile.id, "invite-key-1");
    const two = await invite(COACH_A, profile.id, "invite-key-1");
    expect(two.code).toBe(one.code);
  });

  it("a coach keeps a general code alongside personal codes", async () => {
    const { code } = await readyCode();
    const general = await http("POST", "/trainers/me/invite-codes", COACH_A);
    expect(general.status).toBe(201);
    expect(general.json.data.isExisting).toBe(false);
    expect(general.json.data.code).not.toBe(code);
    const again = await http("POST", "/trainers/me/invite-codes", COACH_A);
    expect(again.json.data).toMatchObject({
      isExisting: true,
      code: general.json.data.code,
    });
  });

  it("cancel is idempotent, and a cancelled profile can be invited again", async () => {
    const { profile } = await readyCode();
    const path = `/trainers/me/client-profiles/${profile.id}/invite`;
    expect((await http("DELETE", path, COACH_A)).status).toBe(204);
    expect((await http("DELETE", path, COACH_A)).status).toBe(204);
    const detail = await http(
      "GET",
      `/trainers/me/client-profiles/${profile.id}`,
      COACH_A,
    );
    expect(detail.json.data).toMatchObject({
      status: "cancelled",
      invite: { status: "expired" },
    });
    const { code } = await invite(COACH_A, profile.id);
    expect((await accept(ATHLETE_E, code)).status).toBe(201);
    // Accepted: no more invite changes.
    expect((await http("DELETE", path, COACH_A)).status).toBe(409);
    const reissue = await http("POST", path, COACH_A);
    expect(reissue.json.code).toBe("profile_not_editable");
  });

  it("the invite route is seat-capped (402) for a full coach", async () => {
    const profile = await newProfile(COACH_A);
    await declare(COACH_A);
    seats.full.add(COACH_A);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await http(
      "POST",
      `/trainers/me/client-profiles/${profile.id}/invite`,
      COACH_A,
    );
    spy.mockRestore();
    expect(res.status).toBe(402);
  });
});

// ─── Invite preview (athlete) ────────────────────────────────────────────────

describe("GET /invites/:code/preview", () => {
  it("shows the coach and the prepared set-up for a personal code", async () => {
    const { profile, code } = await readyCode();
    const res = await http(
      "GET",
      `/invites/${code.toLowerCase()}/preview`,
      ATHLETE_E,
    );
    expect(res.status).toBe(200);
    const coachView = await http(
      "GET",
      `/trainers/me/client-profiles/${profile.id}/preview`,
      COACH_A,
    );
    expect(res.json.data).toMatchObject({
      kind: "personal",
      coach: { name: "Ellie", avatarUrl: null },
    });
    // One projection for both sides.
    expect(res.json.data.ready).toEqual(coachView.json.data);
  });

  it("shows only the coach for a general code", async () => {
    const created = await http("POST", "/trainers/me/invite-codes", COACH_D);
    const res = await http(
      "GET",
      `/invites/${created.json.data.code}/preview`,
      ATHLETE_E,
    );
    expect(res.json.data).toMatchObject({ kind: "general", ready: null });
  });

  it("is 404 invalid_code for unknown, cancelled or garbage codes", async () => {
    const { profile, code } = await readyCode();
    await http(
      "DELETE",
      `/trainers/me/client-profiles/${profile.id}/invite`,
      COACH_A,
    );
    for (const c of [code, "NOPE99", "!!"]) {
      const res = await http("GET", `/invites/${c}/preview`, ATHLETE_E);
      expect(res.status).toBe(404);
    }
    // A code whose profile was cancelled behind its back is also refused.
    const p2 = await newProfile(COACH_A);
    const { code: code2 } = await invite(COACH_A, p2.id);
    await db
      .update(schema.coachClientProfiles)
      .set({ status: "cancelled" })
      .where(eq(schema.coachClientProfiles.id, p2.id));
    expect(
      (await http("GET", `/invites/${code2}/preview`, ATHLETE_E)).status,
    ).toBe(404);
  });

  it("is rate-limited to 30 per user per hour", async () => {
    for (let i = 0; i < 30; i++) {
      await http("GET", "/invites/NOPE99/preview", ATHLETE_E);
    }
    const res = await http("GET", "/invites/NOPE99/preview", ATHLETE_E);
    expect(res.status).toBe(429);
    const other = await http("GET", "/invites/NOPE99/preview", ATHLETE_F);
    expect(other.status).toBe(404);
  });
});

// ─── Guessing codes ──────────────────────────────────────────────────────────

describe("guessing invite codes is throttled", () => {
  const guess = (athlete: string, code: string, ip?: string) =>
    http(
      "POST",
      "/trainers/accept-invite-code",
      athlete,
      { code, consent: true, consentVersion: "v1-2026-07" },
      undefined,
      // What api.ts's trustedSourceHeaders sets from the API Gateway context.
      ip ? { "x-persistence-source-ip": ip } : {},
    );

  it("an athlete sweeping codes is stopped before reaching a real one", async () => {
    const { profile, code } = await readyCode();
    for (let i = 0; i < 30; i++) {
      expect((await guess(ATHLETE_F, "ZZZZZZ")).status).toBe(404);
    }
    const hit = await guess(ATHLETE_F, code);
    expect(hit.status).toBe(429);
    expect(hit.json).toEqual({
      code: "rate_limited",
      message: "Too many attempts. Try again later.",
    });
    // Nothing happened: no relationship, the code is still the invitee's.
    expect(await relationship(COACH_A, ATHLETE_F)).toBeUndefined();
    const detail = await http(
      "GET",
      `/trainers/me/client-profiles/${profile.id}`,
      COACH_A,
    );
    expect(detail.json.data).toMatchObject({
      status: "invited",
      invite: { status: "active" },
    });
    // The real invitee is unaffected.
    expect((await guess(ATHLETE_E, code)).status).toBe(201);
  });

  it("preview and accept share one budget", async () => {
    for (let i = 0; i < 20; i++) {
      await http("GET", "/invites/ZZZZZZ/preview", ATHLETE_F);
    }
    for (let i = 0; i < 10; i++) {
      expect((await guess(ATHLETE_F, "ZZZZZZ")).status).toBe(404);
    }
    expect((await guess(ATHLETE_F, "ZZZZZZ")).status).toBe(429);
    expect(
      (await http("GET", "/invites/ZZZZZZ/preview", ATHLETE_F)).status,
    ).toBe(429);
  });

  it("one address spreading guesses over many accounts is stopped too", async () => {
    const ip = "203.0.113.7";
    const accounts = Array.from({ length: 4 }, () => randomUUID());
    for (const account of accounts) {
      for (let i = 0; i < 30; i++) await guess(account, "ZZZZZZ", ip);
    }
    // A fresh account from the same address is already over the IP budget.
    expect((await guess(randomUUID(), "ZZZZZZ", ip)).status).toBe(429);
    // A forged X-Forwarded-For doesn't open a fresh bucket: the trusted
    // source address is what counts.
    const forged = await http(
      "POST",
      "/trainers/accept-invite-code",
      randomUUID(),
      { code: "ZZZZZZ", consent: true, consentVersion: "v1-2026-07" },
      undefined,
      {
        "x-persistence-source-ip": ip,
        "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}`,
      },
    );
    expect(forged.status).toBe(429);
    // Another address is not.
    expect((await guess(randomUUID(), "ZZZZZZ", "198.51.100.9")).status).toBe(
      404,
    );
  });
});

// ─── D7.7 Revision ───────────────────────────────────────────────────────────

describe("revision (offline contract)", () => {
  it("a stale expectedRevision on a profile returns 409 with the current row", async () => {
    const profile = await newProfile(COACH_A);
    const path = `/trainers/me/client-profiles/${profile.id}`;
    const ok = await http("PATCH", path, COACH_A, {
      goal: "Half marathon",
      expectedRevision: 1,
    });
    expect(ok.json.data.revision).toBe(2);
    const stale = await http("PATCH", path, COACH_A, {
      goal: "Something else",
      expectedRevision: 1,
    });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({
      code: "revision_conflict",
      current: { goal: "Half marathon", revision: 2 },
    });
    const staleSetup = await http(
      "PUT",
      `${path}/setup/welcome_message`,
      COACH_A,
      {
        items: [],
        expectedRevision: 1,
      },
    );
    expect(staleSetup.status).toBe(409);
    // Missing expectedRevision: last write wins.
    const lww = await http("PATCH", path, COACH_A, {
      displayName: "  Lena P ",
      contactEmail: "lena@example.com",
    });
    expect(lww.json.data).toMatchObject({
      displayName: "Lena P",
      contactEmail: "lena@example.com",
      goal: "Half marathon",
      revision: 3,
    });
  });

  it("a stale expectedRevision on settings returns 409 with the current row", async () => {
    const path = `/trainers/me/clients/${ATHLETE_C}/settings`;
    const first = await http("PATCH", path, COACH_A, {
      sessionsPerWeek: 4,
      features: { photos: false, bogus: true },
    });
    expect(first.json.data).toMatchObject({
      revision: 2,
      sessionsPerWeek: 4,
      features: {
        nutrition: true,
        checkIns: true,
        photos: false,
        habits: true,
        messages: true,
        resources: true,
      },
    });
    const stored = await db.select().from(schema.coachClientSettings);
    expect(stored[0]!.features).toEqual({ photos: false });

    const stale = await http("PATCH", path, COACH_A, {
      trackTraining: true,
      expectedRevision: 1,
    });
    expect(stale.status).toBe(409);
    expect(stale.json.current).toMatchObject({
      revision: 2,
      trackTraining: false,
    });

    const fresh = await http("PATCH", path, COACH_A, {
      sessionsPerWeek: null,
      features: { habits: false },
      expectedRevision: 2,
    });
    expect(fresh.json.data).toMatchObject({
      revision: 3,
      sessionsPerWeek: null,
      features: { photos: false, habits: false },
    });
    const get = await http("GET", path, COACH_A);
    expect(get.json.data).toEqual(fresh.json.data);
  });

  it("PER-208: turning Food logging off leaves Meal plans on", async () => {
    const path = `/trainers/me/clients/${ATHLETE_C}/settings`;
    const off = await http("PATCH", path, COACH_A, {
      features: { nutrition: false },
    });
    expect(off.json.data.features).toMatchObject({
      nutrition: false,
      mealPlans: true,
    });
    // Meal plans is pinned at the value it showed, so later reads agree.
    const stored = await db.select().from(schema.coachClientSettings);
    expect(stored[0]!.features).toEqual({ nutrition: false, mealPlans: true });
    const get = await http("GET", path, COACH_A);
    expect(get.json.data.features).toMatchObject({
      nutrition: false,
      mealPlans: true,
    });
  });

  it("PER-208: an old row with Nutrition off reads Meal plans off, and keeps it when Food logging goes back on", async () => {
    const path = `/trainers/me/clients/${ATHLETE_C}/settings`;
    // A row written before PER-208: Nutrition off, no Meal plans key.
    await http("PATCH", path, COACH_A, { features: { photos: true } });
    await db
      .update(schema.coachClientSettings)
      .set({ features: { nutrition: false } });
    const old = await http("GET", path, COACH_A);
    expect(old.json.data.features).toMatchObject({
      nutrition: false,
      mealPlans: false,
    });
    const on = await http("PATCH", path, COACH_A, {
      features: { nutrition: true },
    });
    expect(on.json.data.features).toMatchObject({
      nutrition: true,
      mealPlans: false,
    });
    const stored = await db.select().from(schema.coachClientSettings);
    expect(stored[0]!.features).toEqual({ nutrition: true, mealPlans: false });
  });

  it("PER-208: the four new switches save per client", async () => {
    const path = `/trainers/me/clients/${ATHLETE_C}/settings`;
    const fresh = await http("GET", path, COACH_A);
    expect(fresh.json.data.features).toEqual({
      nutrition: true,
      checkIns: true,
      photos: true,
      habits: true,
      messages: true,
      resources: true,
      trainingPlan: true,
      workoutLogging: true,
      mealPlans: true,
      aiSummary: true,
    });

    // Food logging off on its own leaves Meal plans as it was (on).
    const nutritionOff = await http("PATCH", path, COACH_A, {
      features: { nutrition: false },
    });
    expect(nutritionOff.json.data.features).toMatchObject({
      nutrition: false,
      mealPlans: true,
    });

    const saved = await http("PATCH", path, COACH_A, {
      features: {
        trainingPlan: false,
        workoutLogging: false,
        mealPlans: true,
        aiSummary: false,
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.json.data.features).toMatchObject({
      nutrition: false,
      trainingPlan: false,
      workoutLogging: false,
      mealPlans: true,
      aiSummary: false,
    });
    const stored = await db.select().from(schema.coachClientSettings);
    expect(stored[0]!.features).toEqual({
      nutrition: false,
      trainingPlan: false,
      workoutLogging: false,
      mealPlans: true,
      aiSummary: false,
    });

    // Coach B's switches for the same athlete are untouched.
    const b = await http("GET", path, COACH_B);
    expect(b.json.data.features).toMatchObject({
      trainingPlan: true,
      workoutLogging: true,
      mealPlans: true,
      aiSummary: true,
    });
  });
});

// ─── D7.8 Declaration ────────────────────────────────────────────────────────

describe("coach declaration", () => {
  it("blocks the new invite route until the current version is accepted", async () => {
    const profile = await newProfile(COACH_A);
    const path = `/trainers/me/client-profiles/${profile.id}/invite`;
    const status = await http("GET", "/trainers/me/declaration", COACH_A);
    expect(status.json.data).toEqual({
      currentVersion: DEFAULT_COACH_DECLARATION_VERSION,
      acceptedVersion: null,
      acceptedAt: null,
    });
    const blocked = await http("POST", path, COACH_A);
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("declaration_required");

    const hash = "a".repeat(64);
    const accepted = await http(
      "POST",
      "/trainers/me/declaration",
      COACH_A,
      {
        statementVersion: DEFAULT_COACH_DECLARATION_VERSION,
        statementTextHash: hash,
      },
      "decl-1",
    );
    expect(accepted.json.data.acceptedVersion).toBe(
      DEFAULT_COACH_DECLARATION_VERSION,
    );
    // Idempotent.
    await http("POST", "/trainers/me/declaration", COACH_A, {
      statementVersion: DEFAULT_COACH_DECLARATION_VERSION,
    });
    const rows = await db.select().from(schema.trainerDeclarations);
    expect(rows).toEqual([
      expect.objectContaining({
        statementTextHash: hash,
        clientRequestId: "decl-1",
      }),
    ]);
    expect((await http("POST", path, COACH_A)).status).toBe(201);

    // Nothing in the response claims verification.
    expect(JSON.stringify(accepted.json)).not.toMatch(/verif/i);
  });

  it("a version bump asks again, and a stale version is refused", async () => {
    const profile = await newProfile(COACH_A);
    await declare(COACH_A);
    vi.stubEnv("COACH_DECLARATION_VERSION", "2027-01-v2");
    const path = `/trainers/me/client-profiles/${profile.id}/invite`;
    expect((await http("POST", path, COACH_A)).status).toBe(403);
    const status = await http("GET", "/trainers/me/declaration", COACH_A);
    expect(status.json.data).toMatchObject({
      currentVersion: "2027-01-v2",
      acceptedVersion: DEFAULT_COACH_DECLARATION_VERSION,
    });
    const stale = await http("POST", "/trainers/me/declaration", COACH_A, {
      statementVersion: DEFAULT_COACH_DECLARATION_VERSION,
    });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({
      code: "declaration_version_mismatch",
      currentVersion: "2027-01-v2",
    });
    await declare(COACH_A);
    expect((await http("POST", path, COACH_A)).status).toBe(201);
  });

  it("today's invite-code creation is not gated", async () => {
    const res = await http("POST", "/trainers/me/invite-codes", COACH_A);
    expect(res.status).toBe(201);
  });
});

// ─── Profiles: create, list, set-up validation, delete ──────────────────────

describe("invited profiles", () => {
  it("create is idempotent on Idempotency-Key", async () => {
    const one = await http(
      "POST",
      "/trainers/me/client-profiles",
      COACH_A,
      { displayName: "Lena" },
      "profile-key-1",
    );
    const two = await http(
      "POST",
      "/trainers/me/client-profiles",
      COACH_A,
      { displayName: "Lena again" },
      "profile-key-1",
    );
    expect(one.status).toBe(201);
    expect(two.status).toBe(200);
    expect(two.json.data.id).toBe(one.json.data.id);
    expect(two.json.data.displayName).toBe("Lena");
    // The same key from another coach is a different profile.
    const other = await http(
      "POST",
      "/trainers/me/client-profiles",
      COACH_B,
      { displayName: "Lena" },
      "profile-key-1",
    );
    expect(other.status).toBe(201);
  });

  it("rejects a blank name", async () => {
    const res = await http("POST", "/trainers/me/client-profiles", COACH_A, {
      displayName: "   ",
    });
    expect(res.status).toBe(400);
    const profile = await newProfile(COACH_A);
    const patch = await http(
      "PATCH",
      `/trainers/me/client-profiles/${profile.id}`,
      COACH_A,
      { displayName: " " },
    );
    expect(patch.status).toBe(400);
  });

  it("lists with status and since, reporting deletions", async () => {
    const keep = await newProfile(COACH_A);
    const gone = await newProfile(COACH_A, { displayName: "Gone" });
    const t0 = new Date(Date.now() - 1000).toISOString();
    expect(
      (await http("DELETE", `/trainers/me/client-profiles/${gone.id}`, COACH_A))
        .status,
    ).toBe(204);
    // Deleting twice is still 204.
    expect(
      (await http("DELETE", `/trainers/me/client-profiles/${gone.id}`, COACH_A))
        .status,
    ).toBe(204);
    const all = await http(
      "GET",
      "/trainers/me/client-profiles?status=invited",
      COACH_A,
    );
    expect(all.json.data.map((p: Json) => p.id)).toEqual([keep.id]);
    expect(all.json.deletedIds).toEqual([]);
    expect(typeof all.json.asOf).toBe("string");
    const since = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(t0)}`,
      COACH_A,
    );
    expect(since.json.deletedIds).toEqual([gone.id]);
    // asOf sits a safety margin behind the server clock, so a write that
    // was still open while the list ran (its updated_at stamped earlier than
    // the list, committed after it) is read again on the next sync.
    expect(Date.parse(all.json.asOf)).toBeLessThan(Date.now() - 60_000);
    await db
      .update(schema.coachClientProfiles)
      .set({ goal: "committed late", updatedAt: new Date(Date.now() - 10_000) })
      .where(eq(schema.coachClientProfiles.id, keep.id));
    const later = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(all.json.asOf)}`,
      COACH_A,
    );
    expect(later.json.data).toEqual([
      expect.objectContaining({ id: keep.id, goal: "committed late" }),
    ]);
    const muchLater = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`,
      COACH_A,
    );
    expect(muchLater.json.data).toEqual([]);
    const bad = await http(
      "GET",
      "/trainers/me/client-profiles?since=nope",
      COACH_A,
    );
    expect(bad.status).toBe(400);
    expect(
      (await http("GET", `/trainers/me/client-profiles/${gone.id}`, COACH_A))
        .status,
    ).toBe(404);
    expect(
      (await http("GET", "/trainers/me/client-profiles/not-a-uuid", COACH_A))
        .status,
    ).toBe(404);
    expect(
      (await http("DELETE", "/trainers/me/client-profiles/not-a-uuid", COACH_A))
        .status,
    ).toBe(404);
  });

  it("a status-filtered delta reports profiles that left the status", async () => {
    const { profile: accepted, code } = await readyCode();
    const cancelled = await newProfile(COACH_A, { displayName: "Cancelled" });
    const stillInvited = await newProfile(COACH_A, { displayName: "Waiting" });
    const t0 = new Date(Date.now() - 1000).toISOString();

    await accept(ATHLETE_E, code); // invited → active
    await http(
      "DELETE",
      `/trainers/me/client-profiles/${cancelled.id}/invite`,
      COACH_A,
    ); // invited → cancelled
    await http(
      "PATCH",
      `/trainers/me/client-profiles/${stillInvited.id}`,
      COACH_A,
      { goal: "edited" },
    ); // still invited, changed

    const invited = await http(
      "GET",
      `/trainers/me/client-profiles?status=invited&since=${encodeURIComponent(t0)}`,
      COACH_A,
    );
    expect(invited.json.data.map((p: Json) => p.id)).toEqual([stillInvited.id]);
    expect(invited.json.deletedIds.sort()).toEqual(
      [accepted.id, cancelled.id].sort(),
    );

    // The active view sees the accepted one arrive and nothing leave.
    const active = await http(
      "GET",
      `/trainers/me/client-profiles?status=active&since=${encodeURIComponent(t0)}`,
      COACH_A,
    );
    expect(active.json.data.map((p: Json) => p.id)).toEqual([accepted.id]);
    expect(active.json.deletedIds.sort()).toEqual(
      [cancelled.id, stillInvited.id].sort(),
    );

    // An unfiltered delta is unchanged: everything is in data, no deletions.
    const all = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(t0)}`,
      COACH_A,
    );
    expect(all.json.data).toHaveLength(3);
    expect(all.json.deletedIds).toEqual([]);
  });

  it("an accepted profile can't be edited or deleted", async () => {
    const { profile, code } = await readyCode();
    await accept(ATHLETE_E, code);
    const path = `/trainers/me/client-profiles/${profile.id}`;
    const patch = await http("PATCH", path, COACH_A, { goal: "x" });
    expect(patch.status).toBe(409);
    expect(patch.json).toMatchObject({
      code: "profile_not_editable",
      status: "active",
    });
    expect((await http("DELETE", path, COACH_A)).status).toBe(409);
  });

  it("validates set-up sections", async () => {
    const profile = await newProfile(COACH_A);
    const put = (section: string, items: unknown[]) =>
      http(
        "PUT",
        `/trainers/me/client-profiles/${profile.id}/setup/${section}`,
        COACH_A,
        { items },
      );
    // Every section is live now (their own suites cover them), so a section
    // with no handler is simulated by unplugging one: it answers 422
    // section_unavailable and writes nothing (the revision below stays 2).
    const restoreResource = registerSetupSectionHandler(
      "resource",
      undefined as unknown as SetupSectionHandler,
    );
    try {
      const res = await put("resource", [{ sortOrder: 0, config: {} }]);
      expect(res.status).toBe(422);
      expect(res.json).toMatchObject({
        code: "section_unavailable",
        section: "resource",
      });
    } finally {
      restoreResource();
    }
    const cases: [string, unknown[]][] = [
      ["bogus", []],
      ["nutrition_target", [{ sortOrder: 0, config: { ...TARGET, fatG: -1 } }]],
      [
        "nutrition_target",
        [{ sortOrder: 0, config: { ...TARGET, waterCups: 1.5 } }],
      ],
      [
        "nutrition_target",
        [{ sortOrder: 0, config: { ...TARGET, preset: 7 } }],
      ],
      [
        "nutrition_target",
        [{ sortOrder: 0, refId: randomUUID(), config: TARGET }],
      ],
      [
        "nutrition_target",
        [
          { sortOrder: 0, config: TARGET },
          { sortOrder: 1, config: TARGET },
        ],
      ],
      ["welcome_message", [{ sortOrder: 0, config: { text: "" } }]],
      [
        "welcome_message",
        [{ sortOrder: 0, config: { text: "x".repeat(1001) } }],
      ],
      [
        "welcome_message",
        [{ sortOrder: 0, refId: randomUUID(), config: { text: "hi" } }],
      ],
    ];
    for (const [section, items] of cases) {
      const res = await put(section, items);
      expect([section, res.status]).toEqual([section, 400]);
      expect(res.json.code).toBe("invalid_setup");
    }
    const ok = await put("nutrition_target", [
      { sortOrder: 0, config: { ...TARGET, preset: "cut", extra: "dropped" } },
    ]);
    expect(ok.json.data.setup.nutrition_target[0].config).toEqual({
      ...TARGET,
      waterCups: 8,
      preset: "cut",
    });
    expect(ok.json.data.revision).toBe(2);
    // Emptying a section removes it.
    const cleared = await put("nutrition_target", []);
    expect(cleared.json.data.setup).toEqual({});
  });

  it("rejects duplicate refIds within a section", async () => {
    const restore = registerSetupSectionHandler("resource", {
      validate: async (_db, _t, item) => ({ ok: true, item }),
      materialise: async () => ({ refId: null }),
    });
    try {
      const profile = await newProfile(COACH_A);
      const ref = randomUUID();
      const res = await http(
        "PUT",
        `/trainers/me/client-profiles/${profile.id}/setup/resource`,
        COACH_A,
        {
          items: [
            { sortOrder: 0, refId: ref },
            { sortOrder: 1, refId: ref },
          ],
        },
      );
      expect(res.status).toBe(400);
    } finally {
      restore();
    }
  });

  it("copies set-up from another of the caller's profiles", async () => {
    const source = await newProfile(COACH_A);
    await setUp(COACH_A, source.id);
    const target = await newProfile(COACH_A, { displayName: "Sam" });
    const path = `/trainers/me/client-profiles/${target.id}/setup/copy-from`;
    const onlyWelcome = await http("POST", path, COACH_A, {
      sourceProfileId: source.id,
      sections: ["welcome_message", "nonsense"],
    });
    expect(Object.keys(onlyWelcome.json.data.setup)).toEqual([
      "welcome_message",
    ]);
    const all = await http("POST", path, COACH_A, {
      sourceProfileId: source.id,
    });
    expect(Object.keys(all.json.data.setup).sort()).toEqual([
      "nutrition_target",
      "welcome_message",
    ]);
    const self = await http("POST", path, COACH_A, {
      sourceProfileId: target.id,
    });
    expect(self.status).toBe(404);
    const both = await http("POST", path, COACH_A, {
      sourceProfileId: source.id,
      sourceClientId: ATHLETE_C,
    });
    expect(both.status).toBe(400);
  });

  it("a physio's welcome message is titled with their name", async () => {
    const { code } = await readyCode(COACH_B);
    await accept(ATHLETE_E, code);
    const [welcome] = await db.select().from(schema.notifications);
    expect(welcome!.title).toBe("Welcome from Marcus");
    expect(push.createAndDispatch).toHaveBeenCalledWith(
      COACH_B,
      expect.objectContaining({ type: "physio_accepted" }),
    );
  });
});

// ─── Fallbacks: unnamed people, ended replays, odd set-up rows ───────────────

describe("fallbacks", () => {
  const COACH_G = randomUUID();
  const ATHLETE_H = randomUUID();

  beforeEach(async () => {
    await db.insert(schema.profiles).values([
      { id: COACH_G, fullName: null, role: "personal_trainer" },
      { id: ATHLETE_H, fullName: null, role: "user" },
    ]);
  });

  it("an unnamed coach and athlete get neutral copy everywhere", async () => {
    const { code } = await readyCode(COACH_G);
    const preview = await http("GET", `/invites/${code}/preview`, ATHLETE_H);
    expect(preview.json.data.coach.name).toBe("Your coach");
    const res = await accept(ATHLETE_H, code);
    expect(res.json.data.trainerName).toBe("Your trainer");
    const [welcome] = await db.select().from(schema.notifications);
    expect(welcome!.title).toBe("Welcome from your coach");
    // The coach is told using the name they typed for the profile.
    expect(push.createAndDispatch).toHaveBeenCalledWith(
      COACH_G,
      expect.objectContaining({ message: "Lena accepted your invite" }),
    );
    await db
      .update(schema.ptClientRelationships)
      .set({ activatedAt: null })
      .where(eq(schema.ptClientRelationships.clientId, ATHLETE_H));
    const coaching = await http("GET", "/users/me/coaching", ATHLETE_H);
    expect(coaching.json.data.coaches[0]).toMatchObject({
      name: "Your coach",
      since: expect.any(String),
    });
    await db
      .update(schema.ptClientRelationships)
      .set({ createdAt: null })
      .where(eq(schema.ptClientRelationships.clientId, ATHLETE_H));
    const undated = await http("GET", "/users/me/coaching", ATHLETE_H);
    expect(undated.json.data.coaches[0].since).toBeNull();
    const scope = await resolveCoachScope(COACH_G, ATHLETE_H);
    expect(scope.allowed && scope.scope.activatedAt).toBeNull();
  });

  it("a replay after the relationship ended is refused", async () => {
    const { code } = await readyCode();
    await accept(ATHLETE_E, code);
    await endCoachClientRelationship({
      trainerId: COACH_A,
      clientId: ATHLETE_E,
      initiatedBy: "client",
    });
    const replay = await accept(ATHLETE_E, code);
    expect(replay.status).toBe(404);
    expect(replay.json.code).toBe("invalid_code");
  });

  it("skips rows with no live handler or already materialised, and ignores a bad sessions target", async () => {
    const materialise = vi.fn(async () => ({ refId: null }));
    const restore = registerSetupSectionHandler("programme", {
      validate: async (_db, _t, item) => ({ ok: true, item }),
      materialise,
    });
    // `resource` went live with PER-122: unplug it so its rows stand in for
    // a section with no live handler.
    const restoreResource = registerSetupSectionHandler(
      "resource",
      undefined as unknown as SetupSectionHandler,
    );
    try {
      const profile = await newProfile(COACH_A, { privateNotes: null });
      await http(
        "PUT",
        `/trainers/me/client-profiles/${profile.id}/setup/programme`,
        COACH_A,
        { items: [{ config: { sessionsPerWeek: 20 }, sortOrder: 0 }] },
      );
      // Rows a later build might leave behind.
      await db.insert(schema.coachClientSetupItems).values([
        { profileId: profile.id, section: "resource", sortOrder: 0 },
        {
          profileId: profile.id,
          section: "resource",
          sortOrder: 1,
          materialisedAt: new Date(0),
        },
      ]);
      await declare(COACH_A);
      const { code } = await invite(COACH_A, profile.id);
      expect((await accept(ATHLETE_E, code)).status).toBe(201);
      expect(materialise).toHaveBeenCalledTimes(1);
      const items = await db.select().from(schema.coachClientSetupItems);
      expect(
        items.find((i) => i.section === "resource" && i.sortOrder === 0)!
          .materialisedAt,
      ).toBeNull();
      const [settings] = await db.select().from(schema.coachClientSettings);
      expect(settings).toMatchObject({
        trackTraining: true,
        sessionsPerWeek: null,
      });
    } finally {
      restoreResource();
      restore();
    }
  });
});

// ─── /users/me/coaching ──────────────────────────────────────────────────────

describe("GET /users/me/coaching", () => {
  it("lists each active coach with their switches, and nothing for others", async () => {
    await http("PATCH", `/trainers/me/clients/${ATHLETE_C}/settings`, COACH_A, {
      features: { messages: false },
    });
    const res = await http("GET", "/users/me/coaching", ATHLETE_C);
    expect(res.status).toBe(200);
    const byCoach = Object.fromEntries(
      res.json.data.coaches.map((c: Json) => [c.trainerId, c]),
    );
    expect(byCoach[COACH_A]).toMatchObject({
      name: "Ellie",
      features: { messages: false, photos: true },
      due: { forms: 0 },
      newPlans: 0,
      resources: 0,
    });
    expect(byCoach[COACH_B].features.messages).toBe(true);
    expect(typeof byCoach[COACH_B].since).toBe("string");
    const none = await http("GET", "/users/me/coaching", ATHLETE_E);
    expect(none.json.data.coaches).toEqual([]);
  });
});

// ─── D7.10 Retention ─────────────────────────────────────────────────────────

describe("retention purge", () => {
  it("purging the athlete's account tombstones their accepted profile, then removes it", async () => {
    const repo = new ClientProfileRepository();
    const { profile, code } = await readyCode();
    await accept(ATHLETE_E, code);
    const other = await newProfile(COACH_A, { displayName: "Someone else" });
    const t0 = new Date(Date.now() - 1000).toISOString();

    // The account purge (ACCOUNT_DELETION_STEPS, in order): the tombstone
    // step, then the profiles delete the relationship and notes cascade from.
    const tombstoneStep = ACCOUNT_DELETION_STEPS.find(
      (s) => s.kind === "tombstone-client-profiles",
    )!;
    await db.execute(buildStatement(tombstoneStep, ATHLETE_E));
    await db.delete(schema.profiles).where(eq(schema.profiles.id, ATHLETE_E));

    // The row survives as a scrubbed tombstone, detached from the athlete.
    const [row] = await db
      .select()
      .from(schema.coachClientProfiles)
      .where(eq(schema.coachClientProfiles.id, profile.id));
    expect(row).toMatchObject({
      clientId: null,
      relationshipId: null,
      displayName: "Removed",
      contactEmail: null,
      contactPhone: null,
      goal: null,
      privateNotes: null,
    });
    expect(row!.deletedAt).toBeInstanceOf(Date);

    // The coach's phone hears about it, and can no longer open it.
    const list = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(t0)}`,
      COACH_A,
    );
    expect(list.json.deletedIds).toEqual([profile.id]);
    expect(list.json.data.map((p: Json) => p.id)).not.toContain(profile.id);
    expect(
      (await http("GET", `/trainers/me/client-profiles/${profile.id}`, COACH_A))
        .status,
    ).toBe(404);

    // 30 days on, the retention sweep removes the tombstone for good.
    const later = new Date(Date.now() + 31 * 86400_000);
    expect((await repo.purgeUnaccepted(later)).purged).toBe(1);
    const left = await db.select().from(schema.coachClientProfiles);
    expect(left.map((p) => p.id)).toEqual([other.id]);
  });

  it("re-stamps purge tombstones with the commit-time clock, so a mid-purge sync still sees them", async () => {
    const repo = new ClientProfileRepository();
    const { profile, code } = await readyCode();
    await accept(ATHLETE_E, code);
    // The purge transaction started 5 minutes ago, past the asOf margin:
    // its now() stamped the tombstone then.
    const purgeStart = new Date(Date.now() - 5 * 60_000);
    await db
      .update(schema.coachClientProfiles)
      .set({ deletedAt: purgeStart, updatedAt: purgeStart, clientId: null })
      .where(eq(schema.coachClientProfiles.id, profile.id));
    // A coach device listed mid-purge, so its asOf is after that stamp.
    const asOfMidPurge = new Date(purgeStart.getTime() + 60_000).toISOString();
    const before = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(asOfMidPurge)}`,
      COACH_A,
    );
    expect(before.json.deletedIds).toEqual([]);

    await repo.restampTombstones([profile.id, "not-a-uuid"]);
    const after = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(asOfMidPurge)}`,
      COACH_A,
    );
    expect(after.json.deletedIds).toEqual([profile.id]);

    // A live profile is never touched by the re-stamp.
    const live = await newProfile(COACH_A, { displayName: "Live" });
    await repo.restampTombstones([live.id]);
    const [row] = await db
      .select()
      .from(schema.coachClientProfiles)
      .where(eq(schema.coachClientProfiles.id, live.id));
    expect(row!.deletedAt).toBeNull();
    await repo.restampTombstones([]);
  });

  it("the CASCADE still removes an accepted profile if the profiles row goes another way", async () => {
    const { profile, code } = await readyCode();
    await accept(ATHLETE_E, code);
    await db.delete(schema.profiles).where(eq(schema.profiles.id, ATHLETE_E));
    const left = await db.select().from(schema.coachClientProfiles);
    expect(left.map((p) => p.id)).not.toContain(profile.id);
  });

  it("deletes never-accepted profiles after 90 days and never accepted ones", async () => {
    const repo = new ClientProfileRepository();
    const { profile: accepted, code } = await readyCode();
    await accept(ATHLETE_E, code);
    const cancelled = await newProfile(COACH_A, { displayName: "Cancelled" });
    await http(
      "DELETE",
      `/trainers/me/client-profiles/${cancelled.id}/invite`,
      COACH_A,
    );
    const neverSent = await newProfile(COACH_A, { displayName: "Never sent" });
    const expired = await newProfile(COACH_A, { displayName: "Expired" });
    await invite(COACH_A, expired.id);
    const fresh = await newProfile(COACH_A, { displayName: "Fresh" });

    const old = new Date(Date.now() - 100 * 86400_000);
    for (const id of [accepted.id, cancelled.id, neverSent.id, expired.id]) {
      await db
        .update(schema.coachClientProfiles)
        .set({ createdAt: old, cancelledAt: id === cancelled.id ? old : null })
        .where(eq(schema.coachClientProfiles.id, id));
    }
    await db
      .update(schema.trainerInviteCodes)
      .set({ expiresAt: old, createdAt: old });

    const t0 = new Date(Date.now() - 1000).toISOString();
    const now = new Date();
    expect(await repo.purgeUnaccepted(now)).toEqual({
      tombstoned: 3,
      purged: 0,
    });

    // Phase A: hidden, scrubbed, and reported to syncing devices.
    const list = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(t0)}`,
      COACH_A,
    );
    expect(list.json.deletedIds.sort()).toEqual(
      [cancelled.id, neverSent.id, expired.id].sort(),
    );
    const scrubbed = await db
      .select()
      .from(schema.coachClientProfiles)
      .where(eq(schema.coachClientProfiles.id, neverSent.id));
    expect(scrubbed[0]).toMatchObject({
      displayName: "Removed",
      contactEmail: null,
      contactPhone: null,
      goal: null,
      privateNotes: null,
    });
    // Running again changes nothing until the tombstones age.
    expect(await repo.purgeUnaccepted(now)).toEqual({
      tombstoned: 0,
      purged: 0,
    });

    // Phase B: 30 days on, the tombstones go for good.
    const later = new Date(now.getTime() + 31 * 86400_000);
    expect(await repo.purgeUnaccepted(later)).toEqual({
      tombstoned: 0,
      purged: 3,
    });
    const left = (await db.select().from(schema.coachClientProfiles)).map(
      (p) => p.id,
    );
    expect(left.sort()).toEqual([accepted.id, fresh.id].sort());
  });

  it("binds no Date as a raw query parameter, which postgres.js cannot send", async () => {
    // Sentry PERSISTENCE-BACKEND-A: every nightly sweep threw on staging since
    // PER-108 because the cutoff reached postgres.js as a Date. PGlite accepts
    // one, so the tests above passed; check what Drizzle actually binds.
    const params: unknown[] = [];
    holder.db = drizzle(pg, {
      schema,
      logger: { logQuery: (_query: string, p: unknown[]) => params.push(...p) },
    });
    try {
      await new ClientProfileRepository().purgeUnaccepted(new Date());
    } finally {
      holder.db = db;
    }
    expect(params.length).toBeGreaterThan(0);
    expect(params.filter((p) => p instanceof Date)).toEqual([]);
  });

  it("stamps a tombstone with when it was written, not when the sweep started", async () => {
    const repo = new ClientProfileRepository();
    const profile = await newProfile(COACH_A);
    await db
      .update(schema.coachClientProfiles)
      .set({ createdAt: new Date(Date.now() - 100 * 86400_000) })
      .where(eq(schema.coachClientProfiles.id, profile.id));

    // The cron read its clock 10 minutes ago, before its other sweeps ran.
    const sweepStarted = new Date(Date.now() - 10 * 60_000);
    const before = new Date(Date.now() - 1000);
    expect((await repo.purgeUnaccepted(sweepStarted)).tombstoned).toBe(1);
    const [row] = await db
      .select()
      .from(schema.coachClientProfiles)
      .where(eq(schema.coachClientProfiles.id, profile.id));
    expect(row!.deletedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(row!.updatedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());

    // So a device that listed during the sweep still hears about it.
    const asOfDuringSweep = new Date(sweepStarted.getTime() + 5 * 60_000);
    const list = await http(
      "GET",
      `/trainers/me/client-profiles?since=${encodeURIComponent(asOfDuringSweep.toISOString())}`,
      COACH_A,
    );
    expect(list.json.deletedIds).toEqual([profile.id]);
  });

  it("hard-deletes a profile the coach deleted, 30 days after the deletion", async () => {
    const repo = new ClientProfileRepository();
    const profile = await newProfile(COACH_A);
    await http("DELETE", `/trainers/me/client-profiles/${profile.id}`, COACH_A);
    expect((await repo.purgeUnaccepted(new Date())).purged).toBe(0);
    const later = new Date(Date.now() + 31 * 86400_000);
    expect((await repo.purgeUnaccepted(later)).purged).toBe(1);
  });
});

// ─── D7.9 Migration ──────────────────────────────────────────────────────────

describe(MIGRATION, () => {
  it("applies twice, backfills active relationships only, then runs down and up", async () => {
    const m = await baseDatabase();
    const mig = await read(MIGRATIONS, MIGRATION);
    const down = await read(ROLLBACKS, MIGRATION);
    const trainer = randomUUID();
    const [c1, c2, c3] = [randomUUID(), randomUUID(), randomUUID()];
    const programme = randomUUID();
    await m.exec(`
      insert into profiles (id, role) values
        ('${trainer}', 'personal_trainer'), ('${c1}', 'user'), ('${c2}', 'user'), ('${c3}', 'user');
      insert into pt_client_relationships (trainer_id, client_id, status, consent_given_at, updated_at) values
        ('${trainer}', '${c1}', 'active', '2026-08-01T00:00:00Z', now()),
        ('${trainer}', '${c2}', 'pending', null, now()),
        ('${trainer}', '${c3}', 'terminated', null, now());
      insert into nutrition_targets (user_id, daily_kcal, protein_g, carbs_g, fat_g, set_by_user_id)
        values ('${c1}', 2000, 150, 200, 60, '${trainer}');
      insert into workout_programs (id, name, days_per_week, created_by) values ('${programme}', 'Block', 4, '${trainer}');
      insert into program_assignments (program_id, client_id, assigned_by, start_date, status)
        values ('${programme}', '${c1}', '${trainer}', '2026-08-01', 'started');
      insert into trainer_invite_codes (trainer_id, code, status, expires_at)
        values ('${trainer}', 'GENRL1', 'active', now() + interval '1 day');
    `);

    await m.exec(mig);
    const snapshot = async () => ({
      rels: (
        await m.query(
          "select client_id, status, activated_at from pt_client_relationships order by client_id",
        )
      ).rows,
      settings: (
        await m.query(
          "select client_id, track_training, track_calories, sessions_per_week, revision from coach_client_settings",
        )
      ).rows,
    });
    const first = await snapshot();
    expect(first.settings).toEqual([
      {
        client_id: c1,
        track_training: true,
        track_calories: true,
        sessions_per_week: 4,
        revision: 1,
      },
    ]);
    const activated = first.rels as {
      client_id: string;
      activated_at: Date | null;
    }[];
    expect(activated.find((r) => r.client_id === c1)!.activated_at).toEqual(
      new Date("2026-08-01T00:00:00Z"),
    );
    expect(
      activated
        .filter((r) => r.client_id !== c1)
        .every((r) => r.activated_at === null),
    ).toBe(true);

    // Twice: a no-op.
    await m.exec(mig);
    expect(await snapshot()).toEqual(first);

    // No client writes to invite codes: only the coach's SELECT policy is left.
    const policies = async () =>
      (
        await m.query<{ policyname: string; cmd: string }>(
          `select policyname, cmd from pg_policies where tablename = 'trainer_invite_codes' order by policyname`,
        )
      ).rows;
    expect(await policies()).toEqual([
      { policyname: "Trainers can view own invite codes", cmd: "SELECT" },
    ]);

    // Purging an athlete's account removes an accepted profile (CASCADE).
    const fk = await m.query<{ confdeltype: string }>(
      `select confdeltype from pg_constraint where conname = 'coach_client_profiles_client_id_fkey'`,
    );
    expect(fk.rows).toEqual([{ confdeltype: "c" }]);

    // RLS on, no policies, on every new table.
    const rls = await m.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class where relname in
       ('coach_client_profiles','coach_client_setup_items','coach_client_settings','trainer_declarations')
       order by relname`,
    );
    expect(rls.rows.every((r) => r.relrowsecurity)).toBe(true);

    // The trigger stamps activated_at when a pending row becomes active.
    await m.exec(
      `update pt_client_relationships set status = 'active' where client_id = '${c2}'`,
    );
    const promoted = await m.query<{ activated_at: Date | null }>(
      `select activated_at from pt_client_relationships where client_id = '${c2}'`,
    );
    expect(promoted.rows[0]!.activated_at).not.toBeNull();

    // General codes: still one active per trainer; personal codes don't count.
    await expect(
      m.exec(
        `insert into trainer_invite_codes (trainer_id, code, status, expires_at) values ('${trainer}', 'GENRL2', 'active', now() + interval '1 day')`,
      ),
    ).rejects.toThrow();
    await m.exec(`
      insert into coach_client_profiles (id, trainer_id, display_name)
        values ('${programme}', '${trainer}', 'Lena');
      insert into trainer_invite_codes (trainer_id, code, status, expires_at, client_profile_id)
        values ('${trainer}', 'PERSN1', 'active', now() + interval '7 days', '${programme}');
    `);
    // CHECKs hold.
    await expect(
      m.exec(
        `insert into coach_client_profiles (trainer_id, display_name, status) values ('${trainer}', 'x', 'bogus')`,
      ),
    ).rejects.toThrow();
    await expect(
      m.exec(
        `insert into coach_client_settings (relationship_id, trainer_id, client_id, sessions_per_week)
         select id, trainer_id, client_id, 15 from pt_client_relationships where client_id = '${c2}'`,
      ),
    ).rejects.toThrow();

    // Down, then up again.
    await m.exec(down);
    const tables = await m.query<{ n: number }>(
      `select count(*)::int as n from pg_class where relname in
       ('coach_client_profiles','coach_client_setup_items','coach_client_settings','trainer_declarations')`,
    );
    expect(tables.rows[0]!.n).toBe(0);
    const cols = await m.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_name in ('pt_client_relationships','trainer_invite_codes')
         and column_name in ('activated_at','client_profile_id','client_request_id')`,
    );
    expect(cols.rows).toEqual([]);
    const general = await m.query<{ code: string }>(
      "select code from trainer_invite_codes",
    );
    expect(general.rows).toEqual([{ code: "GENRL1" }]);
    // The rollback puts the original write policies back.
    expect((await policies()).map((p) => p.cmd).sort()).toEqual([
      "INSERT",
      "SELECT",
      "UPDATE",
    ]);

    await m.exec(mig);
    expect((await snapshot()).settings).toHaveLength(2);
    await m.close();
  });
});

// ─── PER-212 per-area sharing on accept ──────────────────────────────────────

describe("PER-212: the athlete's per-area choice on accept", () => {
  const CHOSEN = {
    workouts: true,
    food: false,
    body: false,
    habits: true,
    photos: true,
    sleep: true,
  };
  const areasOf = async (trainerId: string, clientId: string) =>
    (
      await db
        .select()
        .from(schema.coachDataSharingAreas)
        .where(
          and(
            eq(schema.coachDataSharingAreas.trainerId, trainerId),
            eq(schema.coachDataSharingAreas.clientId, clientId),
          ),
        )
    )[0];

  it("a personal code stores the ticked areas, logs them, and /users/me/coaching returns them", async () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const { code } = await readyCode();
    const res = await http("POST", "/trainers/accept-invite-code", ATHLETE_E, {
      code,
      consent: true,
      // PER-239: Sleep is stored only with the v2 consent copy.
      consentVersion: "v2-2026-12",
      areas: CHOSEN,
    });
    expect(res.status).toBe(201);
    const rel = (await relationship(COACH_A, ATHLETE_E))!;
    expect(await areasOf(COACH_A, ATHLETE_E)).toMatchObject({
      relationshipId: rel.id,
      ...CHOSEN,
      source: "invite",
    });
    const [log] = await db
      .select()
      .from(schema.dataSharingConsents)
      .where(eq(schema.dataSharingConsents.clientId, ATHLETE_E));
    expect(log!.areas).toEqual(CHOSEN);
    expect(log!.consentVersion).toBe("v2-2026-12");

    const coaching = await http("GET", "/users/me/coaching", ATHLETE_E);
    expect(coaching.json.data.coaches[0]).toMatchObject({
      trainerId: COACH_A,
      sharing: CHOSEN,
    });
  });

  it("a general code stores the ticked areas on the pending request", async () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const created = await http("POST", "/trainers/me/invite-codes", COACH_D);
    const res = await http("POST", "/trainers/accept-invite-code", ATHLETE_E, {
      code: created.json.data.code,
      consent: true,
      consentVersion: "v2-2026-12",
      areas: { ...CHOSEN, workouts: false },
    });
    expect(res.status).toBe(201);
    expect((await relationship(COACH_D, ATHLETE_E))!.status).toBe("pending");
    expect(await areasOf(COACH_D, ATHLETE_E)).toMatchObject({
      ...CHOSEN,
      workouts: false,
      source: "invite",
    });
  });

  it("PER-239: a personal code from a v1 build with Sleep ticked stores and logs Sleep off, even with the flag on", async () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const { code } = await readyCode();
    const res = await http("POST", "/trainers/accept-invite-code", ATHLETE_E, {
      code,
      consent: true,
      consentVersion: "v1-2026-07",
      areas: CHOSEN,
    });
    expect(res.status).toBe(201);
    expect(await areasOf(COACH_A, ATHLETE_E)).toMatchObject({
      ...CHOSEN,
      sleep: false,
      source: "invite",
    });
    const logs = await db
      .select()
      .from(schema.dataSharingConsents)
      .where(eq(schema.dataSharingConsents.clientId, ATHLETE_E));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      source: "personal_invite_redeem",
      consentVersion: "v1-2026-07",
      areas: { ...CHOSEN, sleep: false },
    });
    const coaching = await http("GET", "/users/me/coaching", ATHLETE_E);
    expect(coaching.json.data.coaches[0].sharing).toEqual({
      ...CHOSEN,
      sleep: false,
    });
  });

  it("PER-239: a general code from a v1 build, or with an unrecognised version, stores and logs Sleep off, even with the flag on", async () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    for (const [coach, version] of [
      [COACH_D, "v1-2026-07"],
      [COACH_A, "latest"],
    ] as const) {
      const created = await http("POST", "/trainers/me/invite-codes", coach);
      const res = await http(
        "POST",
        "/trainers/accept-invite-code",
        ATHLETE_E,
        {
          code: created.json.data.code,
          consent: true,
          consentVersion: version,
          areas: CHOSEN,
        },
      );
      expect(res.status).toBe(201);
      expect(await areasOf(coach, ATHLETE_E)).toMatchObject({
        ...CHOSEN,
        sleep: false,
        source: "invite",
      });
      const [log] = await db
        .select()
        .from(schema.dataSharingConsents)
        .where(
          and(
            eq(schema.dataSharingConsents.clientId, ATHLETE_E),
            eq(schema.dataSharingConsents.trainerId, coach),
          ),
        );
      expect(log).toMatchObject({
        source: "invite_code_redeem",
        consentVersion: version,
        areas: { ...CHOSEN, sleep: false },
      });
    }
  });

  describe("PER-239 round 2: the Coach-tab PUT keeps the relationship's consent stamp current", () => {
    /** Athlete E accepts coach A's personal code under the v1 copy. */
    const acceptUnderV1 = async () => {
      const { code } = await readyCode();
      const res = await http(
        "POST",
        "/trainers/accept-invite-code",
        ATHLETE_E,
        {
          code,
          consent: true,
          consentVersion: "v1-2026-07",
          areas: { ...CHOSEN, sleep: false },
        },
      );
      expect(res.status).toBe(201);
      const rel = (await relationship(COACH_A, ATHLETE_E))!;
      expect(rel.consentVersion).toBe("v1-2026-07");
      return rel;
    };
    const put = (relationshipId: string, body: Record<string, unknown>) =>
      http(
        "PUT",
        `/clients/me/relationships/${relationshipId}/sharing`,
        ATHLETE_E,
        { areas: { ...CHOSEN, sleep: false }, ...body },
      );
    const withdrawRows = async () =>
      db
        .select()
        .from(schema.dataSharingConsents)
        .where(
          and(
            eq(schema.dataSharingConsents.clientId, ATHLETE_E),
            eq(schema.dataSharingConsents.action, "withdraw"),
          ),
        );

    it("a v2 PUT stamps the relationship, and ending coaching then logs the withdrawal under v2", async () => {
      const rel = await acceptUnderV1();
      const res = await put(rel.id, {
        areas: CHOSEN,
        consentVersion: "v2-2026-12",
      });
      expect(res.status).toBe(200);
      const stamped = (await relationship(COACH_A, ATHLETE_E))!;
      expect(stamped.consentVersion).toBe("v2-2026-12");
      expect(stamped.consentGivenAt!.getTime()).toBeGreaterThanOrEqual(
        rel.consentGivenAt!.getTime(),
      );

      const ended = await endCoachClientRelationship({
        trainerId: COACH_A,
        clientId: ATHLETE_E,
        initiatedBy: "client",
      });
      expect(ended.ok).toBe(true);
      const withdrawn = await withdrawRows();
      expect(withdrawn).toHaveLength(1);
      expect(withdrawn[0]).toMatchObject({
        trainerId: COACH_A,
        source: "leave_coach",
        consentVersion: "v2-2026-12",
      });
    });

    it("a PUT with no version, an older version or a malformed one leaves the stamp alone", async () => {
      const rel = await acceptUnderV1();
      for (const body of [
        {},
        { consentVersion: "" },
        { consentVersion: "v1-2025-01" },
        { consentVersion: "latest" },
      ]) {
        expect((await put(rel.id, body)).status).toBe(200);
        const after = (await relationship(COACH_A, ATHLETE_E))!;
        expect(after.consentVersion).toBe("v1-2026-07");
        expect(after.consentGivenAt).toEqual(rel.consentGivenAt);
      }
      await endCoachClientRelationship({
        trainerId: COACH_A,
        clientId: ATHLETE_E,
        initiatedBy: "client",
      });
      expect((await withdrawRows())[0]!.consentVersion).toBe("v1-2026-07");
    });

    it("never downgrades: a v1 PUT after a v2 one keeps v2", async () => {
      const rel = await acceptUnderV1();
      await put(rel.id, { consentVersion: "v2-2026-12" });
      await put(rel.id, { consentVersion: "v1-2026-07" });
      expect((await relationship(COACH_A, ATHLETE_E))!.consentVersion).toBe(
        "v2-2026-12",
      );
    });

    it("keeps the ownership check: another athlete's v2 PUT 404s and leaves the stamp alone", async () => {
      const rel = await acceptUnderV1();
      const res = await http(
        "PUT",
        `/clients/me/relationships/${rel.id}/sharing`,
        ATHLETE_F,
        { areas: CHOSEN, consentVersion: "v2-2026-12" },
      );
      expect(res.status).toBe(404);
      expect((await relationship(COACH_A, ATHLETE_E))!.consentVersion).toBe(
        "v1-2026-07",
      );
    });
  });

  it("PER-212 PR B: with the Sleep flag off, a ticked Sleep is stored, logged and returned as off", async () => {
    const { code } = await readyCode();
    const res = await http("POST", "/trainers/accept-invite-code", ATHLETE_E, {
      code,
      consent: true,
      consentVersion: "v1-2026-07",
      areas: CHOSEN,
    });
    expect(res.status).toBe(201);
    expect(await areasOf(COACH_A, ATHLETE_E)).toMatchObject({
      ...CHOSEN,
      sleep: false,
    });
    const [log] = await db
      .select()
      .from(schema.dataSharingConsents)
      .where(eq(schema.dataSharingConsents.clientId, ATHLETE_E));
    expect(log!.areas).toEqual({ ...CHOSEN, sleep: false });
    const coaching = await http("GET", "/users/me/coaching", ATHLETE_E);
    expect(coaching.json.data.coaches[0].sharing).toEqual({
      ...CHOSEN,
      sleep: false,
    });
  });

  it("an older build that sends no areas gets the legacy set", async () => {
    const { code } = await readyCode();
    expect((await accept(ATHLETE_E, code)).status).toBe(201);
    expect(await areasOf(COACH_A, ATHLETE_E)).toMatchObject({
      workouts: true,
      food: true,
      body: true,
      habits: true,
      photos: false,
      sleep: false,
      source: "legacy",
    });
  });

  it("a partial choice is refused before anything is written", async () => {
    const { code } = await readyCode();
    const { sleep: _sleep, ...partial } = CHOSEN;
    const res = await http("POST", "/trainers/accept-invite-code", ATHLETE_E, {
      code,
      consent: true,
      consentVersion: "v1-2026-07",
      areas: partial,
    });
    expect(res.status).toBe(422);
    expect(await relationship(COACH_A, ATHLETE_E)).toBeUndefined();
    expect(await areasOf(COACH_A, ATHLETE_E)).toBeUndefined();
  });

  it("existing relationships with no row read as the legacy set on /users/me/coaching", async () => {
    const res = await http("GET", "/users/me/coaching", ATHLETE_C);
    for (const c of res.json.data.coaches) {
      expect(c.sharing).toEqual({
        workouts: true,
        food: true,
        body: true,
        habits: true,
        photos: false,
        sleep: false,
      });
    }
  });
});

describe("invite delivery: email, and a notice for an existing account", () => {
  async function invitedWithEmail(email: string | null, coach = COACH_A) {
    const profile = await newProfile(coach, { contactEmail: email });
    await declare(coach);
    return profile;
  }
  const codeRow = async (code: string) =>
    (
      await db
        .select()
        .from(schema.trainerInviteCodes)
        .where(eq(schema.trainerInviteCodes.code, code))
    )[0]!;
  const registerLena = (email = "lena.park@example.com") =>
    db
      .update(schema.profiles)
      .set({ email })
      .where(eq(schema.profiles.id, ATHLETE_E));
  const sqsEvent = (body: string, messageId = "m-1") =>
    ({ Records: [{ messageId, body }] }) as unknown as Parameters<
      typeof handleClientInviteEvent
    >[0];
  /** Hand every queued message to the real worker, as SQS would. */
  async function drainInvites() {
    const messages = queue.sent.splice(0);
    for (const [i, message] of messages.entries()) {
      await handleClientInviteEvent(
        sqsEvent(JSON.stringify(message), `m-${i}`),
      );
    }
    return messages;
  }

  afterEach(() => {
    push.dispatchExisting.mockImplementation(async () => {});
  });

  it("the route only queues one message, the same for a new address and a registered one, and sends nothing itself", async () => {
    await registerLena();
    const registered = await invitedWithEmail("lena.park@example.com");
    const fresh = await invitedWithEmail("new.client@example.com");
    // Anything address-specific (the email, the account lookup's notice)
    // would hang here; the route must not wait on it.
    mail.send.mockReturnValue(new Promise(() => {}));
    push.dispatchExisting.mockImplementation(() => new Promise(() => {}));
    const a = await http(
      "POST",
      `/trainers/me/client-profiles/${registered.id}/invite`,
      COACH_A,
    );
    const b = await http(
      "POST",
      `/trainers/me/client-profiles/${fresh.id}/invite`,
      COACH_A,
    );
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(Object.keys(a.json.data).sort()).toEqual(
      Object.keys(b.json.data).sort(),
    );
    expect(mail.send).not.toHaveBeenCalled();
    expect(push.dispatchExisting).not.toHaveBeenCalled();
    expect(queue.sent).toEqual([
      { trainerId: COACH_A, profileId: registered.id, code: a.json.data.code },
      { trainerId: COACH_A, profileId: fresh.id, code: b.json.data.code },
    ]);
  });

  it("the worker emails the contact address with the coach, the code and the link; no notice without an account", async () => {
    const profile = await invitedWithEmail("new.client@example.com");
    const res = await http(
      "POST",
      `/trainers/me/client-profiles/${profile.id}/invite`,
      COACH_A,
    );
    expect(res.status).toBe(201);
    const { code, link, expiresAt } = res.json.data;
    expect(mail.send).not.toHaveBeenCalled();
    await drainInvites();
    expect(mail.send).toHaveBeenCalledTimes(1);
    const sent = mail.send.mock.calls[0]![0];
    expect(sent.to).toBe("new.client@example.com");
    expect(sent.subject).toBe(
      "Ellie has set you up as their client on Persistence",
    );
    expect(sent.text).toContain("Ellie will be your coach");
    expect(sent.text).toContain("Hi Lena");
    expect(sent.text).toContain(`Your code: ${code}`);
    expect(sent.text).toContain(link);
    expect(sent.text).toContain(
      `Expires: ${new Date(expiresAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/London",
      })}`,
    );
    expect(sent.html).toContain(code);
    expect(sent.html).toContain(`href="${link}"`);
    expect(sent.idempotencyKey).toBe(
      `client-invite/${(await codeRow(code)).id}`,
    );
    expect(push.dispatchExisting).not.toHaveBeenCalled();
    expect(Object.keys(res.json.data).sort()).toEqual([
      "code",
      "expiresAt",
      "link",
    ]);
  });

  it("the worker notifies the existing account (any case) with a link that opens accept-invite", async () => {
    await registerLena("Lena.Park@Example.com");
    const profile = await invitedWithEmail("lena.park@example.com");
    const { code, link } = await invite(COACH_A, profile.id);
    expect(push.dispatchExisting).not.toHaveBeenCalled();
    await drainInvites();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
    expect(push.dispatchExisting).toHaveBeenCalledWith(
      ATHLETE_E,
      expect.objectContaining({
        type: "coach_invite",
        title: "Ellie invited you to train with them",
        message: `Open the invite to see what's ready. Your code is ${code}.`,
        data: { code, deepLink: link },
        relatedEntityType: "trainer_invite_code",
        relatedEntityId: (await codeRow(code)).id,
      }),
    );
    expect(link).toBe(`persistencemobile://accept-invite?code=${code}`);
  });

  it("a failed email: the notice still goes, the worker asks for a retry, and the retry sends no second notice", async () => {
    await registerLena();
    mail.send.mockRejectedValueOnce(new Error("Resend send-email failed: 500"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const profile = await invitedWithEmail("lena.park@example.com");
    await invite(COACH_A, profile.id);
    const [message] = queue.sent.splice(0);
    const event = sqsEvent(JSON.stringify(message));
    await expect(handleClientInviteEvent(event)).rejects.toThrow(
      `client invite delivery for profile ${profile.id} will be retried`,
    );
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `[client-invite] email failed for profile ${profile.id}:`,
      "Resend send-email failed: 500",
    );
    // SQS redelivers the same message.
    await expect(handleClientInviteEvent(event)).resolves.toEqual({
      status: "delivered",
    });
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(mail.send.mock.calls[1]![0].idempotencyKey).toBe(
      mail.send.mock.calls[0]![0].idempotencyKey,
    );
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
    // The logs name no address and no code.
    const logged = JSON.stringify([warn.mock.calls, log.mock.calls]);
    expect(logged).not.toContain("example.com");
    expect(logged).not.toContain(message!.code);
    warn.mockRestore();
    log.mockRestore();
  });

  it("a failed notice asks for a retry; the retry notifies once and the email keeps its key", async () => {
    await registerLena();
    vi.spyOn(NotificationRepository.prototype, "create").mockRejectedValueOnce(
      new Error("db down"),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const profile = await invitedWithEmail("lena.park@example.com");
    await invite(COACH_A, profile.id);
    const [message] = queue.sent.splice(0);
    const event = sqsEvent(JSON.stringify(message));
    await expect(handleClientInviteEvent(event)).rejects.toThrow();
    expect(warn).toHaveBeenCalledWith(
      `[client-invite] notification failed for profile ${profile.id}:`,
      "db down",
    );
    await handleClientInviteEvent(event);
    await handleClientInviteEvent(event);
    const notices = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, ATHLETE_E));
    expect(notices).toHaveLength(1);
    expect(
      new Set(mail.send.mock.calls.map((c) => c[0].idempotencyKey)),
    ).toEqual(new Set([`client-invite/${notices[0]!.relatedEntityId}`]));
    warn.mockRestore();
  });

  it("a replay queues the same code again but sends no second notice; a resend notifies the new code", async () => {
    await registerLena();
    const profile = await invitedWithEmail("lena.park@example.com");
    const first = await invite(COACH_A, profile.id, "key-1");
    const again = await invite(COACH_A, profile.id, "key-1");
    expect(again.code).toBe(first.code);
    await drainInvites();
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(mail.send.mock.calls[1]![0].idempotencyKey).toBe(
      mail.send.mock.calls[0]![0].idempotencyKey,
    );
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
    const resent = await invite(COACH_A, profile.id);
    expect(resent.code).not.toBe(first.code);
    await drainInvites();
    expect(push.dispatchExisting).toHaveBeenCalledTimes(2);
    expect(push.dispatchExisting.mock.calls[1]![1].data).toEqual({
      code: resent.code,
      deepLink: resent.link,
    });
  });

  it("two workers delivering the same invite at once write one notice", async () => {
    await registerLena();
    const profile = await invitedWithEmail("lena.park@example.com");
    await invite(COACH_A, profile.id);
    const [message] = queue.sent.splice(0);
    const body = JSON.stringify(message);
    // PGlite is one connection and runs transactions one at a time, so the
    // race itself can't be staged: on Postgres the two already-notified reads
    // would both see nothing. What prevents that is the per-code lock taken
    // before the read, so record each delivery's notice queries in order.
    const codeId = (await codeRow(message!.code)).id;
    const steps: string[] = [];
    holder.db = drizzle(pg, {
      schema,
      logger: {
        logQuery: (query: string, params: unknown[]) => {
          if (/pg_advisory_xact_lock/.test(query)) {
            steps.push(`lock:${String(params[0])}`);
          } else if (/^select[\s\S]*from "notifications"/i.test(query)) {
            steps.push("check");
          } else if (/^insert into "notifications"/i.test(query)) {
            steps.push("insert");
          }
        },
      },
    });
    try {
      await Promise.all([
        handleClientInviteEvent(sqsEvent(body, "m-a")),
        handleClientInviteEvent(sqsEvent(body, "m-b")),
      ]);
    } finally {
      holder.db = db;
    }
    const lock = `lock:coach_invite_${codeId}`;
    expect(steps).toEqual([lock, "check", "insert", lock, "check"]);
    const notices = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, ATHLETE_E));
    expect(notices).toHaveLength(1);
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledTimes(2);
  });

  it("the push goes only after the notice is committed, and a failed push is not retried", async () => {
    await registerLena();
    const profile = await invitedWithEmail("lena.park@example.com");
    await invite(COACH_A, profile.id);
    const [message] = queue.sent.splice(0);
    // Read through the shared connection: inside an open transaction this
    // would wait on it, so seeing the row proves it is already committed.
    const seenAtPush: number[] = [];
    push.dispatchExisting.mockImplementationOnce(async (userId: string) => {
      const rows = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.userId, userId));
      seenAtPush.push(rows.length);
      // dispatchExisting swallows its own failures; a throw here stands in
      // for one that escaped.
      throw new Error("expo down");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const event = sqsEvent(JSON.stringify(message));
    await expect(handleClientInviteEvent(event)).rejects.toThrow();
    expect(seenAtPush).toEqual([1]);
    // The redelivery finds the committed notice and pushes nothing more.
    await handleClientInviteEvent(event);
    expect(push.dispatchExisting).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("a code cancelled or replaced while queued is not delivered", async () => {
    await registerLena();
    const profile = await invitedWithEmail("lena.park@example.com");
    await invite(COACH_A, profile.id);
    const cancelled = await http(
      "DELETE",
      `/trainers/me/client-profiles/${profile.id}/invite`,
      COACH_A,
    );
    expect(cancelled.status).toBe(204);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await drainInvites();
    expect(mail.send).not.toHaveBeenCalled();
    expect(push.dispatchExisting).not.toHaveBeenCalled();
    expect(log.mock.calls.flat().join(" ")).toContain('"status":"no_target"');
    log.mockRestore();
  });

  it("if the queue is unavailable the route still answers 201 and emails inline, with no account lookup or notice", async () => {
    await registerLena();
    queue.send.mockRejectedValueOnce(
      new Error("client invite queue is not configured"),
    );
    queue.send.mockRejectedValueOnce(new Error("SQS 503"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const registered = await invitedWithEmail("lena.park@example.com");
    const fresh = await invitedWithEmail("new.client@example.com");
    const a = await invite(COACH_A, registered.id);
    const b = await invite(COACH_A, fresh.id);
    expect(queue.sent).toEqual([]);
    expect(mail.send.mock.calls.map((c) => c[0].to)).toEqual([
      "lena.park@example.com",
      "new.client@example.com",
    ]);
    expect(mail.send.mock.calls[0]![0].idempotencyKey).toBe(
      `client-invite/${(await codeRow(a.code)).id}`,
    );
    expect(mail.send.mock.calls[1]![0].text).toContain(b.code);
    expect(push.dispatchExisting).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      `[client-invite] enqueue failed for profile ${registered.id}:`,
      "client invite queue is not configured",
    );
    // A failed inline email is reported too, and still a 201.
    queue.send.mockRejectedValueOnce(new Error("SQS 503"));
    mail.send.mockRejectedValueOnce(new Error("Resend down"));
    const again = await http(
      "POST",
      `/trainers/me/client-profiles/${fresh.id}/invite`,
      COACH_A,
    );
    expect(again.status).toBe(201);
    expect(warn).toHaveBeenCalledWith(
      `[client-invite] fallback email failed for profile ${fresh.id}:`,
      "Resend down",
    );
    warn.mockRestore();
  });

  it("sends nothing without a contact email, for another coach's profile, or to the coach's own account", async () => {
    const none = await invitedWithEmail(null);
    await invite(COACH_A, none.id);
    await drainInvites();
    expect(mail.send).not.toHaveBeenCalled();
    expect(push.dispatchExisting).not.toHaveBeenCalled();

    const theirs = await invitedWithEmail("someone@example.com");
    await declare(COACH_D);
    const denied = await http(
      "POST",
      `/trainers/me/client-profiles/${theirs.id}/invite`,
      COACH_D,
    );
    expect(denied.status).toBe(404);
    expect(queue.sent).toEqual([]);

    await db
      .update(schema.profiles)
      .set({ email: "ellie@example.com" })
      .where(eq(schema.profiles.id, COACH_A));
    const self = await invitedWithEmail("ellie@example.com");
    await invite(COACH_A, self.id);
    await drainInvites();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(push.dispatchExisting).not.toHaveBeenCalled();
  });

  it("only delivers a code that is this coach's for this profile; a nameless coach is 'Your coach'", async () => {
    const profile = await invitedWithEmail("new.client@example.com");
    const { code } = await invite(COACH_A, profile.id);
    queue.sent.length = 0;
    const deps = {
      mailer: mail.send as unknown as DeliveryDeps["mailer"],
      notices: new NotificationRepository(),
      dispatcher: {
        dispatchExisting: push.dispatchExisting,
      } as unknown as DeliveryDeps["dispatcher"],
    };
    // Another coach, or a code that isn't this profile's: nothing, no retry.
    await expect(
      deliverClientInvite(COACH_D, profile.id, code, deps),
    ).resolves.toEqual({ status: "no_target", retry: false });
    await expect(
      deliverClientInvite(COACH_A, profile.id, "ZZZZZZ", deps),
    ).resolves.toEqual({ status: "no_target", retry: false });
    expect(mail.send).not.toHaveBeenCalled();

    await db
      .update(schema.profiles)
      .set({ fullName: null })
      .where(eq(schema.profiles.id, COACH_A));
    mail.send.mockRejectedValueOnce("timeout");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      deliverClientInvite(COACH_A, profile.id, code, deps),
    ).resolves.toEqual({ status: "delivered", retry: true });
    expect(mail.send.mock.calls[0]![0].subject).toBe(
      "Your coach has set you up as their client on Persistence",
    );
    expect(warn).toHaveBeenCalledWith(
      `[client-invite] email failed for profile ${profile.id}:`,
      "timeout",
    );
    warn.mockRestore();
  });

  it("a missing Resend key is reported but not retried", async () => {
    const { ResendNotConfiguredError } =
      await import("../../leads/resendClient");
    const profile = await invitedWithEmail("new.client@example.com");
    const { code } = await invite(COACH_A, profile.id);
    mail.send.mockRejectedValueOnce(new ResendNotConfiguredError());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      deliverClientInvite(COACH_A, profile.id, code),
    ).resolves.toEqual({ status: "delivered", retry: false });
    warn.mockRestore();
  });

  it("a refusal that would repeat (bad address, reused key) is reported but not retried; a server error is", async () => {
    const { ResendSendError } = await import("../../leads/resendClient");
    const profile = await invitedWithEmail("bob@gmail");
    const { code } = await invite(COACH_A, profile.id);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mail.send.mockRejectedValueOnce(
      new ResendSendError(422, "Unprocessable Entity"),
    );
    await expect(
      deliverClientInvite(COACH_A, profile.id, code),
    ).resolves.toEqual({ status: "delivered", retry: false });
    mail.send.mockRejectedValueOnce(new ResendSendError(409, "Conflict"));
    await expect(
      deliverClientInvite(COACH_A, profile.id, code),
    ).resolves.toEqual({ status: "delivered", retry: false });
    mail.send.mockRejectedValueOnce(
      new ResendSendError(503, "Service Unavailable"),
    );
    await expect(
      deliverClientInvite(COACH_A, profile.id, code),
    ).resolves.toEqual({ status: "delivered", retry: true });
    warn.mockRestore();
  });

  it("skips a deleted account", async () => {
    await db
      .update(schema.profiles)
      .set({ email: "lena.park@example.com", deletedAt: new Date() })
      .where(eq(schema.profiles.id, ATHLETE_E));
    const profile = await invitedWithEmail("lena.park@example.com");
    await invite(COACH_A, profile.id);
    await drainInvites();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(push.dispatchExisting).not.toHaveBeenCalled();
  });
});

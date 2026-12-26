import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
  PgDialect,
  PgSelectBase,
  getTableConfig,
  type PgTable,
} from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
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
import * as schema from "@persistence/db/schema";

/**
 * PER-156 — the AI weekly summary as a shared server cache, generated on read,
 * end to end on PGlite with the shipped migrations, through the real GET and
 * POST routes, scope check, evidence, cache, lease and usage log.
 *
 * Stubbed edges only: the JWT (bearer token = user id), the coach's
 * entitlement and AI budget (own suites), and the Bedrock SDK — `sdk.create`
 * counts every call that would have reached the AI.
 *
 * Covers: the first-week gate, a cache hit across reads from two devices,
 * concurrent reads making one AI call, regeneration on new evidence, the
 * 24-hour freshness window, the daily cap, switch gating, another coach's
 * 403 and separate per-relationship caches, the lease, the 1.2.0
 * client-detail contract (aggregate + lazy POST), and the migration.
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
vi.mock("../../../entitlement/assertEntitlement", async (original) => ({
  ...(await original<object>()),
  assertEntitlement: async () => ({ allowed: true }),
}));
const budget = vi.hoisted(() => ({ allowed: true }));
vi.mock("../../../ai/aiBudget", () => ({
  AI_BUDGET_EXHAUSTED_BODY: { error: "ai_budget_exhausted" },
  hasAiBudget: async () => budget.allowed,
}));
const sdk = vi.hoisted(() => {
  const state = {
    create: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
  };
  // The same answers whichever provider AI_PROVIDER picks.
  class Client {
    messages = {
      create: (...args: unknown[]) =>
        (state.create as (...a: unknown[]) => unknown)(...args),
    };
  }
  return Object.assign(state, { Client });
});
vi.mock("@anthropic-ai/bedrock-sdk", () => ({ AnthropicBedrock: sdk.Client }));
vi.mock("@anthropic-ai/sdk", () => ({ default: sdk.Client }));

import Elysia from "elysia";
import { coreErrorHandler } from "../../../../shared/errorHandler";
import { trainersMeGenerateClientAiSummaryHandler } from "../../clients/trainersMeGenerateClientAiSummaryHandler";
import { SUMMARY_READ_TIMING } from "../weeklySummaryRead";
import {
  AI_COACH_SUMMARY_DAILY_LIMIT,
  AI_COACH_SUMMARY_ENDPOINT,
  ClientAiSummaryRepository,
} from "../../../repositories/clientAiSummaryRepository";
import { ClientDetailRepository } from "../../../repositories/clientDetailRepository";
import { addDays, localDateIn } from "../../../adherence/computeAdherence";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const MIGRATIONS = "../../../../../../../supabase/migrations/";
const ROLLBACKS = "../../../../../../../supabase/rollbacks/";
const read = (dir: string, file: string) =>
  readFile(new URL(`${dir}${file}`, import.meta.url), "utf8");
const MIGRATION = "20261129231500_client_ai_summary_cache.sql";

const dialect = new PgDialect();

const BASE_TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachDataSharingAreas,
  schema.dataSharingConsents,
  schema.trainerClientNotes,
  schema.nutritionTargets,
  schema.notifications,
  schema.trainerActionsAudit,
  schema.workoutPrograms,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.clientAiSummaries,
  schema.workoutSessions,
  schema.nutritionEntries,
  schema.clientDataAccessLog,
  schema.aiUsageLog,
  schema.coachForms,
  schema.coachFormVersions,
  schema.coachFormRequests,
  schema.coachFormResponses,
  schema.nutritionPlans,
  schema.nutritionPlanAssignments,
];

/** Same helper as the PER-114/115 suites: columns, defaults, plain uniques. */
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

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

async function rebuild(withMigration = true): Promise<void> {
  await pg.exec(
    "drop schema if exists public cascade; drop schema if exists auth cascade; create schema public; create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';",
  );
  for (const table of BASE_TABLES) await pg.exec(ddl(table));
  await pg.exec(
    "alter table pt_client_relationships drop column activated_at, drop column client_profile_id;",
  );
  // client_ai_summaries as it was before this migration.
  await pg.exec(
    "alter table client_ai_summaries drop column evidence_key, drop column confirmed_covers_date;",
  );
  await pg.exec(
    await read(MIGRATIONS, "20260626110000_trainer_invite_codes.sql"),
  );
  await pg.exec(
    await read(
      MIGRATIONS,
      "20261120120000_coaching_relationships_client_profiles.sql",
    ),
  );
  await pg.exec(
    await read(MIGRATIONS, "20261121000100_nutrition_target_history.sql"),
  );
  if (withMigration) await pg.exec(await read(MIGRATIONS, MIGRATION));
}

// Thursday 26 Nov 2026, 10:00 GMT (London): concluded day Wed 25th. Only
// `Date` is faked; timers are real.
const NOW = new Date("2026-11-26T10:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

const COACH_A = randomUUID();
const COACH_B = randomUUID();
const COACH_D = randomUUID();
const ATHLETE_C = randomUUID();
const REL_AC = randomUUID();
const REL_BC = randomUUID();

const app = new Elysia()
  .use(coreErrorHandler)
  .use(trainersMeGenerateClientAiSummaryHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** One read from a device: GET (new screens) or POST (1.2.0 bundles). */
async function readSummary(
  actor: string,
  opts: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<{ status: number; json: Json }> {
  const method = opts.method ?? "GET";
  const res = await app.handle(
    new Request(
      `http://localhost/trainers/me/clients/${ATHLETE_C}/ai-summary`,
      {
        method,
        headers: {
          authorization: `Bearer ${actor}`,
          ...(method === "POST" ? { "content-type": "application/json" } : {}),
        },
        ...(method === "POST" ? { body: JSON.stringify(opts.body ?? {}) } : {}),
      },
    ),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

/**
 * The client-detail aggregate's module g, as coach A's 1.2.0 phone reads it:
 * the concluded day is yesterday in the client's zone, as in the aggregate.
 */
function aggregate() {
  const now = new Date();
  const coversDate = addDays(localDateIn(now, "Europe/London"), -1);
  return new ClientDetailRepository().getAiSummaryModule(
    COACH_A,
    ATHLETE_C,
    coversDate,
    now,
  );
}

/**
 * One 1.2.0 screen open (`ClientDetailContainer`): read the aggregate; when
 * its `summary` is null, fire the lazy POST once, ignore its response and
 * read the aggregate again.
 */
async function open120() {
  const first = await aggregate();
  if (first.summary != null) return first;
  await readSummary(COACH_A, { method: "POST", body: { manual: false } });
  return aggregate();
}

let calls = 0;
function toolResponse() {
  calls += 1;
  return {
    stop_reason: "tool_use",
    content: [
      {
        type: "tool_use",
        name: "report_summary",
        input: {
          headline: `Summary ${calls}.`,
          areas: [{ area: "training", status: "good", text: "On track." }],
          ask: "Ask about sleep.",
        },
      },
    ],
  };
}

async function count(table: string): Promise<number> {
  const r = await pg.query<{ n: number }>(
    `select count(*)::int as n from ${table}`,
  );
  return r.rows[0]!.n;
}

async function session(completedAt: Date): Promise<void> {
  await pg.query(
    `insert into workout_sessions (user_id, status, completed_at) values ($1, 'completed', $2)`,
    [ATHLETE_C, completedAt.toISOString()],
  );
}

/** A completed form from coach A's current cycle. */
async function checkIn(submittedAt: Date): Promise<void> {
  const formId = randomUUID();
  const versionId = randomUUID();
  const requestId = randomUUID();
  await pg.query(
    `insert into coach_forms (id, trainer_id, title, current_version_id) values ($1, $2, 'Weekly check-in', $3)`,
    [formId, COACH_A, versionId],
  );
  await pg.query(
    `insert into coach_form_versions (id, form_id, version, questions) values ($1, $2, 1, $3)`,
    [
      versionId,
      formId,
      JSON.stringify([
        { id: "energy", type: "scale", prompt: "Energy", required: true },
      ]),
    ],
  );
  await pg.query(
    `insert into coach_form_requests (id, trainer_id, client_id, relationship_id, form_id, form_version_id, trigger, period_key, sent_at, status)
     values ($1, $2, $3, $4, $5, $6, 'schedule', $7, $8, 'completed')`,
    [
      requestId,
      COACH_A,
      ATHLETE_C,
      REL_AC,
      formId,
      versionId,
      submittedAt.toISOString(),
      submittedAt.toISOString(),
    ],
  );
  await pg.query(
    `insert into coach_form_responses (request_id, client_id, answers, submitted_at) values ($1, $2, $3, $4)`,
    [requestId, ATHLETE_C, JSON.stringify({ energy: 4 }), submittedAt],
  );
}

async function seed(): Promise<void> {
  await pg.query(
    `insert into profiles (id, role, full_name, timezone) values
      ($1, 'personal_trainer', 'Coach A', 'Europe/London'),
      ($2, 'personal_trainer', 'Coach B', 'Europe/London'),
      ($3, 'personal_trainer', 'Coach D', 'Europe/London'),
      ($4, 'user', 'Cal', 'Europe/London')`,
    [COACH_A, COACH_B, COACH_D, ATHLETE_C],
  );
  await pg.query(
    `insert into pt_client_relationships (id, trainer_id, client_id, status, activated_at) values
      ($1, $3, $5, 'active', '2026-09-01T09:00:00Z'),
      ($2, $4, $5, 'active', '2026-09-01T09:00:00Z')`,
    [REL_AC, REL_BC, COACH_A, COACH_B, ATHLETE_C],
  );
  // Training tracked, no calorie target: the evidence only moves when a
  // session (or, with Check-ins on, a form answer) is logged.
  await pg.query(
    `insert into coach_client_settings (relationship_id, trainer_id, client_id, track_training, track_calories, sessions_per_week, features) values
      ($1, $3, $5, true, false, 3, '{}'),
      ($2, $4, $5, true, false, 2, '{}')`,
    [REL_AC, REL_BC, COACH_A, COACH_B, ATHLETE_C],
  );
  await session(new Date("2026-11-24T18:00:00Z"));
}

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec("create role anon; create role authenticated;");
  db = drizzle(pg, { schema });
  holder.db = db;
  const execute = db.execute.bind(db);
  vi.spyOn(db, "execute").mockImplementation(
    (async (query: Parameters<typeof execute>[0]) =>
      (await execute(query)).rows) as unknown as typeof db.execute,
  );
});
afterAll(async () => {
  await pg.close();
});

const timing = { ...SUMMARY_READ_TIMING };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls = 0;
  budget.allowed = true;
  sdk.create = vi.fn(async () => toolResponse());
  Object.assign(SUMMARY_READ_TIMING, { pollMs: 5, peerWaitMs: 2_000 });
  await rebuild();
  await seed();
});
afterEach(() => {
  vi.useRealTimers();
  Object.assign(SUMMARY_READ_TIMING, timing);
});

describe("first week", () => {
  it("no summary until 7 days after starting with this coach — then one on read", async () => {
    await pg.query(
      "update pt_client_relationships set activated_at = $1 where id = $2",
      ["2026-11-20T09:00:00Z", REL_AC],
    );
    const early = await readSummary(COACH_A);
    expect(early.json.data).toMatchObject({
      state: "firstWeek",
      firstSummaryOn: "2026-11-27",
      summary: null,
    });
    expect(sdk.create).not.toHaveBeenCalled();
    expect(await count("client_ai_summaries")).toBe(0);
    expect(await count("ai_usage_log")).toBe(0);

    vi.setSystemTime(new Date("2026-11-27T08:00:00Z"));
    const due = await readSummary(COACH_A);
    expect(due.json.data.state).toBe("ready");
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });
});

describe("the shared cache", () => {
  it("one summary across reads from two devices (GET and the 1.2.0 POST): one AI call", async () => {
    const phone = await readSummary(COACH_A);
    expect(phone.status).toBe(200);
    expect(phone.json.data).toMatchObject({
      state: "ready",
      headline: "Summary 1.",
      coversDate: "2026-11-25",
      refreshing: false,
    });

    vi.setSystemTime(at(0.5));
    const web = await readSummary(COACH_A);
    const old120 = await readSummary(COACH_A, { method: "POST" });
    for (const other of [web, old120]) {
      expect(other.json.data.headline).toBe("Summary 1.");
      expect(other.json.data.generatedAt).toBe(phone.json.data.generatedAt);
    }
    expect(sdk.create).toHaveBeenCalledTimes(1);
    expect(await count("client_ai_summaries")).toBe(1);
    expect(await count("ai_usage_log")).toBe(1);
    // The lease is released once the summary is stored.
    expect(await count("client_ai_summary_claims")).toBe(0);
    const stored = await pg.query<{ evidence_key: string }>(
      "select evidence_key from client_ai_summaries",
    );
    expect(stored.rows[0]!.evidence_key).toMatch(/^v1:/);
  });

  it("concurrent reads from several devices make a single AI call", async () => {
    sdk.create = vi.fn(
      () => new Promise((r) => setTimeout(() => r(toolResponse()), 60)),
    );
    const reads = await Promise.all([
      readSummary(COACH_A),
      readSummary(COACH_A),
      readSummary(COACH_A, { method: "POST" }),
      readSummary(COACH_A),
    ]);
    expect(sdk.create).toHaveBeenCalledTimes(1);
    for (const r of reads) {
      expect(r.status).toBe(200);
      expect(r.json.data.headline).toBe("Summary 1.");
    }
    expect(await count("client_ai_summaries")).toBe(1);
    expect(await count("ai_usage_log")).toBe(1);
  });

  it("concurrent reads while a cached summary is being refreshed: one call; the others serve the cache, refreshing", async () => {
    await readSummary(COACH_A);
    vi.setSystemTime(at(25));
    await session(at(24));
    sdk.create = vi.fn(
      () => new Promise((r) => setTimeout(() => r(toolResponse()), 60)),
    );
    const reads = await Promise.all([
      readSummary(COACH_A),
      readSummary(COACH_A),
      readSummary(COACH_A),
    ]);
    expect(sdk.create).toHaveBeenCalledTimes(1);
    const headlines = reads.map((r) => r.json.data.headline).sort();
    expect(headlines).toEqual(["Summary 1.", "Summary 1.", "Summary 2."]);
    expect(
      reads
        .filter((r) => r.json.data.refreshing)
        .map((r) => r.json.data.headline),
    ).toEqual(["Summary 1.", "Summary 1."]);
    expect((await readSummary(COACH_A)).json.data.headline).toBe("Summary 2.");
  });
});

describe("the regeneration rule", () => {
  it("new evidence and over 24 hours old → regenerated; earlier rows are kept", async () => {
    await readSummary(COACH_A);
    vi.setSystemTime(at(25));
    await session(at(24));
    const res = await readSummary(COACH_A);
    expect(res.json.data).toMatchObject({
      headline: "Summary 2.",
      coversDate: "2026-11-26",
      canManualRefresh: false,
    });
    expect(sdk.create).toHaveBeenCalledTimes(2);
    expect(await count("client_ai_summaries")).toBe(2);
  });

  it("over 24 hours old but the evidence still matches → reused, no AI call", async () => {
    await readSummary(COACH_A);
    vi.setSystemTime(at(25));
    const res = await readSummary(COACH_A);
    expect(res.json.data.headline).toBe("Summary 1.");
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  describe("the coach reads it in their own language (PER-246)", () => {
    const setLanguage = (id: string, language: string) =>
      pg.query("update profiles set language = $2 where id = $1", [
        id,
        language,
      ]);
    const prompt = (call: number) =>
      sdk.create.mock.calls[call][0].messages[0].content[0].text as string;
    afterEach(() => vi.unstubAllEnvs());

    it("a coach who switches to German gets the next summary in German; the client's language doesn't matter", async () => {
      vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
      await setLanguage(ATHLETE_C, "de");
      await readSummary(COACH_A);
      expect(prompt(0)).not.toContain("ANSWER LANGUAGE");

      await setLanguage(COACH_A, "de");
      vi.setSystemTime(at(25));
      const res = await readSummary(COACH_A);
      expect(res.json.data.headline).toBe("Summary 2.");
      expect(prompt(1)).toContain("ANSWER LANGUAGE: German");

      // The evidence and the language both match: kept, no AI call.
      vi.setSystemTime(at(50));
      await readSummary(COACH_A);
      expect(sdk.create).toHaveBeenCalledTimes(2);
    });

    it("while German is hidden, a saved German choice changes nothing", async () => {
      vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
      await readSummary(COACH_A);
      await setLanguage(COACH_A, "de");
      vi.setSystemTime(at(25));
      const res = await readSummary(COACH_A);
      expect(res.json.data.headline).toBe("Summary 1.");
      expect(sdk.create).toHaveBeenCalledTimes(1);
      expect(prompt(0)).not.toContain("ANSWER LANGUAGE");
    });
  });

  it("new evidence inside 24 hours → the cached summary until it is a day old", async () => {
    await readSummary(COACH_A);
    vi.setSystemTime(at(14)); // Fri 00:00 London: a new day, but 14h old
    await session(at(13));
    const res = await readSummary(COACH_A);
    expect(res.json.data.headline).toBe("Summary 1.");
    // The 1.2.0 Regenerate button is offered: today's generation is unspent.
    expect(res.json.data.canManualRefresh).toBe(true);
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it("daily cap: at most one generation per relationship per day, even on manual refresh", async () => {
    await readSummary(COACH_A);
    vi.setSystemTime(at(1));
    await session(at(0.5));
    const sameDay = await readSummary(COACH_A, {
      method: "POST",
      body: { manual: true },
    });
    expect(sameDay.json.data.headline).toBe("Summary 1.");
    expect(sameDay.json.data.canManualRefresh).toBe(false);
    expect(sdk.create).toHaveBeenCalledTimes(1);

    // The next client-local day, a manual refresh may run (it skips only the
    // 24-hour wait)…
    vi.setSystemTime(at(15));
    const nextDay = await readSummary(COACH_A, {
      method: "POST",
      body: { manual: true },
    });
    expect(nextDay.json.data.headline).toBe("Summary 2.");
    expect(sdk.create).toHaveBeenCalledTimes(2);

    // …once.
    vi.setSystemTime(at(16));
    await session(at(15.5));
    await readSummary(COACH_A, { method: "POST", body: { manual: true } });
    await readSummary(COACH_A);
    expect(sdk.create).toHaveBeenCalledTimes(2);
  });
});

describe("the 1.2.0 client-detail contract (aggregate + lazy POST)", () => {
  it("the aggregate shows a summary only while the read would serve it, so the 1.2.0 auto-POST keeps it fresh", async () => {
    const first = await open120();
    expect(first.summary).toContain("Summary 1.");
    expect(first.canManualRefresh).toBe(false);
    expect(sdk.create).toHaveBeenCalledTimes(1);

    // A day on, with a new session: the aggregate no longer shows the old
    // summary, so the 1.2.0 POST fires and regenerates it.
    vi.setSystemTime(at(25));
    await session(at(24));
    expect((await aggregate()).summary).toBeNull();
    const next = await open120();
    expect(next.summary).toContain("Summary 2.");
    expect(next.coversDate).toBe("2026-11-26");
    expect(sdk.create).toHaveBeenCalledTimes(2);
    expect(await count("ai_usage_log")).toBe(2);
  });

  it("unchanged evidence: the POST reuses the cache and the aggregate shows it again, with no POST on every open", async () => {
    await open120();
    vi.setSystemTime(at(25));
    const reused = await open120();
    expect(reused.summary).toContain("Summary 1.");
    expect(reused.canManualRefresh).toBe(true);
    expect(sdk.create).toHaveBeenCalledTimes(1);

    // Later the same client-local day the aggregate still shows it.
    vi.setSystemTime(at(30));
    expect((await aggregate()).summary).toContain("Summary 1.");

    // The next day the evidence is checked again.
    vi.setSystemTime(at(38));
    expect((await aggregate()).summary).toBeNull();
    expect((await open120()).summary).toContain("Summary 1.");
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it("Regenerate with unchanged evidence: a tap spends nothing, and the button stays for new evidence later that day", async () => {
    await open120();
    vi.setSystemTime(at(14)); // a new client-local day, the summary 14h old
    const offered = await aggregate();
    expect(offered.summary).toContain("Summary 1.");
    expect(offered.canManualRefresh).toBe(true);

    const tap = await readSummary(COACH_A, {
      method: "POST",
      body: { manual: true },
    });
    expect(tap.json.data.headline).toBe("Summary 1.");
    expect(tap.json.data.canManualRefresh).toBe(true);
    expect((await aggregate()).canManualRefresh).toBe(true);
    await readSummary(COACH_A, { method: "POST", body: { manual: true } });
    expect(sdk.create).toHaveBeenCalledTimes(1);
    expect(await count("ai_usage_log")).toBe(1);
  });

  it("evidence that arrives after today's check (a check-in submitted today) can still be summarised: Regenerate stays offered", async () => {
    await open120();
    // The next morning the evidence still matches: the POST keeps the row.
    vi.setSystemTime(at(25)); // 11:00 London on the 27th, 25h old
    expect((await aggregate()).summary).toBeNull();
    expect((await open120()).summary).toContain("Summary 1.");
    expect(sdk.create).toHaveBeenCalledTimes(1);

    // At 12:00 the client submits a check-in (inside the rolling 7 days).
    vi.setSystemTime(at(26));
    await checkIn(at(26));
    vi.setSystemTime(at(27));
    const later = await aggregate();
    expect(later.summary).toContain("Summary 1.");
    expect(later.canManualRefresh).toBe(true);

    const tap = await readSummary(COACH_A, {
      method: "POST",
      body: { manual: true },
    });
    expect(tap.json.data.headline).toBe("Summary 2.");
    expect(sdk.create).toHaveBeenCalledTimes(2);
    const after = await aggregate();
    expect(after.summary).toContain("Summary 2.");
    expect(after.canManualRefresh).toBe(false);
  });

  describe("a refresh that is due but can't run today still shows the cached summary", () => {
    /** A day on, with a new session: a refresh is due. */
    async function due(): Promise<void> {
      await open120();
      vi.setSystemTime(at(25));
      await session(at(24));
    }

    /** Two opens on 1.2.0: the card shows Summary 1, and the second doesn't POST again. */
    async function expectCachedShown(): Promise<void> {
      const shown = await open120();
      expect(shown.summary).toContain("Summary 1.");
      vi.setSystemTime(at(26));
      const claims = vi.spyOn(ClientAiSummaryRepository.prototype, "getLatest");
      expect((await open120()).summary).toContain("Summary 1.");
      // One aggregate read, no POST.
      expect(claims).toHaveBeenCalledTimes(1);
      claims.mockRestore();
    }

    it("the coach is at the daily ceiling", async () => {
      await due();
      for (let i = 0; i < AI_COACH_SUMMARY_DAILY_LIMIT; i += 1) {
        await pg.query(
          `insert into ai_usage_log (user_id, endpoint, created_at) values ($1, $2, $3)`,
          [COACH_A, AI_COACH_SUMMARY_ENDPOINT, at(24.5).toISOString()],
        );
      }
      await expectCachedShown();
      expect((await aggregate()).canManualRefresh).toBe(false);
      expect(sdk.create).toHaveBeenCalledTimes(1);
    });

    it("the AI budget is spent", async () => {
      await due();
      budget.allowed = false;
      await expectCachedShown();
      // A tap would land on the same budget gate: no Regenerate offered.
      expect((await aggregate()).canManualRefresh).toBe(false);
      expect(sdk.create).toHaveBeenCalledTimes(1);
    });

    it("another request holds the lease; its summary replaces the cached one when it lands", async () => {
      await due();
      await pg.query(
        `insert into client_ai_summary_claims (trainer_id, client_id, claim_token, claimed_until) values ($1, $2, $3, $4)`,
        [COACH_A, ATHLETE_C, randomUUID(), at(26.5).toISOString()],
      );
      await expectCachedShown();
      await pg.query(`delete from client_ai_summary_claims`);
      vi.setSystemTime(at(27));
      expect((await readSummary(COACH_A)).json.data.headline).toBe(
        "Summary 2.",
      );
      expect((await aggregate()).summary).toContain("Summary 2.");
    });

    it("the AI fails: the cached summary is shown and Regenerate offered to retry", async () => {
      await due();
      sdk.create = vi.fn(async () => {
        throw new Error("bedrock down");
      });
      const shown = await open120();
      expect(shown.summary).toContain("Summary 1.");
      expect(shown.canManualRefresh).toBe(true);
      sdk.create = vi.fn(async () => toolResponse());
      const retry = await readSummary(COACH_A, {
        method: "POST",
        body: { manual: true },
      });
      expect(retry.json.data.headline).toBe("Summary 2.");
    });
  });
});

describe("switch gating", () => {
  it("a form answer moves the summary only while Check-ins is on", async () => {
    await pg.query(
      `update coach_client_settings set features = '{"checkIns": false}' where relationship_id = $1`,
      [REL_AC],
    );
    await readSummary(COACH_A);
    vi.setSystemTime(at(25));
    await checkIn(at(24));
    const off = await readSummary(COACH_A);
    expect(off.json.data.headline).toBe("Summary 1.");
    expect(sdk.create).toHaveBeenCalledTimes(1);

    await pg.query(
      `update coach_client_settings set features = '{}' where relationship_id = $1`,
      [REL_AC],
    );
    const on = await readSummary(COACH_A);
    expect(on.json.data.headline).toBe("Summary 2.");
    expect(sdk.create).toHaveBeenCalledTimes(2);
    const allowed = (sdk.create.mock.calls[1] as Json[])[0].tools[0]
      .input_schema.properties.areas.items.properties.area.enum;
    expect(allowed).toContain("checkIns");
  });

  it("no tracked area and nothing logged → no AI call and no summary", async () => {
    await pg.query(
      `update coach_client_settings set track_training = false where relationship_id = $1`,
      [REL_AC],
    );
    const res = await readSummary(COACH_A);
    expect(res.json.data).toMatchObject({ state: "ready", summary: null });
    expect(sdk.create).not.toHaveBeenCalled();
  });
});

describe("user isolation", () => {
  it("a coach without a relationship gets 403 and reads nothing", async () => {
    await readSummary(COACH_A);
    const res = await readSummary(COACH_D);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.json)).not.toContain("Summary 1.");
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it("each coach of the same client has their own cache; one coach's lease never blocks another", async () => {
    const a = await readSummary(COACH_A);
    await pg.query(
      `insert into client_ai_summary_claims (trainer_id, client_id, claim_token, claimed_until) values ($1, $2, $3, $4)`,
      [COACH_A, ATHLETE_C, randomUUID(), at(1).toISOString()],
    );
    const b = await readSummary(COACH_B);
    expect(a.json.data.headline).toBe("Summary 1.");
    expect(b.json.data.headline).toBe("Summary 2.");
    expect(sdk.create).toHaveBeenCalledTimes(2);
    expect((await readSummary(COACH_A)).json.data.headline).toBe("Summary 1.");
    expect((await readSummary(COACH_B)).json.data.headline).toBe("Summary 2.");
  });

  it("an ended coach gets 403; a restarted relationship never shows the old cycle's summary", async () => {
    await readSummary(COACH_A);
    await pg.query(
      "update pt_client_relationships set status = 'ended' where id = $1",
      [REL_AC],
    );
    expect((await readSummary(COACH_A)).status).toBe(403);

    vi.setSystemTime(at(24 * 8));
    await pg.query(
      "update pt_client_relationships set status = 'active', activated_at = $1 where id = $2",
      [at(-24).toISOString(), REL_AC],
    );
    // Restarted a day ago (local), so the first week applies again.
    const restarted = await readSummary(COACH_A);
    expect(restarted.json.data.state).toBe("firstWeek");
    expect(JSON.stringify(restarted.json)).not.toContain("Summary 1.");
  });
});

describe("the lease", () => {
  it("an expired lease (a frozen Lambda) is taken over", async () => {
    await pg.query(
      `insert into client_ai_summary_claims (trainer_id, client_id, claim_token, claimed_until) values ($1, $2, $3, $4)`,
      [COACH_A, ATHLETE_C, randomUUID(), at(-1).toISOString()],
    );
    const res = await readSummary(COACH_A);
    expect(res.json.data.headline).toBe("Summary 1.");
    expect(await count("client_ai_summary_claims")).toBe(0);
  });

  it("a request that wins the lease after another has stored today's summary serves it: one AI call, usage charged once", async () => {
    // B reads the (empty) cache and the evidence while A is generating, and
    // only reaches `claim` after A has inserted its row and released the lease.
    const claim = ClientAiSummaryRepository.prototype.claim;
    let claims = 0;
    let bAtClaim!: () => void;
    const bReachedClaim = new Promise<void>((r) => (bAtClaim = r));
    let aDone!: () => void;
    const aFinished = new Promise<void>((r) => (aDone = r));
    const spy = vi
      .spyOn(ClientAiSummaryRepository.prototype, "claim")
      .mockImplementation(async function (
        this: ClientAiSummaryRepository,
        ...args: Parameters<typeof claim>
      ) {
        claims += 1;
        if (claims === 2) {
          bAtClaim();
          await aFinished;
        }
        return claim.apply(this, args);
      });
    sdk.create = vi.fn(async () => {
      await bReachedClaim;
      return toolResponse();
    });

    const a = readSummary(COACH_A);
    await vi.waitFor(() => expect(claims).toBe(1));
    const b = readSummary(COACH_A, { method: "POST" });
    const aRes = await a;
    aDone();
    const bRes = await b;
    spy.mockRestore();

    expect(claims).toBe(2);
    expect(aRes.json.data.headline).toBe("Summary 1.");
    expect(bRes.json.data.headline).toBe("Summary 1.");
    expect(bRes.json.data.canManualRefresh).toBe(false);
    expect(sdk.create).toHaveBeenCalledTimes(1);
    expect(await count("ai_usage_log")).toBe(1);
    expect(await count("client_ai_summaries")).toBe(1);
    // B released the lease it won.
    expect(await count("client_ai_summary_claims")).toBe(0);
  });

  it("a lease withdrawn while generating (the client switched an area off) stores nothing and shows nothing", async () => {
    // What the sharing PUT does in its transaction when Workouts or Food is
    // switched off (PER-212): delete the lease, then the cached summary.
    sdk.create = vi.fn(async () => {
      await pg.query(
        `delete from client_ai_summary_claims where trainer_id = $1 and client_id = $2`,
        [COACH_A, ATHLETE_C],
      );
      return toolResponse();
    });
    const res = await readSummary(COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({
      state: "generating",
      summary: null,
      headline: null,
    });
    expect(await count("client_ai_summaries")).toBe(0);
    // The call reached the model, so it's charged.
    expect(await count("ai_usage_log")).toBe(1);

    // The next read makes a new one.
    sdk.create = vi.fn(async () => toolResponse());
    const next = await readSummary(COACH_A);
    expect(next.json.data.headline).toBe("Summary 2.");
    expect(await count("client_ai_summaries")).toBe(1);
  });

  it("Workouts switched off after the evidence was read but before the claim: no AI call, nothing stored, lease released", async () => {
    // The sharing PUT commits in the window between the evidence read and
    // the claim, so there is no lease yet for it to delete.
    const claim = ClientAiSummaryRepository.prototype.claim;
    const spy = vi
      .spyOn(ClientAiSummaryRepository.prototype, "claim")
      .mockImplementation(async function (
        this: ClientAiSummaryRepository,
        ...args: Parameters<typeof claim>
      ) {
        await pg.query(
          `insert into coach_data_sharing_areas (relationship_id, trainer_id, client_id, workouts, food, body, habits, photos, sleep, source)
           values ($1, $2, $3, false, true, true, true, false, false, 'client_update')`,
          [REL_AC, COACH_A, ATHLETE_C],
        );
        return claim.apply(this, args);
      });
    const forLock = vi.spyOn(PgSelectBase.prototype, "for");
    const res = await readSummary(COACH_A);
    spy.mockRestore();
    // The re-read waited behind the save's row lock.
    expect(forLock).toHaveBeenCalledWith("share");
    forLock.mockRestore();
    expect(res.json.data).toMatchObject({ state: "generating", summary: null });
    expect(sdk.create).not.toHaveBeenCalled();
    expect(await count("client_ai_summaries")).toBe(0);
    expect(await count("client_ai_summary_claims")).toBe(0);
    expect(await count("ai_usage_log")).toBe(0);
  });

  it("an area switched on, or one the summary doesn't read, after the evidence was read: generated as usual", async () => {
    const claim = ClientAiSummaryRepository.prototype.claim;
    const spy = vi
      .spyOn(ClientAiSummaryRepository.prototype, "claim")
      .mockImplementation(async function (
        this: ClientAiSummaryRepository,
        ...args: Parameters<typeof claim>
      ) {
        await pg.query(
          `insert into coach_data_sharing_areas (relationship_id, trainer_id, client_id, workouts, food, body, habits, photos, sleep, source)
           values ($1, $2, $3, true, true, false, true, true, true, 'client_update')`,
          [REL_AC, COACH_A, ATHLETE_C],
        );
        return claim.apply(this, args);
      });
    const res = await readSummary(COACH_A);
    spy.mockRestore();
    expect(res.json.data.headline).toBe("Summary 1.");
    expect(await count("client_ai_summaries")).toBe(1);
  });

  it("a lease taken over by another request: this writer's result is dropped", async () => {
    sdk.create = vi.fn(async () => {
      await pg.query(
        `update client_ai_summary_claims set claim_token = $3 where trainer_id = $1 and client_id = $2`,
        [COACH_A, ATHLETE_C, randomUUID()],
      );
      return toolResponse();
    });
    const res = await readSummary(COACH_A);
    expect(res.json.data.state).toBe("generating");
    expect(await count("client_ai_summaries")).toBe(0);
  });

  it("a live lease with no cache → waits, then 'generating'", async () => {
    Object.assign(SUMMARY_READ_TIMING, { peerWaitMs: 20 });
    await pg.query(
      `insert into client_ai_summary_claims (trainer_id, client_id, claim_token, claimed_until) values ($1, $2, $3, $4)`,
      [COACH_A, ATHLETE_C, randomUUID(), at(1).toISOString()],
    );
    const res = await readSummary(COACH_A);
    expect(res.json.data).toMatchObject({ state: "generating", summary: null });
    expect(sdk.create).not.toHaveBeenCalled();
  });
});

describe(`migration ${MIGRATION}`, () => {
  it("runs forward twice, down and up; existing rows keep their summary", async () => {
    await rebuild(false);
    await pg.query(
      `insert into client_ai_summaries (trainer_id, client_id, covers_date, summary, model)
       values ($1, $2, '2026-11-20', 'Old paragraph.', 'm')`,
      [COACH_A, ATHLETE_C],
    );
    const forward = await read(MIGRATIONS, MIGRATION);
    const rollback = await read(ROLLBACKS, MIGRATION);
    const shape = async () => ({
      column: (
        await pg.query(
          `select 1 from information_schema.columns
            where table_name = 'client_ai_summaries' and column_name = 'evidence_key'`,
        )
      ).rows.length,
      confirmed: (
        await pg.query(
          `select 1 from information_schema.columns
            where table_name = 'client_ai_summaries' and column_name = 'confirmed_covers_date'`,
        )
      ).rows.length,
      claims: (
        await pg.query(
          `select 1 from information_schema.tables where table_name = 'client_ai_summary_claims'`,
        )
      ).rows.length,
    });

    await pg.exec(forward);
    await pg.exec(forward);
    expect(await shape()).toEqual({ column: 1, confirmed: 1, claims: 1 });
    expect(
      (await pg.query("select summary, evidence_key from client_ai_summaries"))
        .rows,
    ).toEqual([{ summary: "Old paragraph.", evidence_key: null }]);

    await pg.exec(rollback);
    await pg.exec(rollback);
    expect(await shape()).toEqual({ column: 0, confirmed: 0, claims: 0 });
    expect(
      (await pg.query("select summary from client_ai_summaries")).rows,
    ).toEqual([{ summary: "Old paragraph." }]);

    await pg.exec(forward);
    expect(await shape()).toEqual({ column: 1, confirmed: 1, claims: 1 });
  });
});

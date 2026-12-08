import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { eq, is, SQL } from "drizzle-orm";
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

/**
 * PER-212 — the per-area sharing table, its migration (backfill, idempotency,
 * rollback), the helpers every coach read uses, and the athlete's Coach-tab
 * endpoint, on PGlite through the real handlers. Only the JWT is stubbed
 * (bearer token = user id).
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

import Elysia from "elysia";
import { coreErrorHandler } from "../../../shared/errorHandler";
import { clientSharingHandlers } from "../../trainers/relationships/clientSharingHandlers";
import {
  LEGACY_SHARING_AREAS,
  clearSharingAreas,
  clientsSharing,
  sharesArea,
  sharingForRelationship,
  sharingForTrainerClients,
  areaShared,
  unsharedHabitGoalIds,
  writeSharingAreas,
  type SharingAreas,
} from "../sharingAreas";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";

const MIGRATIONS = "../../../../../../supabase/migrations/";
const ROLLBACKS = "../../../../../../supabase/rollbacks/";
const MIGRATION = "20261205160000_coach_data_sharing_areas.sql";
const RESET = "20261208120000_sleep_area_reset.sql";
const read = (dir: string, file: string) =>
  readFile(new URL(`${dir}${file}`, import.meta.url), "utf8");

const dialect = new PgDialect();
const BASE_TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.dataSharingConsents,
  schema.clientAiSummaries,
  schema.habitConfigs,
  schema.clientAiSummaryClaims,
  schema.coachEvents,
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
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

/** A database as it was BEFORE this migration. */
async function baseDatabase(): Promise<PGlite> {
  const pg = await PGlite.create();
  for (const table of BASE_TABLES) await pg.exec(ddl(table));
  // The Drizzle mirror already carries this migration's column.
  await pg.exec("alter table data_sharing_consents drop column areas;");
  return pg;
}

const COACH = randomUUID();
const COACH_2 = randomUUID();
const AI_COACH = randomUUID();
const ATHLETE = randomUUID();
const OTHER = randomUUID();

const ALL_ON: SharingAreas = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: true,
  sleep: true,
};
const ALL_OFF: SharingAreas = {
  workouts: false,
  food: false,
  body: false,
  habits: false,
  photos: false,
  sleep: false,
};

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;
/** The PGlite database as the helpers' db-or-transaction type. */
const tx = () => db as unknown as DbOrTx;

const app = new Elysia().use(coreErrorHandler).use(clientSharingHandlers);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function http(
  method: string,
  path: string,
  actor: string | null,
  body?: unknown,
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(actor ? { authorization: `Bearer ${actor}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

async function seedProfiles() {
  await db.insert(schema.profiles).values(
    [COACH, COACH_2, AI_COACH, ATHLETE, OTHER].map((id) => ({
      id,
      email: `${id}@test.dev`,
      fullName: id === COACH ? "Ellie Hart" : "Someone",
    })) as schema.NewProfile[],
  );
}

async function relationship(
  trainerId: string,
  clientId: string,
  extra: Partial<schema.NewPtClientRelationship> = {},
): Promise<string> {
  const rows = await db
    .insert(schema.ptClientRelationships)
    .values({
      trainerId,
      clientId,
      status: "active",
      activatedAt: new Date("2026-11-01T00:00:00Z"),
      ...extra,
    } as schema.NewPtClientRelationship)
    .returning({ id: schema.ptClientRelationships.id });
  return rows[0]!.id;
}

async function consent(
  trainerId: string,
  action: "grant" | "withdraw",
  source: string,
  createdAt: string,
) {
  await pg.query(
    `insert into data_sharing_consents (trainer_id, client_id, action, consent_version, source, created_at)
     values ($1, $2, $3, 'v', $4, $5)`,
    [trainerId, ATHLETE, action, source, createdAt],
  );
}

async function areasRow(relationshipId: string) {
  const r = await pg.query<Record<string, unknown>>(
    "select workouts, food, body, habits, photos, sleep, source from coach_data_sharing_areas where relationship_id = $1",
    [relationshipId],
  );
  return r.rows[0] ?? null;
}

describe("migration 20261205160000_coach_data_sharing_areas", () => {
  beforeEach(async () => {
    pg = await baseDatabase();
    db = drizzle(pg, { schema });
    holder.db = db;
    await seedProfiles();
  });

  it("backfills active and pending relationships: four areas on, sleep off, photos from the PER-121 grant", async () => {
    // Photo grant in force for this cycle.
    const granted = await relationship(COACH, ATHLETE);
    await consent(COACH, "grant", "photo_sharing_prompt", "2026-11-05");
    // Photo grant from an earlier cycle, then withdrawn: not in force.
    const withdrawn = await relationship(COACH_2, ATHLETE);
    await consent(COACH_2, "grant", "photo_sharing_prompt", "2026-11-02");
    await consent(COACH_2, "withdraw", "leave_coach", "2026-11-03");
    // A grant from before this cycle began does not count either.
    const pending = await relationship(OTHER, ATHLETE, {
      status: "pending",
      activatedAt: new Date("2026-11-10T00:00:00Z"),
    });
    await consent(OTHER, "grant", "photo_sharing_prompt", "2026-11-04");
    // AI coaches never get photos, even with a grant row.
    const ai = await relationship(AI_COACH, ATHLETE, { isAiTrainer: true });
    await consent(AI_COACH, "grant", "photo_sharing_prompt", "2026-11-05");
    // Ended coaching gets no row.
    const ended = await relationship(COACH, OTHER, { status: "terminated" });

    await pg.exec(await read(MIGRATIONS, MIGRATION));

    const four = {
      workouts: true,
      food: true,
      body: true,
      habits: true,
      sleep: false,
      source: "backfill",
    };
    expect(await areasRow(granted)).toEqual({ ...four, photos: true });
    expect(await areasRow(withdrawn)).toEqual({ ...four, photos: false });
    expect(await areasRow(pending)).toEqual({ ...four, photos: false });
    expect(await areasRow(ai)).toEqual({ ...four, photos: false });
    expect(await areasRow(ended)).toBeNull();
  });

  it("is idempotent and never overwrites a choice made since; the rollback removes it", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const sql = await read(MIGRATIONS, MIGRATION);
    await pg.exec(sql);
    await pg.exec(
      `update coach_data_sharing_areas set food = false, source = 'client_update' where relationship_id = '${rel}'`,
    );
    await pg.exec(sql);
    expect(await areasRow(rel)).toMatchObject({
      food: false,
      source: "client_update",
    });
    const count = await pg.query<{ n: number }>(
      "select count(*)::int as n from coach_data_sharing_areas",
    );
    expect(count.rows[0]!.n).toBe(1);

    // The source CHECK holds.
    await expect(
      pg.exec(
        `update coach_data_sharing_areas set source = 'made_up' where relationship_id = '${rel}'`,
      ),
    ).rejects.toThrow();

    await pg.exec(await read(ROLLBACKS, MIGRATION));
    const table = await pg.query(
      "select to_regclass('coach_data_sharing_areas') as t",
    );
    expect((table.rows[0] as { t: unknown }).t).toBeNull();
    const col = await pg.query(
      "select 1 from information_schema.columns where table_name = 'data_sharing_consents' and column_name = 'areas'",
    );
    expect(col.rows).toHaveLength(0);
  });
});

describe("migration 20261208120000_sleep_area_reset (PER-239)", () => {
  beforeEach(async () => {
    pg = await baseDatabase();
    db = drizzle(pg, { schema });
    holder.db = db;
    await pg.exec(await read(MIGRATIONS, MIGRATION));
    await seedProfiles();
  });

  const consentRows = async () =>
    (
      await pg.query<{
        trainer_id: string;
        client_id: string;
        action: string;
        consent_version: string;
        source: string;
        areas: Record<string, boolean> | null;
      }>(
        "select trainer_id, client_id, action, consent_version, source, areas from data_sharing_consents",
      )
    ).rows;

  const setAreas = async (
    relationshipId: string,
    trainerId: string,
    areas: SharingAreas,
    source = "invite",
  ) =>
    pg.query(
      `insert into coach_data_sharing_areas
         (relationship_id, trainer_id, client_id, workouts, food, body, habits, photos, sleep, source, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, '2026-12-05T10:00:00Z')
       on conflict (relationship_id) do update set
         workouts = excluded.workouts, food = excluded.food, body = excluded.body,
         habits = excluded.habits, photos = excluded.photos, sleep = excluded.sleep,
         source = excluded.source, updated_at = excluded.updated_at`,
      [
        relationshipId,
        trainerId,
        ATHLETE,
        areas.workouts,
        areas.food,
        areas.body,
        areas.habits,
        areas.photos,
        areas.sleep,
        source,
      ],
    );

  const updatedAt = async (relationshipId: string) =>
    (
      await pg.query<{ updated_at: Date }>(
        "select updated_at from coach_data_sharing_areas where relationship_id = $1",
        [relationshipId],
      )
    ).rows[0]!.updated_at.toISOString();

  it("clears every stored Sleep tick and appends one v1 sleep_area_reset grant per changed relationship, with the areas after the change", async () => {
    const ticked = await relationship(COACH, ATHLETE);
    const tickedToo = await relationship(COACH_2, ATHLETE);
    const unticked = await relationship(OTHER, ATHLETE);
    await setAreas(ticked, COACH, { ...ALL_OFF, workouts: true, sleep: true });
    await setAreas(tickedToo, COACH_2, ALL_ON, "client_update");
    await setAreas(unticked, OTHER, { ...ALL_ON, sleep: false });

    await pg.exec(await read(MIGRATIONS, RESET));

    expect(await areasRow(ticked)).toEqual({
      ...ALL_OFF,
      workouts: true,
      source: "invite",
    });
    expect(await areasRow(tickedToo)).toEqual({
      ...ALL_ON,
      sleep: false,
      source: "client_update",
    });
    expect(await areasRow(unticked)).toEqual({
      ...ALL_ON,
      sleep: false,
      source: "invite",
    });
    // updated_at moves only on the rows it changed.
    expect(await updatedAt(ticked)).not.toBe("2026-12-05T10:00:00.000Z");
    expect(await updatedAt(tickedToo)).not.toBe("2026-12-05T10:00:00.000Z");
    expect(await updatedAt(unticked)).toBe("2026-12-05T10:00:00.000Z");

    const rows = await consentRows();
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        {
          trainer_id: COACH,
          client_id: ATHLETE,
          action: "grant",
          consent_version: "v1-2026-07",
          source: "sleep_area_reset",
          areas: { ...ALL_OFF, workouts: true },
        },
        {
          trainer_id: COACH_2,
          client_id: ATHLETE,
          action: "grant",
          consent_version: "v1-2026-07",
          source: "sleep_area_reset",
          areas: { ...ALL_ON, sleep: false },
        },
      ]),
    );
    // The logged areas match what the server reads back for the row.
    expect(await sharingForRelationship(tx(), ticked)).toEqual(
      rows.find((r) => r.trainer_id === COACH)!.areas,
    );
  });

  it("is idempotent: a second run changes nothing and writes no rows", async () => {
    const ticked = await relationship(COACH, ATHLETE);
    await setAreas(ticked, COACH, ALL_ON);
    const sql = await read(MIGRATIONS, RESET);
    await pg.exec(sql);
    const afterFirst = await updatedAt(ticked);
    expect(await consentRows()).toHaveLength(1);

    await pg.exec(sql);
    expect(await updatedAt(ticked)).toBe(afterFirst);
    expect(await areasRow(ticked)).toMatchObject({ sleep: false });
    expect(await consentRows()).toHaveLength(1);
  });

  it("does nothing on a database with no Sleep ticks", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const legacy = await relationship(COACH_2, ATHLETE);
    await setAreas(rel, COACH, { ...ALL_ON, sleep: false });
    await pg.exec(await read(MIGRATIONS, RESET));
    expect(await areasRow(rel)).toEqual({
      ...ALL_ON,
      sleep: false,
      source: "invite",
    });
    expect(await updatedAt(rel)).toBe("2026-12-05T10:00:00.000Z");
    // A relationship with no row (legacy) gets none.
    expect(await areasRow(legacy)).toBeNull();
    expect(await consentRows()).toEqual([]);
  });

  it("its rollback note runs nothing that restores a tick", async () => {
    const rel = await relationship(COACH, ATHLETE);
    await setAreas(rel, COACH, ALL_ON);
    await pg.exec(await read(MIGRATIONS, RESET));
    await pg.exec(await read(ROLLBACKS, RESET));
    expect(await areasRow(rel)).toMatchObject({ sleep: false });
    expect(await consentRows()).toHaveLength(1);
  });
});

describe("sharing helpers and the Coach-tab endpoint", () => {
  beforeAll(async () => {
    pg = await baseDatabase();
    db = drizzle(pg, { schema });
    holder.db = db;
    await pg.exec(await read(MIGRATIONS, MIGRATION));
  });
  afterAll(async () => {
    await pg.close();
  });
  beforeEach(async () => {
    await pg.exec(
      "truncate coach_data_sharing_areas, client_ai_summaries, data_sharing_consents, habit_configs, client_ai_summary_claims, coach_events, pt_client_relationships, profiles cascade",
    );
    await seedProfiles();
  });

  it("reads a relationship without a row as the legacy set", async () => {
    const rel = await relationship(COACH, ATHLETE);
    expect(await sharingForRelationship(tx(), rel)).toEqual(
      LEGACY_SHARING_AREAS,
    );
  });

  it("writes, replaces and clears a relationship's areas", async () => {
    const rel = await relationship(COACH, ATHLETE);
    await writeSharingAreas(tx(), {
      relationshipId: rel,
      trainerId: COACH,
      clientId: ATHLETE,
      areas: { ...ALL_OFF, photos: true },
      source: "invite",
    });
    expect(await sharingForRelationship(tx(), rel)).toEqual({
      ...ALL_OFF,
      photos: true,
    });
    await writeSharingAreas(tx(), {
      relationshipId: rel,
      trainerId: COACH,
      clientId: ATHLETE,
      areas: { ...ALL_ON, sleep: false },
      source: "client_update",
    });
    expect(await areasRow(rel)).toEqual({
      ...ALL_ON,
      sleep: false,
      source: "client_update",
    });
    await clearSharingAreas(tx(), rel);
    expect(await areasRow(rel)).toBeNull();
  });

  it("scopes by the coach's ACTIVE relationship and narrows clients by area", async () => {
    const mine = await relationship(COACH, ATHLETE);
    await relationship(COACH, OTHER, { status: "pending" });
    await writeSharingAreas(tx(), {
      relationshipId: mine,
      trainerId: COACH,
      clientId: ATHLETE,
      areas: { ...ALL_OFF, food: true },
      source: "invite",
    });
    const map = await sharingForTrainerClients(tx(), COACH, [ATHLETE, OTHER]);
    expect([...map.keys()]).toEqual([ATHLETE]);
    expect(await clientsSharing(tx(), COACH, [ATHLETE, OTHER], "food")).toEqual(
      [ATHLETE],
    );
    expect(
      await clientsSharing(tx(), COACH, [ATHLETE, OTHER], "workouts"),
    ).toEqual([]);
    expect(await sharingForTrainerClients(tx(), COACH, [])).toEqual(new Map());
    expect(await areaShared(COACH, ATHLETE, "food")).toBe(true);
    expect(await areaShared(COACH, ATHLETE, "body")).toBe(false);
    // Another coach of the same athlete reads its own relationship only.
    expect(await areaShared(COACH_2, ATHLETE, "food")).toBe(false);
  });

  it("sharesArea filters set-based reads like the legacy default", async () => {
    const off = await relationship(COACH, ATHLETE);
    const legacy = await relationship(COACH_2, ATHLETE);
    const on = await relationship(OTHER, ATHLETE);
    await writeSharingAreas(tx(), {
      relationshipId: off,
      trainerId: COACH,
      clientId: ATHLETE,
      areas: ALL_OFF,
      source: "invite",
    });
    await writeSharingAreas(tx(), {
      relationshipId: on,
      trainerId: OTHER,
      clientId: ATHLETE,
      areas: ALL_ON,
      source: "invite",
    });
    const ids = async (area: "workouts" | "photos") =>
      (
        await db
          .select({ id: schema.ptClientRelationships.id })
          .from(schema.ptClientRelationships)
          .where(sharesArea(schema.ptClientRelationships.id, area))
      )
        .map((r) => r.id)
        .sort();
    // Workouts is on in the legacy set: only an explicit off excludes.
    expect(await ids("workouts")).toEqual([legacy, on].sort());
    // Photos is off in the legacy set: only an explicit on includes.
    expect(await ids("photos")).toEqual([on]);
  });

  it("PER-212 PR B: Sleep reads as not shared everywhere while its release flag is off", async () => {
    const rel = await relationship(COACH, ATHLETE);
    // A row saying Sleep is on (written before the flag existed).
    await writeSharingAreas(tx(), {
      relationshipId: rel,
      trainerId: COACH,
      clientId: ATHLETE,
      areas: ALL_ON,
      source: "invite",
    });
    const sleepIds = async () =>
      (
        await db
          .select({ id: schema.ptClientRelationships.id })
          .from(schema.ptClientRelationships)
          .where(sharesArea(schema.ptClientRelationships.id, "sleep"))
      ).map((r) => r.id);
    try {
      expect(await sharingForRelationship(tx(), rel)).toEqual({
        ...ALL_ON,
        sleep: false,
      });
      expect(await areaShared(COACH, ATHLETE, "sleep")).toBe(false);
      expect(await sleepIds()).toEqual([]);
      // The other areas are untouched by the flag.
      expect(await areaShared(COACH, ATHLETE, "photos")).toBe(true);

      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
      expect(await sharingForRelationship(tx(), rel)).toEqual(ALL_ON);
      expect(await areaShared(COACH, ATHLETE, "sleep")).toBe(true);
      expect(await sleepIds()).toEqual([rel]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("PER-212 PR B: PUT stores and logs Sleep as off while its flag is off, and as chosen once it is on", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const put = () =>
      http("PUT", `/clients/me/relationships/${rel}/sharing`, ATHLETE, {
        areas: ALL_ON,
        consentVersion: "v2-2026-12",
      });
    const off = await put();
    expect(off.status).toBe(200);
    expect(off.json.data.areas).toEqual({ ...ALL_ON, sleep: false });
    expect(await areasRow(rel)).toEqual({
      ...ALL_ON,
      sleep: false,
      source: "client_update",
    });
    try {
      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
      const on = await put();
      expect(on.json.data.areas).toEqual(ALL_ON);
      expect(await areasRow(rel)).toEqual({
        ...ALL_ON,
        source: "client_update",
      });
    } finally {
      vi.unstubAllEnvs();
    }
    const logs = await db
      .select()
      .from(schema.dataSharingConsents)
      .where(eq(schema.dataSharingConsents.clientId, ATHLETE));
    expect(logs.map((l) => l.areas?.sleep).sort()).toEqual([false, true]);
  });

  describe("PER-239: the Coach-tab PUT gates Sleep on the app's consent version", () => {
    const logsFor = async () =>
      db
        .select()
        .from(schema.dataSharingConsents)
        .where(eq(schema.dataSharingConsents.clientId, ATHLETE));

    it("a v1 version with Sleep ticked stores and logs Sleep off, saves the other areas as sent, and logs v1", async () => {
      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
      try {
        const rel = await relationship(COACH, ATHLETE);
        const sent = { ...ALL_ON, food: false };
        const res = await http(
          "PUT",
          `/clients/me/relationships/${rel}/sharing`,
          ATHLETE,
          { areas: sent, consentVersion: "v1-2026-07" },
        );
        expect(res.status).toBe(200);
        expect(res.json.data.areas).toEqual({ ...sent, sleep: false });
        expect(await areasRow(rel)).toEqual({
          ...sent,
          sleep: false,
          source: "client_update",
        });
        const logs = await logsFor();
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({
          action: "grant",
          source: "sharing_areas_update",
          consentVersion: "v1-2026-07",
          areas: { ...sent, sleep: false },
        });
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("a missing version (an older build) stores and logs Sleep off, and logs the v1 copy it showed", async () => {
      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
      try {
        const rel = await relationship(COACH, ATHLETE);
        for (const body of [
          { areas: ALL_ON },
          { areas: ALL_ON, consentVersion: "" },
        ]) {
          const res = await http(
            "PUT",
            `/clients/me/relationships/${rel}/sharing`,
            ATHLETE,
            body,
          );
          expect(res.status).toBe(200);
          expect(res.json.data.areas).toEqual({ ...ALL_ON, sleep: false });
        }
        expect(await areasRow(rel)).toMatchObject({ sleep: false });
        const logs = await logsFor();
        expect(logs.map((l) => l.consentVersion)).toEqual([
          "v1-2026-07",
          "v1-2026-07",
        ]);
        expect(logs.every((l) => l.areas?.sleep === false)).toBe(true);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("v2 stores and logs Sleep on (with the read flag on), and logs the client's version, not the server constant", async () => {
      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
      try {
        const rel = await relationship(COACH, ATHLETE);
        const res = await http(
          "PUT",
          `/clients/me/relationships/${rel}/sharing`,
          ATHLETE,
          { areas: ALL_ON, consentVersion: "v2-2027-03" },
        );
        expect(res.status).toBe(200);
        expect(res.json.data.areas).toEqual(ALL_ON);
        expect(await areasRow(rel)).toEqual({
          ...ALL_ON,
          source: "client_update",
        });
        const [log] = await logsFor();
        expect(log).toMatchObject({
          consentVersion: "v2-2027-03",
          areas: ALL_ON,
        });
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("v2 still stores Sleep off while the read flag is off", async () => {
      const rel = await relationship(COACH, ATHLETE);
      const res = await http(
        "PUT",
        `/clients/me/relationships/${rel}/sharing`,
        ATHLETE,
        { areas: ALL_ON, consentVersion: "v2-2026-12" },
      );
      expect(res.json.data.areas).toEqual({ ...ALL_ON, sleep: false });
      const [log] = await logsFor();
      expect(log).toMatchObject({
        consentVersion: "v2-2026-12",
        areas: { ...ALL_ON, sleep: false },
      });
    });

    it("keeps the ownership check: another user's PUT with v2 404s and writes nothing", async () => {
      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
      try {
        const rel = await relationship(COACH, ATHLETE);
        const res = await http(
          "PUT",
          `/clients/me/relationships/${rel}/sharing`,
          OTHER,
          { areas: ALL_ON, consentVersion: "v2-2026-12" },
        );
        expect(res.status).toBe(404);
        expect(await areasRow(rel)).toBeNull();
        expect(await db.select().from(schema.dataSharingConsents)).toEqual([]);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  it("unsharedHabitGoalIds hides every habit without Habits, else those needing an unshared area", async () => {
    const goals: Record<string, string> = {};
    for (const category of ["water", "steps", "gym", "calories", "sleep"]) {
      goals[category] = randomUUID();
      await db.insert(schema.habitConfigs).values({
        userId: ATHLETE,
        goalId: goals[category]!,
        category,
        targetValue: "1",
        unit: "x",
        period: "daily",
        completionRule: "value_gte",
        effectiveFrom: "2026-11-01",
      } as typeof schema.habitConfigs.$inferInsert);
    }
    // Another person's habits never count.
    await db.insert(schema.habitConfigs).values({
      userId: OTHER,
      goalId: randomUUID(),
      category: "sleep",
      targetValue: "1",
      unit: "x",
      period: "daily",
      completionRule: "value_gte",
      effectiveFrom: "2026-11-01",
    } as typeof schema.habitConfigs.$inferInsert);

    expect(await unsharedHabitGoalIds(tx(), ATHLETE, ALL_ON)).toEqual(
      new Set(),
    );
    expect(
      await unsharedHabitGoalIds(tx(), ATHLETE, { ...LEGACY_SHARING_AREAS }),
    ).toEqual(new Set());
    // Brad, 5 Dec: the sleep habit is a habit; Sleep off doesn't hide it.
    expect(
      await unsharedHabitGoalIds(tx(), ATHLETE, { ...ALL_ON, sleep: false }),
    ).toEqual(new Set());
    expect(
      await unsharedHabitGoalIds(tx(), ATHLETE, {
        ...ALL_ON,
        workouts: false,
        food: false,
      }),
    ).toEqual(new Set([goals.gym, goals.calories]));
    expect(
      await unsharedHabitGoalIds(tx(), ATHLETE, { ...ALL_ON, habits: false }),
    ).toEqual(new Set(Object.values(goals)));
  });

  it("GET returns the athlete's areas for their own relationship only", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const res = await http(
      "GET",
      `/clients/me/relationships/${rel}/sharing`,
      ATHLETE,
    );
    expect(res.status).toBe(200);
    expect(res.json.data).toEqual({
      relationshipId: rel,
      areas: LEGACY_SHARING_AREAS,
    });
    // Another user, or no token.
    expect(
      (await http("GET", `/clients/me/relationships/${rel}/sharing`, OTHER))
        .status,
    ).toBe(404);
    expect(
      (await http("GET", `/clients/me/relationships/${rel}/sharing`, COACH))
        .status,
    ).toBe(404);
    expect(
      (await http("GET", `/clients/me/relationships/${rel}/sharing`, null))
        .status,
    ).toBe(401);
  });

  it("PUT replaces the areas and logs a grant with them", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const areas = { ...ALL_ON, sleep: false, photos: false };
    const res = await http(
      "PUT",
      `/clients/me/relationships/${rel}/sharing`,
      ATHLETE,
      { areas },
    );
    expect(res.status).toBe(200);
    expect(res.json.data).toEqual({ relationshipId: rel, areas });
    expect(await areasRow(rel)).toEqual({ ...areas, source: "client_update" });
    const log = await db
      .select()
      .from(schema.dataSharingConsents)
      .where(eq(schema.dataSharingConsents.clientId, ATHLETE));
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      trainerId: COACH,
      action: "grant",
      source: "sharing_areas_update",
      // PER-239: no version sent (an older build) logs the v1 copy.
      consentVersion: "v1-2026-07",
      areas,
    });
  });

  it("PUT on a pending relationship the client sent works; on another's, an ended one or an AI coach 404s", async () => {
    const pending = await relationship(COACH, ATHLETE, {
      status: "pending",
      initiatedBy: "client",
    });
    const ended = await relationship(COACH_2, ATHLETE, {
      status: "terminated",
    });
    const ai = await relationship(AI_COACH, ATHLETE, { isAiTrainer: true });
    const put = (rel: string, actor: string) =>
      http("PUT", `/clients/me/relationships/${rel}/sharing`, actor, {
        areas: ALL_ON,
      });
    expect((await put(pending, ATHLETE)).status).toBe(200);
    expect((await put(pending, OTHER)).status).toBe(404);
    expect((await put(ended, ATHLETE)).status).toBe(404);
    expect((await put(ai, ATHLETE)).status).toBe(404);
    expect(await areasRow(ended)).toBeNull();
    expect(await areasRow(ai)).toBeNull();
  });

  it("a coach's invite the client hasn't accepted: GET and PUT 404, and no grant or areas are written", async () => {
    const invite = await relationship(COACH, ATHLETE, {
      status: "pending",
      initiatedBy: "trainer",
    });
    const path = `/clients/me/relationships/${invite}/sharing`;
    expect((await http("GET", path, ATHLETE)).status).toBe(404);
    expect((await http("PUT", path, ATHLETE, { areas: ALL_ON })).status).toBe(
      404,
    );
    expect(await areasRow(invite)).toBeNull();
    const log = await db
      .select()
      .from(schema.dataSharingConsents)
      .where(eq(schema.dataSharingConsents.clientId, ATHLETE));
    expect(log).toHaveLength(0);
  });

  it("PUT needs every area (422 on a partial choice)", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const res = await http(
      "PUT",
      `/clients/me/relationships/${rel}/sharing`,
      ATHLETE,
      { areas: { workouts: true } },
    );
    expect(res.status).toBe(422);
    expect(await areasRow(rel)).toBeNull();
  });

  it("switching off Workouts or Food deletes this coach's cached AI summary; other changes keep it", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const summary = async (trainerId: string) =>
      pg.query(
        `insert into client_ai_summaries (trainer_id, client_id, summary, model, covers_date, generated_at)
         values ($1, $2, 'x', 'm', '2026-12-01', now())`,
        [trainerId, ATHLETE],
      );
    const count = async (trainerId: string) =>
      (
        await pg.query<{ n: number }>(
          "select count(*)::int as n from client_ai_summaries where trainer_id = $1",
          [trainerId],
        )
      ).rows[0]!.n;
    await summary(COACH);
    await summary(COACH_2);
    const put = (areas: SharingAreas) =>
      http("PUT", `/clients/me/relationships/${rel}/sharing`, ATHLETE, {
        areas,
      });

    // Turning photos off (legacy has it off anyway) or sleep on: kept.
    await put({ ...LEGACY_SHARING_AREAS, sleep: true });
    expect(await count(COACH)).toBe(1);
    // Food off: this coach's summary goes; another coach's stays.
    await put({ ...LEGACY_SHARING_AREAS, food: false });
    expect(await count(COACH)).toBe(0);
    expect(await count(COACH_2)).toBe(1);
    // Workouts off likewise.
    await summary(COACH);
    await put({ ...LEGACY_SHARING_AREAS, food: false, workouts: false });
    expect(await count(COACH)).toBe(0);
  });

  it("switching off Workouts or Food deletes the generation lease, so a summary still being generated is never stored", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const lease = async (trainerId: string) =>
      pg.query(
        `insert into client_ai_summary_claims (trainer_id, client_id, claim_token, claimed_until)
         values ($1, $2, gen_random_uuid(), now() + interval '1 minute')`,
        [trainerId, ATHLETE],
      );
    const leases = async (trainerId: string) =>
      (
        await pg.query<{ n: number }>(
          "select count(*)::int as n from client_ai_summary_claims where trainer_id = $1",
          [trainerId],
        )
      ).rows[0]!.n;
    await lease(COACH);
    await lease(COACH_2);
    const put = (areas: SharingAreas) =>
      http("PUT", `/clients/me/relationships/${rel}/sharing`, ATHLETE, {
        areas,
      });
    // Body off: no summary area changed, the lease stays.
    await put({ ...LEGACY_SHARING_AREAS, body: false });
    expect(await leases(COACH)).toBe(1);
    // Workouts off: this coach's lease goes; another coach's stays.
    await put({ ...LEGACY_SHARING_AREAS, body: false, workouts: false });
    expect(await leases(COACH)).toBe(0);
    expect(await leases(COACH_2)).toBe(1);
  });

  it("switching an area off withdraws its held pushes and pending emails to this coach; other areas, coaches and delivered events are untouched", async () => {
    const rel = await relationship(COACH, ATHLETE);
    const event = async (
      trainerId: string,
      kind: string,
      pushState: string,
      payload: Record<string, unknown> = {},
    ) => {
      const r = await pg.query<{ id: string }>(
        `insert into coach_events (trainer_id, client_id, relationship_id, kind, payload, push_state, dedupe_key)
         values ($1, $2, $3, $4, $5, $6, gen_random_uuid()::text) returning id`,
        [trainerId, ATHLETE, rel, kind, JSON.stringify(payload), pushState],
      );
      return r.rows[0]!.id;
    };
    const state = async (id: string) =>
      (
        await pg.query<{
          push_state: string;
          payload: Record<string, unknown>;
        }>("select push_state, payload from coach_events where id = $1", [id])
      ).rows[0]!;
    const held = await event(COACH, "workout_completed", "held");
    const pending = await event(COACH, "record_hit", "pending");
    const email = await event(COACH, "training_behind", "none", {
      emailPending: true,
      emailAttempts: 1,
      sessions: 2,
    });
    const sent = await event(COACH, "workout_completed", "sent", {
      emailPending: true,
    });
    const habit = await event(COACH, "habit_streak_broken", "held", {
      emailPending: true,
    });
    const other = await event(COACH_2, "workout_completed", "held", {
      emailPending: true,
    });

    const res = await http(
      "PUT",
      `/clients/me/relationships/${rel}/sharing`,
      ATHLETE,
      { areas: { ...LEGACY_SHARING_AREAS, workouts: false } },
    );
    expect(res.status).toBe(200);

    // Workouts events still waiting: never pushed, no email.
    expect(await state(held)).toEqual({ push_state: "skipped", payload: {} });
    expect(await state(pending)).toEqual({
      push_state: "skipped",
      payload: {},
    });
    expect(await state(email)).toEqual({
      push_state: "none",
      payload: { emailAttempts: 1, sessions: 2 },
    });
    // An already-pushed event keeps its state; its waiting email is dropped.
    expect(await state(sent)).toEqual({ push_state: "sent", payload: {} });
    // Habits is still shared; another coach is a different relationship.
    expect(await state(habit)).toEqual({
      push_state: "held",
      payload: { emailPending: true },
    });
    expect(await state(other)).toEqual({
      push_state: "held",
      payload: { emailPending: true },
    });
  });
});

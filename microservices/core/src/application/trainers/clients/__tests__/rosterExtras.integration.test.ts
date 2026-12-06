import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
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
 * PER-202 / PER-226 (C8a): the roster's programme lines and in person /
 * online, against PGlite. The point of this suite is authorisation: two
 * coaches share one athlete, and each only ever sees their own programmes
 * and bookings, for their own clients.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import {
  IN_PERSON_WINDOW_DAYS,
  rosterDelivery,
  rosterDeliveryPlaces,
  rosterProgrammes,
} from "../rosterExtras";

const dialect = new PgDialect();

/** Columns and defaults from the Drizzle mirror (no FKs or CHECKs needed). */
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
            : String(c.default as number | boolean));
    }
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

const TABLES = [
  schema.workoutPrograms,
  schema.programAssignments,
  schema.coachSessions,
  schema.coachSessionAttendees,
];

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

const NOW = new Date("2026-12-04T12:00:00.000Z");
const DAY = 86_400_000;
const COACH_A = randomUUID();
const COACH_B = randomUUID();
const SHARED = randomUUID(); // coached by A and B
const ONLY_B = randomUUID(); // coached by B only
const REL_A_SHARED = randomUUID();
const REL_B_SHARED = randomUUID();
const REL_B_ONLY = randomUUID();
const REL_A_OLD = randomUUID(); // A's earlier, ended relationship with SHARED

async function programme(
  coach: string,
  client: string,
  name: string,
  over: Partial<typeof schema.programAssignments.$inferInsert> = {},
  weeks: number | null = 12,
) {
  const [p] = await db
    .insert(schema.workoutPrograms)
    .values({ name, durationWeeks: weeks, createdBy: coach })
    .returning();
  await db.insert(schema.programAssignments).values({
    programId: p!.id,
    clientId: client,
    assignedBy: coach,
    startDate: "2026-11-01",
    ...over,
  });
}

async function booking(
  coach: string,
  client: string,
  relationshipId: string,
  over: Partial<typeof schema.coachSessions.$inferInsert> = {},
  status: schema.CoachSessionAttendeeStatus = "accepted",
) {
  const [s] = await db
    .insert(schema.coachSessions)
    .values({
      trainerId: coach,
      kind: "in_person",
      startsAt: new Date(NOW.getTime() + DAY),
      durationMin: 60,
      ...over,
    })
    .returning();
  await db
    .insert(schema.coachSessionAttendees)
    .values({ sessionId: s!.id, clientId: client, relationshipId, status });
}

beforeAll(async () => {
  pg = new PGlite();
  db = drizzle(pg, { schema });
  holder.db = db;
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("drop schema if exists public cascade; create schema public;");
  for (const t of TABLES) await pg.exec(ddl(t));
});

describe("rosterProgrammes", () => {
  it("lists every live programme the coach assigned, newest first, and only theirs", async () => {
    await programme(COACH_A, SHARED, "Lean bulk", {
      startDate: "2026-10-25",
      endDate: "2027-01-14",
    });
    await programme(
      COACH_A,
      SHARED,
      "Mobility",
      { startDate: "2026-11-27" },
      4,
    );
    await programme(COACH_A, SHARED, "Finished", { status: "completed" });
    // B's programme for the shared client, and for B's own client.
    await programme(COACH_B, SHARED, "B plan");
    await programme(COACH_B, ONLY_B, "B only");

    const a = await rosterProgrammes(COACH_A, [SHARED], NOW);
    expect(a.get(SHARED)).toEqual([
      { name: "Mobility", week: 2, weeks: 4, endDate: null },
      { name: "Lean bulk", week: 6, weeks: 12, endDate: "2027-01-14" },
    ]);
    // Asking about a client who isn't A's, A still sees none of B's work.
    const leak = await rosterProgrammes(COACH_A, [SHARED, ONLY_B], NOW);
    expect(leak.has(ONLY_B)).toBe(false);
    expect(leak.get(SHARED)!.map((p) => p.name)).not.toContain("B plan");

    const b = await rosterProgrammes(COACH_B, [SHARED, ONLY_B], NOW);
    expect(b.get(SHARED)!.map((p) => p.name)).toEqual(["B plan"]);
    expect(b.get(ONLY_B)!.map((p) => p.name)).toEqual(["B only"]);
  });

  it("an indefinite programme has no week cap; an empty roster asks nothing", async () => {
    await programme(COACH_A, SHARED, "Cut", { startDate: "2026-09-01" }, null);
    expect(
      (await rosterProgrammes(COACH_A, [SHARED], NOW)).get(SHARED),
    ).toEqual([{ name: "Cut", week: 14, weeks: null, endDate: null }]);
    expect((await rosterProgrammes(COACH_A, [], NOW)).size).toBe(0);
  });
});

describe("rosterDelivery", () => {
  it("in person only from the coach's own in-person bookings on the current relationship", async () => {
    // B books the shared client in person; A only by video.
    await booking(COACH_B, SHARED, REL_B_SHARED);
    await booking(COACH_A, SHARED, REL_A_SHARED, { kind: "video" });
    // A's in-person booking on an EARLIER relationship doesn't count.
    await booking(COACH_A, SHARED, REL_A_OLD);

    const a = await rosterDelivery(
      COACH_A,
      [{ clientId: SHARED, relationshipId: REL_A_SHARED }],
      NOW,
    );
    expect(a.get(SHARED)).toBe("online");

    const b = await rosterDelivery(
      COACH_B,
      [
        { clientId: SHARED, relationshipId: REL_B_SHARED },
        { clientId: ONLY_B, relationshipId: REL_B_ONLY },
      ],
      NOW,
    );
    expect(b.get(SHARED)).toBe("in_person");
    expect(b.get(ONLY_B)).toBe("online");

    // Passing B's relationship as A's still reads only A's own sessions.
    const spoof = await rosterDelivery(
      COACH_A,
      [{ clientId: SHARED, relationshipId: REL_B_SHARED }],
      NOW,
    );
    expect(spoof.get(SHARED)).toBe("online");
  });

  it("ignores cancelled sessions, declined or cancelled places, and bookings outside 28 days", async () => {
    const rel = [{ clientId: SHARED, relationshipId: REL_A_SHARED }];
    await booking(COACH_A, SHARED, REL_A_SHARED, { cancelledAt: NOW });
    await booking(COACH_A, SHARED, REL_A_SHARED, {}, "declined");
    await booking(COACH_A, SHARED, REL_A_SHARED, {}, "cancelled");
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() - (IN_PERSON_WINDOW_DAYS + 1) * DAY),
    });
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() + (IN_PERSON_WINDOW_DAYS + 1) * DAY),
    });
    expect((await rosterDelivery(COACH_A, rel, NOW)).get(SHARED)).toBe(
      "online",
    );

    // A past session inside the window counts, and an invited place does too.
    await booking(
      COACH_A,
      SHARED,
      REL_A_SHARED,
      { startsAt: new Date(NOW.getTime() - 3 * DAY) },
      "invited",
    );
    expect((await rosterDelivery(COACH_A, rel, NOW)).get(SHARED)).toBe(
      "in_person",
    );
    expect((await rosterDelivery(COACH_A, [], NOW)).size).toBe(0);
  });
});

describe("rosterDeliveryPlaces (PER-208)", () => {
  const rel = [{ clientId: SHARED, relationshipId: REL_A_SHARED }];

  it("the next booked place wins; with none ahead, the latest one before now", async () => {
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() - 10 * DAY),
      location: "Old gym",
    });
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() - 2 * DAY),
      location: "  Park  ",
    });
    expect((await rosterDeliveryPlaces(COACH_A, rel, NOW)).get(SHARED)).toBe(
      "Park",
    );

    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() + 5 * DAY),
      location: "Studio B",
    });
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() + 2 * DAY),
      location: "Studio A",
    });
    // A booking with no place written on it is skipped.
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      startsAt: new Date(NOW.getTime() + DAY),
      location: " ",
    });
    expect((await rosterDeliveryPlaces(COACH_A, rel, NOW)).get(SHARED)).toBe(
      "Studio A",
    );
    expect((await rosterDeliveryPlaces(COACH_A, [], NOW)).size).toBe(0);
  });

  it("only the coach's own in-person bookings on the current relationship count", async () => {
    await booking(COACH_B, SHARED, REL_B_SHARED, { location: "B's studio" });
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      kind: "video",
      location: "Zoom",
    });
    await booking(COACH_A, SHARED, REL_A_OLD, { location: "Old relationship" });
    await booking(
      COACH_A,
      SHARED,
      REL_A_SHARED,
      { location: "Declined place" },
      "declined",
    );
    await booking(COACH_A, SHARED, REL_A_SHARED, {
      location: "Cancelled",
      cancelledAt: NOW,
    });
    expect((await rosterDeliveryPlaces(COACH_A, rel, NOW)).has(SHARED)).toBe(
      false,
    );
    // Passing B's relationship as A's still reads only A's own sessions.
    expect(
      (
        await rosterDeliveryPlaces(
          COACH_A,
          [{ clientId: SHARED, relationshipId: REL_B_SHARED }],
          NOW,
        )
      ).has(SHARED),
    ).toBe(false);
    expect(
      (
        await rosterDeliveryPlaces(
          COACH_B,
          [{ clientId: SHARED, relationshipId: REL_B_SHARED }],
          NOW,
        )
      ).get(SHARED),
    ).toBe("B's studio");
  });
});

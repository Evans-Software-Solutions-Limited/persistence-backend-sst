import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

/**
 * PER-242: removing notifications, on a real Postgres through the real routes.
 * The senders that look for an earlier row before they push are run as well,
 * since a removed row must still stop them.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));
vi.mock("../../../leads/resendClient", async (original) => ({
  ...(await original<object>()),
  sendEmail: async () => {},
}));

import { noteCoachMessageForAthlete } from "../../../chat/coachMessageNotice";
import { deliverClientInvite } from "../../../coaching/clientInviteDelivery";
import { formPushesJob } from "../../../coaching/scheduler/jobs/formRequests";
import {
  type CreateNotificationInput,
  NotificationRepository,
} from "../../../repositories/notificationRepository";
import {
  CLIENT_TEXT,
  COACH_TEXT,
  CONSENTS,
  drizzleOn,
  emptyDatabase,
  sqlFile,
  truncateAll,
} from "../../../translation/__tests__/translationTestKit";
import { notificationsListHandler } from "../../list/notificationsListHandler";
import { notificationsDismissHandler } from "../notificationsDismissHandler";

const MIGRATION = "20261224180000_notifications_dismissed_at";
const repo = new NotificationRepository();
const T0 = Date.parse("2026-12-24T10:00:00.000Z");
const minutes = (n: number) => new Date(T0 + n * 60_000);

let pg: PGlite;
let db: ReturnType<typeof drizzleOn>;
const alex = randomUUID();
const sam = randomUUID();

beforeAll(async () => {
  pg = await emptyDatabase();
  for (const name of [COACH_TEXT, CLIENT_TEXT, CONSENTS])
    await pg.exec(sqlFile("migrations", name));
  holder.db = db = drizzleOn(pg);
}, 60_000);
afterAll(() => pg.close());
beforeEach(async () => {
  await truncateAll(pg);
  await db.insert(schema.profiles).values([
    { id: alex, email: "alex@example.com", fullName: "Alex Doe" },
    { id: sam, email: "sam@example.com", fullName: "Sam Roe" },
  ]);
});

const add = async (
  userId: string,
  createdAt: Date,
  more: Partial<typeof schema.notifications.$inferInsert> = {},
) => {
  const [row] = await db
    .insert(schema.notifications)
    .values({ userId, type: "coach_brief", title: "Hi", createdAt, ...more })
    .returning();
  return row!;
};
const rowOf = async (id: string) =>
  (
    await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.id, id))
  )[0]!;

const post = async (
  path: string,
  user: string | null,
  body: unknown = { seenAt: minutes(60).toISOString() },
) => {
  const res = await notificationsDismissHandler.handle(
    new Request(`http://localhost/notifications${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(user ? { authorization: `Bearer ${user}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json().catch(() => null) };
};
const inbox = async (user: string, query = "") => {
  const res = await notificationsListHandler.handle(
    new Request(`http://localhost/notifications${query}`, {
      headers: { authorization: `Bearer ${user}` },
    }),
  );
  const page = (await res.json()) as {
    rows: { id: string }[];
    unreadCount: number;
  };
  return { ids: page.rows.map((n) => n.id), unread: page.unreadCount };
};

describe("removing one notification", () => {
  it("leaves the list and the unread count, and keeps the row", async () => {
    const first = await add(alex, minutes(1));
    const second = await add(alex, minutes(2));
    const res = await post(`/${second.id}/dismiss`, alex);
    expect(res).toEqual({ status: 200, json: { data: { id: second.id } } });
    expect(await inbox(alex)).toEqual({ ids: [first.id], unread: 1 });
    expect((await rowOf(second.id)).dismissedAt).toBeInstanceOf(Date);
  });

  it("can be sent twice and keeps the first time", async () => {
    const row = await add(alex, minutes(1));
    await post(`/${row.id}/dismiss`, alex);
    const { dismissedAt } = await rowOf(row.id);
    expect((await post(`/${row.id}/dismiss`, alex)).status).toBe(200);
    expect((await rowOf(row.id)).dismissedAt).toEqual(dismissedAt);
  });

  it("is a 404 for another person's notification, which stays", async () => {
    const row = await add(alex, minutes(1));
    const theirs = await post(`/${row.id}/dismiss`, sam);
    const missing = await post(`/${randomUUID()}/dismiss`, sam);
    expect(theirs.status).toBe(404);
    expect(theirs).toEqual(missing);
    expect((await inbox(alex)).ids).toEqual([row.id]);
  });

  it("counts a row from the same millisecond as seen", async () => {
    const row = await add(alex, minutes(1));
    await pg.query("update notifications set created_at = $1 where id = $2", [
      "2026-12-24T10:01:00.000900Z",
      row.id,
    ]);
    await post(`/${row.id}/dismiss`, alex, {
      seenAt: "2026-12-24T10:01:00.000Z",
    });
    expect((await inbox(alex)).ids).toEqual([]);
  });

  it("needs a signed-in user, a real id and a real time", async () => {
    const row = await add(alex, minutes(1));
    expect((await post(`/${row.id}/dismiss`, null)).status).toBe(401);
    expect((await post("/dismiss", null)).status).toBe(401);
    expect((await post("/nope/dismiss", alex)).status).toBe(422);
    expect((await post(`/${row.id}/dismiss`, alex, {})).status).toBe(422);
    expect((await post("/dismiss", alex, { seenAt: "soon" })).status).toBe(422);
    expect((await inbox(alex)).ids).toEqual([row.id]);
  });
});

describe("clearing all", () => {
  it("removes what was on screen, not what came later, and only the caller's", async () => {
    const old = await add(alex, minutes(1));
    const shown = await add(alex, minutes(2));
    const later = await add(alex, minutes(3));
    const samsOwn = await add(sam, minutes(1));
    const body = { seenAt: shown.createdAt!.toISOString() };
    expect(await post("/dismiss", alex, body)).toEqual({
      status: 200,
      json: { data: { dismissed: 2 } },
    });
    expect(await inbox(alex)).toEqual({ ids: [later.id], unread: 1 });
    expect(await inbox(sam)).toEqual({ ids: [samsOwn.id], unread: 1 });
    expect((await rowOf(old.id)).dismissedAt).not.toBeNull();
    expect((await post("/dismiss", alex, body)).json).toEqual({
      data: { dismissed: 0 },
    });
  });

  it("pages past hidden rows", async () => {
    const rows = [];
    for (let i = 1; i <= 5; i++) rows.push(await add(alex, minutes(i)));
    await post(`/${rows[3]!.id}/dismiss`, alex);
    const page = await repo.list(alex, { limit: 2, unreadOnly: false });
    expect(page.rows.map((r) => r.id)).toEqual([rows[4]!.id, rows[2]!.id]);
    const next = await repo.list(alex, {
      limit: 2,
      unreadOnly: false,
      cursor: page.nextCursor!,
    });
    expect(next.rows.map((r) => r.id)).toEqual([rows[1]!.id, rows[0]!.id]);
  });
});

describe("what a removed row still does", () => {
  const coach = sam;
  const relationshipId = randomUUID();
  const message = (messageId: string) =>
    noteCoachMessageForAthlete({
      clientId: alex,
      trainerId: coach,
      relationshipId,
      streamChannelId: "thread",
      messageId,
    });
  const messages = async () => {
    const { rows } = await repo.list(alex, { limit: 20, unreadOnly: false });
    return rows.map((r) => ({ id: r.id, count: r.data.count }));
  };

  it("a new coach message shows again as a new row", async () => {
    await message("m1");
    const [first] = await messages();
    await repo.dismiss(alex, first!.id, new Date());
    // Stream sends the same message again: it was removed, so it stays away.
    await message("m1");
    expect(await messages()).toEqual([]);
    await message("m2");
    expect(await messages()).toEqual([{ id: expect.any(String), count: 1 }]);
    expect((await messages())[0]!.id).not.toBe(first!.id);
    expect(await repo.countUnread(alex)).toBe(1);
  });

  it("a removal sent late doesn't hide a message that came after it", async () => {
    await message("m1");
    const { id } = (await messages())[0]!;
    const { createdAt } = await rowOf(id);
    await new Promise((done) => setTimeout(done, 5));
    await message("m2");
    expect(
      (await post(`/${id}/dismiss`, alex, { seenAt: createdAt })).status,
    ).toBe(200);
    expect(await messages()).toEqual([{ id, count: 2 }]);
  });

  it("a removed form request isn't announced again", async () => {
    const formId = randomUUID();
    const formVersionId = randomUUID();
    await db.insert(schema.ptClientRelationships).values({
      id: relationshipId,
      trainerId: coach,
      clientId: alex,
      status: "active",
    } as typeof schema.ptClientRelationships.$inferInsert);
    await db.insert(schema.coachForms).values({
      id: formId,
      trainerId: coach,
      title: "Check-in",
    } as typeof schema.coachForms.$inferInsert);
    await db.insert(schema.coachFormVersions).values({
      id: formVersionId,
      formId,
      version: 1,
    } as unknown as typeof schema.coachFormVersions.$inferInsert);
    const now = new Date();
    await db.insert(schema.coachFormRequests).values({
      trainerId: coach,
      clientId: alex,
      relationshipId,
      formId,
      formVersionId,
      status: "pending",
      sentAt: new Date(now.getTime() - 60_000),
    } as typeof schema.coachFormRequests.$inferInsert);
    const createAndDispatch = vi.fn(
      (userId: string, input: CreateNotificationInput) =>
        repo.create(userId, input),
    );
    const run = () =>
      formPushesJob.run({
        now,
        dispatcher: { createAndDispatch },
      } as unknown as Parameters<typeof formPushesJob.run>[0]);
    await run();
    expect(createAndDispatch).toHaveBeenCalledTimes(1);
    const { rows } = await repo.list(alex, { limit: 20, unreadOnly: false });
    expect(rows.map((r) => r.type)).toEqual(["form_request"]);
    await repo.dismissAll(alex, new Date());
    await run();
    expect(createAndDispatch).toHaveBeenCalledTimes(1);
    const [request] = await db.select().from(schema.coachFormRequests);
    expect(request!.status).toBe("pending");
  });
});

it("a removed coach invite isn't sent again", async () => {
  const [profile] = await db
    .insert(schema.coachClientProfiles)
    .values({
      trainerId: sam,
      displayName: "Alex",
      contactEmail: "alex@example.com",
    } as typeof schema.coachClientProfiles.$inferInsert)
    .returning();
  await db.insert(schema.trainerInviteCodes).values({
    trainerId: sam,
    clientProfileId: profile!.id,
    code: "AB23CD",
    status: "active",
    expiresAt: new Date("2030-03-09T12:00:00Z"),
  } as typeof schema.trainerInviteCodes.$inferInsert);
  const dispatchExisting = vi.fn(async () => {});
  const deliver = () =>
    deliverClientInvite(sam, profile!.id, "AB23CD", {
      mailer: async () => {},
      notices: repo,
      dispatcher: { dispatchExisting },
    });
  await deliver();
  await repo.dismissAll(alex, new Date());
  await deliver();
  expect(dispatchExisting).toHaveBeenCalledTimes(1);
  expect((await inbox(alex)).ids).toEqual([]);
});

describe("the migration", () => {
  it("adds the column, runs twice and rolls back twice", async () => {
    const has = async () =>
      (
        await pg.query(
          "select 1 from information_schema.columns where table_name = 'notifications' and column_name = 'dismissed_at' and is_nullable = 'YES'",
        )
      ).rows.length === 1;
    await add(alex, minutes(1));
    await pg.exec(sqlFile("rollbacks", MIGRATION));
    await pg.exec(sqlFile("rollbacks", MIGRATION));
    expect(await has()).toBe(false);
    await pg.exec(sqlFile("migrations", MIGRATION));
    await pg.exec(sqlFile("migrations", MIGRATION));
    expect(await has()).toBe(true);
    expect((await inbox(alex)).ids).toHaveLength(1);
  });
});

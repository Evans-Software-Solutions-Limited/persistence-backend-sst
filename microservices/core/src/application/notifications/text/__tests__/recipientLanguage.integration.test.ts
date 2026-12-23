import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { eq, is, SQL } from "drizzle-orm";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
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
 * PER-246: notifications, coach emails and invites in the recipient's
 * language, on a real Postgres with the shipped migration. Only the sends
 * (Expo, Resend) are recorded instead of made.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
const emails = vi.hoisted(() => ({
  list: [] as { to: string; subject: string; text: string; html?: string }[],
}));
vi.mock("../../../leads/resendClient", async (original) => ({
  ...(await original<object>()),
  sendEmail: async (input: (typeof emails.list)[number]) => {
    emails.list.push(input);
  },
}));

import { deliverClientInvite } from "../../../coaching/clientInviteDelivery";
import {
  deliverCoachEmails,
  resetEmailPacing,
} from "../../../coaching/events/coachEmail";
import {
  deliverCoachEvents,
  pushHeldGroup,
} from "../../../coaching/events/coachEvents";
import { NotificationRepository } from "../../../repositories/notificationRepository";
import { messagePreview } from "../../../chat/chatPushTemplates";
import { NotificationDispatcher } from "../../push/notificationDispatcher";
import {
  type NotificationParams,
  notice,
  renderNotification,
} from "../notificationText";
import { recipientLanguage, recipientLanguages } from "../recipientLanguage";

const dialect = new PgDialect();
const ddl = (table: PgTable, without: string[] = []) => {
  const { name, columns } = getTableConfig(table);
  return `create table "${name}" (${columns
    .filter((c) => !without.includes(c.name))
    .map((c) => {
      const type = c.enumValues?.length ? "text" : c.getSQLType();
      const value = c.hasDefault ? c.default : undefined;
      const initial = is(value, SQL)
        ? ` default ${dialect.sqlToQuery(value).sql}`
        : typeof value === "boolean"
          ? ` default ${value}`
          : "";
      return `"${c.name}" ${type}${c.primary ? " primary key" : ""}${initial}`;
    })
    .join(",")});`;
};
const sql = (dir: "migrations" | "rollbacks") =>
  readFileSync(
    new URL(
      `../../../../../../../supabase/${dir}/20261223200000_notification_templates.sql`,
      import.meta.url,
    ),
    "utf8",
  );

const greta = randomUUID();
const emma = randomUUID();
const undecided = randomUUID();
const germanCoach = randomUUID();
const englishCoach = randomUUID();
let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
const repo = new NotificationRepository();
const rowsOf = (userId: string) =>
  db
    .select()
    .from(schema.notifications)
    .where(eq(schema.notifications.userId, userId));
const friendRequest = (userId: string) =>
  repo.create(userId, {
    type: "friend_request",
    ...notice("friendRequest", {}),
  });

beforeAll(async () => {
  pg = await PGlite.create();
  // The table as it is before this change, with a row in it.
  await pg.exec(ddl(schema.notifications, ["template_key", "params"]));
  await pg.exec(
    `insert into notifications (user_id, type, title) values ('${emma}', 'pt_request', 'Training Request')`,
  );
  for (const table of [
    schema.profiles,
    schema.coachEvents,
    schema.coachClientProfiles,
    schema.trainerInviteCodes,
  ])
    await pg.exec(ddl(table));
  await pg.exec(sql("migrations"));
  db = drizzle(pg, { schema });
  holder.db = db;
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  vi.stubEnv("RESEND_API_KEY", "test");
  emails.list = [];
  resetEmailPacing();
  await pg.exec(
    "truncate profiles, notifications, coach_events, coach_client_profiles, trainer_invite_codes",
  );
  await db.insert(schema.profiles).values([
    {
      id: greta,
      fullName: "Greta",
      email: "greta@example.com",
      language: "de",
    },
    { id: emma, fullName: "Emma", email: "emma@example.com", language: "en" },
    { id: undecided, fullName: "Una", email: "una@example.com" },
    {
      id: germanCoach,
      fullName: "Jonas Weber",
      email: "jonas@example.com",
      language: "de",
    },
    { id: englishCoach, fullName: "Ellie Hart", email: "ellie@example.com" },
  ]);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("20261223200000_notification_templates", () => {
  it("can run again, roll back twice and apply again, keeping what people see", async () => {
    await friendRequest(emma);
    await pg.exec(sql("migrations"));
    expect((await rowsOf(emma))[0].templateKey).toBe("friendRequest");
    await pg.exec(sql("rollbacks"));
    await pg.exec(sql("rollbacks"));
    await pg.exec(sql("migrations"));
    expect((await rowsOf(emma))[0]).toMatchObject({
      title: "Training partner request",
      templateKey: null,
      templateParams: null,
    });
  });
});

describe("writing a notification", () => {
  it("uses each recipient's language, and English for someone who never chose", async () => {
    for (const person of [greta, emma, undecided]) await friendRequest(person);
    expect((await rowsOf(greta))[0].title).toBe("Anfrage als Trainingspartner");
    expect((await rowsOf(emma))[0].title).toBe("Training partner request");
    expect((await rowsOf(undecided))[0].title).toBe("Training partner request");
  });

  it("writes no German, and doesn't look for it, while it is hidden", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    const select = vi.spyOn(db, "select");
    const row = await friendRequest(greta);
    expect(row.title).toBe("Training partner request");
    expect(select).not.toHaveBeenCalled();
    select.mockRestore();
  });

  it("returns the words it stored, so the push says the same", async () => {
    const pushed: { title: string; body: string }[] = [];
    const dispatcher = new NotificationDispatcher(
      repo,
      {
        listActiveTokens: async () => [{ deviceToken: "t", platform: "ios" }],
      } as never,
      { getNotificationPreferences: async () => ({}) } as never,
      async (messages) => {
        pushed.push(...(messages as typeof pushed));
        return [];
      },
    );
    await dispatcher.createAndDispatch(greta, {
      type: "coach_request_accepted",
      ...notice("coachRequestAccepted", { coach: "Jonas", physio: false }),
    });
    expect(pushed).toMatchObject([
      {
        title: "Anfrage angenommen",
        body: "Coach Jonas hat deine Anfrage angenommen",
      },
    ]);
  });

  it("saves the template and values that wrote it", async () => {
    await repo.create(greta, {
      type: "coach_message",
      ...notice("coachMessage", { coach: "Jonas", count: 2 }),
    });
    const [row] = await rowsOf(greta);
    expect(row.templateKey).toBe("coachMessage");
    expect(
      renderNotification(
        "coachMessage",
        row.templateParams as unknown as NotificationParams["coachMessage"],
        "en",
      ).title,
    ).toBe("Jonas sent you a message");
  });

  it("keeps a coach's own words, under a German title", async () => {
    const row = await repo.create(greta, {
      type: "coach_brief",
      ...notice(
        "coachBrief",
        { coach: "Jonas", physio: true },
        "Rest your knee.",
      ),
    });
    expect(row).toMatchObject({
      title: "Nachricht von Jonas",
      message: "Rest your knee.",
    });
  });

  it("stores text without a template as it is", async () => {
    await repo.create(greta, { type: "coach_event", title: "Hello" });
    expect((await rowsOf(greta))[0]).toMatchObject({
      title: "Hello",
      message: null,
      templateKey: null,
      templateParams: null,
    });
  });

  it("updates an unread one in the recipient's language too", async () => {
    const { id } = await repo.create(greta, {
      type: "coach_message",
      ...notice("coachMessage", { coach: "Jonas", count: 1 }),
    });
    const bumped = await repo.refreshUnread(greta, id, {
      ...notice("coachMessage", { coach: "Jonas", count: 2 }),
      data: { count: 2 },
    });
    expect(bumped?.message).toBe("2 neue Nachrichten. Zum Lesen tippen.");
    expect((await rowsOf(greta))[0].templateParams).toEqual({
      coach: "Jonas",
      count: 2,
    });
  });
});

describe("recipientLanguages", () => {
  it("reads several people at once, and gives English for an unknown one", async () => {
    const of = await recipientLanguages([greta, emma, greta]);
    expect([of(greta), of(emma), of(randomUUID())]).toEqual(["de", "en", "en"]);
    expect(await recipientLanguage(randomUUID())).toBe("en");
  });
});

describe("a coach's events", () => {
  const event = async (
    trainerId: string,
    kind: string,
    payload: Record<string, unknown> = {},
    clientId: string | null = emma,
  ) =>
    (
      await db
        .insert(schema.coachEvents)
        .values({
          trainerId,
          clientId,
          kind,
          payload,
          occurredAt: new Date(),
          pushState: "pending",
          dedupeKey: randomUUID(),
        } as typeof schema.coachEvents.$inferInsert)
        .returning()
    )[0];
  const inbox = new NotificationDispatcher(repo);
  vi.spyOn(inbox, "dispatchExisting").mockResolvedValue();

  it("are pushed and emailed in the coach's language", async () => {
    const payload = {
      formTitle: "Woche 3",
      emailPending: true,
      private: "not for the notification",
    };
    const german = await event(germanCoach, "form_completed", payload);
    const english = await event(englishCoach, "form_completed", payload);
    expect(await deliverCoachEvents([german.id, english.id], inbox)).toBe(2);
    const [push] = await rowsOf(germanCoach);
    expect(push).toMatchObject({
      title: "Emma hat Woche 3 ausgefüllt",
      message: "Tippe, um die Antworten anzusehen.",
      templateParams: {
        kind: "form_completed",
        client: "Emma",
        payload: { formTitle: "Woche 3" },
      },
    });
    expect(JSON.stringify(push.templateParams)).not.toContain("private");
    expect((await rowsOf(englishCoach))[0].title).toBe(
      "Emma completed Woche 3",
    );
    const mail = Object.fromEntries(emails.list.map((e) => [e.to, e]));
    expect(mail["jonas@example.com"].subject).toBe(
      "Emma hat Woche 3 ausgefüllt",
    );
    expect(mail["jonas@example.com"].text).toContain(
      "Deine Mitteilungen öffnen: https://",
    );
    expect(mail["jonas@example.com"].html).toContain("Mitteilungen öffnen");
    expect(mail["ellie@example.com"].text).toContain(
      "Open your notifications: https://",
    );
  }, 10_000);

  it("name a client who has no name in the coach's language", async () => {
    const e = await event(germanCoach, "client_accepted", {}, randomUUID());
    await deliverCoachEvents([e.id], inbox);
    expect((await rowsOf(germanCoach))[0].title).toBe(
      "Ein Kunde hat deine Einladung angenommen",
    );
  });

  it("show a photo message's line in German, and a client's text untouched", async () => {
    const photo = await event(germanCoach, "message_received");
    const preview = messagePreview(
      { attachments: [{ type: "image" }] },
      await recipientLanguage(germanCoach),
    )!;
    await deliverCoachEvents(
      [photo.id],
      inbox,
      {},
      new Map([[photo.id, preview]]),
    );
    const [row] = await rowsOf(germanCoach);
    expect(row).toMatchObject({
      title: "Emma",
      message: "Hat ein Foto geschickt",
      templateKey: null,
    });
    expect(messagePreview({ text: "See you at 6" }, "de")).toBe("See you at 6");
  });

  it("held in quiet hours arrive as one German push", async () => {
    const held = [
      await event(germanCoach, "form_completed"),
      await event(germanCoach, "record_hit", { records: [1, 2] }),
    ];
    await pushHeldGroup(germanCoach, emma, held, inbox);
    await pushHeldGroup(germanCoach, emma, held.slice(1), inbox);
    expect((await rowsOf(germanCoach)).map((r) => r.title).sort()).toEqual([
      "Emma hat 2 neue Rekorde aufgestellt",
      "Emma: 2 Neuigkeiten",
    ]);
  });

  it("are emailed in English while German is hidden", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    const e = await event(germanCoach, "client_left", { emailPending: true });
    await deliverCoachEmails([e.id]);
    expect(emails.list[0].subject).toBe("Emma left your coaching");
  });
});

describe("a coach's invite", () => {
  const invite = async (trainerId: string, contactEmail: string) => {
    const [profile] = await db
      .insert(schema.coachClientProfiles)
      .values({
        trainerId,
        displayName: "Lena Berg",
        contactEmail,
      } as typeof schema.coachClientProfiles.$inferInsert)
      .returning();
    await db.insert(schema.trainerInviteCodes).values({
      trainerId,
      clientProfileId: profile.id,
      code: "AB23CD",
      status: "active",
      expiresAt: new Date("2030-03-09T12:00:00Z"),
    } as typeof schema.trainerInviteCodes.$inferInsert);
    await deliverClientInvite(trainerId, profile.id, "AB23CD", {
      mailer: async (mail) => void emails.list.push(mail as never),
      notices: repo,
      dispatcher: { dispatchExisting: async () => {} },
    });
    return emails.list[0];
  };

  it("is in the invited person's language, not the coach's", async () => {
    const mail = await invite(englishCoach, "Greta@example.com");
    expect(mail.subject).toBe(
      "Ellie Hart hat für dich ein Coaching bei Persistence eingerichtet",
    );
    expect(mail.text).toContain("Gültig bis: 9. März 2030");
    expect(mail.text).not.toMatch(/\b(the|your|with)\b/i);
    expect(mail.html).toContain("So nimmst du an");
    expect((await rowsOf(greta))[0].title).toBe(
      "Ellie Hart hat dich zum Training eingeladen",
    );
    emails.list = [];
    expect((await invite(germanCoach, "emma@example.com")).subject).toBe(
      "Jonas Weber has set you up as their client on Persistence",
    );
  });

  it("is in the coach's language for an address with no account", async () => {
    expect((await invite(germanCoach, "new@example.com")).subject).toBe(
      "Jonas Weber hat für dich ein Coaching bei Persistence eingerichtet",
    );
  });

  it("is in English while German is hidden", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    const mail = await invite(germanCoach, "greta@example.com");
    expect(mail.text).toContain("Expires: 9 March 2030");
    expect((await rowsOf(greta))[0].title).toBe(
      "Jonas Weber invited you to train with them",
    );
  });
});

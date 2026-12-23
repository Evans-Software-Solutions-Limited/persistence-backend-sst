import { beforeEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({
  coachName: "Ellie Hart" as string | null,
  locks: [] as unknown[],
  tx: { execute: async (q: unknown) => holder.locks.push(q) },
}));
vi.mock("@persistence/db/client", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () =>
            holder.coachName === null ? [] : [{ fullName: holder.coachName }],
        }),
      }),
    }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(holder.tx),
  }),
}));

import {
  coachMessageText,
  coachThreadDeepLink,
  noteCoachMessageForAthlete,
} from "../coachMessageNotice";
import type {
  AppNotification,
  NotificationRepository,
} from "../../repositories/notificationRepository";

const INPUT = {
  clientId: "athlete-1",
  trainerId: "coach-1",
  relationshipId: "rel-1",
  streamChannelId: "coach-rel-1",
  messageId: "m-2",
};

function row(over: Partial<AppNotification> = {}): AppNotification {
  return {
    id: "n-1",
    userId: "athlete-1",
    type: "coach_message",
    title: "Ellie sent you a message",
    message: "Tap to read.",
    data: { count: 1, lastMessageId: "m-1" },
    isRead: false,
    readAt: null,
    relatedEntityType: "coaching_relationship",
    relatedEntityId: "rel-1",
    createdAt: "2026-12-10T09:00:00.000Z",
    ...over,
  };
}

function repo(latest: AppNotification | null, bumped: AppNotification | null) {
  return {
    latestForEntity: vi.fn(async () => latest),
    refreshUnread: vi.fn(async () => bumped),
    create: vi.fn(async () => row()),
  } as unknown as NotificationRepository & {
    latestForEntity: ReturnType<typeof vi.fn>;
    refreshUnread: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
}

describe("coachMessageNotice", () => {
  beforeEach(() => {
    holder.coachName = "Ellie Hart";
    holder.locks = [];
  });

  it("works under a per-thread lock, in one transaction", async () => {
    const r = repo(null, null);
    await noteCoachMessageForAthlete(INPUT, r);
    expect(holder.locks).toHaveLength(1);
    expect(r.latestForEntity).toHaveBeenCalledWith(
      "athlete-1",
      "coach_message",
      "rel-1",
      holder.tx,
    );
    expect(r.create).toHaveBeenCalledWith(
      "athlete-1",
      expect.objectContaining({
        data: expect.objectContaining({ count: 1, messageIds: ["m-2"] }),
      }),
      holder.tx,
    );
  });

  it("a Stream retry of an earlier message counts nothing, even after a later one bumped the row", async () => {
    const r = repo(
      row({
        data: { count: 2, lastMessageId: "m-3", messageIds: ["m-2", "m-3"] },
      }),
      row(),
    );
    await noteCoachMessageForAthlete(INPUT, r);
    // Older rows only kept the last id.
    const old = repo(row({ data: { count: 1, lastMessageId: "m-2" } }), row());
    await noteCoachMessageForAthlete(INPUT, old);
    for (const x of [r, old]) {
      expect(x.refreshUnread).not.toHaveBeenCalled();
      expect(x.create).not.toHaveBeenCalled();
    }
  });

  it("remembers at most the last 50 ids", async () => {
    const ids = Array.from({ length: 50 }, (_, n) => `old-${n}`);
    const r = repo(row({ data: { count: 50, messageIds: ids } }), row());
    await noteCoachMessageForAthlete(INPUT, r);
    const patch = r.refreshUnread.mock.calls[0]![2] as {
      data: { messageIds: string[]; count: number };
    };
    expect(patch.data.count).toBe(51);
    expect(patch.data.messageIds).toHaveLength(50);
    expect(patch.data.messageIds.at(-1)).toBe("m-2");
    expect(patch.data.messageIds[0]).toBe("old-1");
  });

  it("copy: the coach's first name, or 'Your coach'; a count once there are more", () => {
    expect(coachMessageText("Ellie", 1)).toEqual({
      title: "Ellie sent you a message",
      message: "Tap to read.",
      template: { key: "coachMessage", params: { coach: "Ellie", count: 1 } },
    });
    expect(coachMessageText("  ", 4)).toEqual({
      title: "Your coach sent you a message",
      message: "4 new messages. Tap to read.",
      template: { key: "coachMessage", params: { coach: null, count: 4 } },
    });
    expect(coachThreadDeepLink("coach-a b")).toBe("/(app)/chat/coach-a%20b");
  });

  it("a row read while it was being bumped gets a new row instead", async () => {
    const r = repo(row(), null);
    await noteCoachMessageForAthlete(INPUT, r);
    expect(r.refreshUnread).toHaveBeenCalledWith(
      "athlete-1",
      "n-1",
      expect.objectContaining({
        message: "2 new messages. Tap to read.",
        data: expect.objectContaining({ count: 2, lastMessageId: "m-2" }),
      }),
      holder.tx,
    );
    expect(r.create).toHaveBeenCalledWith(
      "athlete-1",
      expect.objectContaining({
        type: "coach_message",
        title: "Ellie sent you a message",
        data: expect.objectContaining({ count: 1, lastMessageId: "m-2" }),
      }),
      holder.tx,
    );
  });

  it("a row with no usable count counts as one; a coach with no profile is 'Your coach'", async () => {
    holder.coachName = null;
    const r = repo(row({ data: { lastMessageId: "m-1" } }), row());
    await noteCoachMessageForAthlete(INPUT, r);
    expect(r.refreshUnread).toHaveBeenCalledWith(
      "athlete-1",
      "n-1",
      expect.objectContaining({
        title: "Your coach sent you a message",
        data: expect.objectContaining({ count: 2 }),
      }),
      holder.tx,
    );
    expect(r.create).not.toHaveBeenCalled();
  });

  it("never throws: a failing write is logged and the webhook carries on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = repo(null, null);
    r.create.mockRejectedValueOnce(new Error("enum value missing"));
    await expect(noteCoachMessageForAthlete(INPUT, r)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      "[chat] athlete message notice failed",
      expect.objectContaining({ error: "enum value missing" }),
    );
    r.create.mockRejectedValueOnce("boom");
    await noteCoachMessageForAthlete(INPUT, r);
    expect(warn).toHaveBeenLastCalledWith(
      "[chat] athlete message notice failed",
      expect.objectContaining({ error: "boom" }),
    );
    warn.mockRestore();
  });
});

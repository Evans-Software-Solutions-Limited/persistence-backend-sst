import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { SQLiteStorageAdapter } from "@/adapters/storage/sqlite.adapter";
import { processSyncQueue } from "@/application/commands/sync.command";
import type { Notification } from "@/domain/models/notification";
import { ok } from "@/shared/errors";
import type { StoragePort } from "@/domain/ports/storage.port";
import {
  clearNotificationsCommand,
  removeNotificationCommand,
} from "../commands/remove.command";
import { markAllNotificationsReadCommand } from "../commands/mark-all-read.command";
import { markNotificationReadCommand } from "../commands/mark-read.command";
import { settlePage } from "../pending-reads";
import { refreshNotifications } from "../queries/list-notifications.query";
import { fetchUnreadCount } from "../unread-count";
import { makeNotification } from "./notification.fixture";

/** PER-242: a removed notification stays away, whatever the server answers. */

const at = (minute: number) =>
  `2026-12-24T10:${String(minute).padStart(2, "0")}:00.000Z`;
const row = (id: string, minute: number, readAt: string | null = null) =>
  makeNotification({ id, createdAt: at(minute), readAt });
const ids = (list: Notification[]) => list.map((n) => n.id);

jest.mock("expo-sqlite", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require("node:sqlite");
  return {
    openDatabaseSync: () => {
      const raw = new DatabaseSync(":memory:");
      return {
        execSync: (q: string) => raw.exec(q),
        getAllSync: (q: string, p: unknown[] = []) => raw.prepare(q).all(...p),
        getFirstSync: (q: string, p: unknown[] = []) =>
          raw.prepare(q).get(...p) ?? null,
        runSync: (q: string, p: unknown[] = []) => {
          const done = raw.prepare(q).run(...p);
          return {
            changes: Number(done.changes),
            lastInsertRowId: Number(done.lastInsertRowid),
          };
        },
        withTransactionSync: (fn: () => void) => fn(),
      };
    },
    addDatabaseChangeListener: () => ({ remove: () => {} }),
  };
});

/** The shipped SQLite adapter, on the tables it makes itself. */
async function sqlite(): Promise<StoragePort> {
  const adapter = new SQLiteStorageAdapter();
  await adapter.initialize();
  return adapter;
}

describe.each([
  ["sqlite", sqlite],
  ["in-memory", async () => new InMemoryStorageAdapter() as StoragePort],
])("what the %s adapter remembers", (_, make) => {
  it("drops one row and keeps the newest time it was removed at", async () => {
    const storage = await make();
    storage.cacheNotifications([row("a", 1), row("b", 2)]);
    storage.removeCachedNotification("a", at(5));
    storage.removeCachedNotification("a", at(1));
    expect(ids(storage.getCachedNotifications())).toEqual(["b"]);
    expect(storage.getNotificationRemovals()).toEqual({
      upTo: null,
      ids: new Map([["a", at(5)]]),
    });
  });

  it("clears up to a moment, which never moves back", async () => {
    const storage = await make();
    storage.cacheNotifications([row("a", 1), row("b", 2), row("c", 3)]);
    storage.removeCachedNotification("old", at(1));
    storage.removeCachedNotification("bumped", at(9));
    storage.removeCachedNotificationsUpTo(at(2));
    storage.removeCachedNotificationsUpTo(at(1));
    expect(ids(storage.getCachedNotifications())).toEqual(["c"]);
    expect(storage.getNotificationRemovals()).toEqual({
      upTo: at(2),
      ids: new Map([["bumped", at(9)]]),
    });
  });

  it("remembers across a restart, and forgets on sign-out", async () => {
    const storage = await make();
    removeNotificationCommand(storage, row("b", 2));
    clearNotificationsCommand(storage, at(1));
    // Starting the app again runs this on the database it left behind.
    await storage.initialize();
    const page = { notifications: [row("b", 2), row("a", 1)], unreadCount: 2 };
    expect(settlePage(page, storage)).toMatchObject({
      notifications: [],
      unreadCount: 0,
    });
    storage.clearAll();
    expect(storage.getNotificationRemovals()).toEqual({
      upTo: null,
      ids: new Map(),
    });
  });

  it("lets go of the rows it is told to", async () => {
    const storage = await make();
    storage.cacheNotifications([row("c", 3), row("b", 2), row("a", 1)]);
    storage.dropCachedNotifications(["c", "a", "unknown"]);
    storage.dropCachedNotifications([]);
    expect(ids(storage.getCachedNotifications())).toEqual(["b"]);
  });
});

describe("settlePage", () => {
  let storage: InMemoryStorageAdapter;
  beforeEach(() => {
    storage = new InMemoryStorageAdapter();
  });
  const settle = (rows: Notification[], unreadCount: number) => {
    const page = settlePage(
      { notifications: rows, unreadCount, nextCursor: "older" },
      storage,
    );
    return { ...page, notifications: ids(page.notifications) };
  };

  it("leaves out removed rows and takes the unread ones off the count", () => {
    removeNotificationCommand(storage, row("b", 2));
    removeNotificationCommand(storage, row("c", 3, at(4)));
    expect(settle([row("c", 3, at(4)), row("b", 2), row("a", 1)], 7)).toEqual({
      notifications: ["a"],
      unreadCount: 6,
      nextCursor: "older",
    });
  });

  it("takes a row that was read and then removed off the count once", () => {
    markNotificationReadCommand(storage, "a");
    removeNotificationCommand(storage, row("a", 1));
    expect(settle([row("a", 1)], 5).unreadCount).toBe(4);
  });

  it("shows a message row again once it has been bumped", () => {
    removeNotificationCommand(storage, row("thread", 1));
    expect(settle([row("thread", 2)], 1)).toMatchObject({
      notifications: ["thread"],
      unreadCount: 1,
    });
  });

  it("after Clear all, shows and counts only what came later, and stops paging", () => {
    clearNotificationsCommand(storage, at(2));
    expect(settle([row("c", 3), row("b", 2), row("a", 1)], 40)).toEqual({
      notifications: ["c"],
      unreadCount: 1,
      nextCursor: null,
    });
    // Sent by now, so the server's own count and cursor are right again.
    expect(settle([row("e", 5), row("d", 4)], 30)).toEqual({
      notifications: ["e", "d"],
      unreadCount: 30,
      nextCursor: "older",
    });
  });

  it("goes with a queued mark-all", () => {
    markAllNotificationsReadCommand(storage);
    removeNotificationCommand(storage, row("a", 1));
    expect(settle([row("b", 2), row("a", 1)], 2)).toMatchObject({
      notifications: ["b"],
      unreadCount: 0,
    });
  });
});

describe("reading from the server", () => {
  it("never writes a removed row back to the cache", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    removeNotificationCommand(storage, row("a", 1));
    api.notifications = [row("b", 2), row("a", 1)];
    await refreshNotifications(api, storage);
    expect(ids(storage.getCachedNotifications())).toEqual(["b"]);
  });

  it("lets go of rows removed on another device, but not on a partial read", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheNotifications([row("b", 2, at(3)), row("a", 1)]);
    api.notifications = [row("a", 1)];
    await refreshNotifications(api, storage, { unreadOnly: true });
    await refreshNotifications(api, storage, { cursor: "older" });
    expect(ids(storage.getCachedNotifications())).toEqual(["b", "a"]);
    await refreshNotifications(api, storage);
    expect(ids(storage.getCachedNotifications())).toEqual(["a"]);
  });

  it("keeps cached rows older than the page, and ones that arrived meanwhile", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheNotifications([row("c", 3), row("b", 2), row("a", 1)]);
    api.getNotifications = async () => {
      storage.cacheNotifications([row("new", 9)]);
      return ok({
        notifications: [row("b", 2)],
        nextCursor: "older",
        unreadCount: 1,
      });
    };
    await refreshNotifications(api, storage);
    expect(ids(storage.getCachedNotifications())).toEqual(["new", "b", "a"]);
    api.getNotifications = async () =>
      ok({ notifications: [], nextCursor: "older", unreadCount: 0 });
    await refreshNotifications(api, storage);
    expect(ids(storage.getCachedNotifications())).toEqual(["new", "b", "a"]);
  });

  it("leaves it out of the badge", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    removeNotificationCommand(storage, row("a", 1));
    api.notifications = [row("b", 2), row("a", 1)];
    api.notificationsUnreadCount = 2;
    expect(await fetchUnreadCount(api, storage)).toBe(1);
  });
});

describe("sending", () => {
  const mockFetch = jest.fn();
  (globalThis as Record<string, unknown>).fetch = mockFetch;
  let storage: InMemoryStorageAdapter;
  beforeEach(() => {
    storage = new InMemoryStorageAdapter();
    mockFetch.mockReset();
  });
  const drain = () =>
    processSyncQueue(storage, new InMemoryAuthAdapter(), "https://api.test");
  const answer = (status: number) =>
    mockFetch.mockResolvedValue({
      ok: status < 400,
      status,
      json: async () => ({ data: {} }),
      text: async () => "{}",
    });

  it("queues what was seen, and sends it once", async () => {
    removeNotificationCommand(storage, row("a", 1));
    clearNotificationsCommand(storage, at(2));
    answer(200);
    await drain();
    await drain();
    expect(
      mockFetch.mock.calls.map(([url, init]) => [
        url,
        init.method,
        JSON.parse(init.body),
      ]),
    ).toEqual([
      ["https://api.test/notifications/a/dismiss", "POST", { seenAt: at(1) }],
      ["https://api.test/notifications/dismiss", "POST", { seenAt: at(2) }],
    ]);
  });

  it("settles when the server no longer has it", async () => {
    removeNotificationCommand(storage, row("a", 1));
    answer(404);
    await drain();
    expect(storage.getUncompletedMutations()).toEqual([]);
  });

  it("keeps the row away while it waits to send again", async () => {
    removeNotificationCommand(storage, row("a", 1));
    answer(500);
    await drain();
    expect(storage.getUncompletedMutations()).toHaveLength(1);
    const page = { notifications: [row("a", 1)], unreadCount: 1 };
    expect(settlePage(page, storage).notifications).toEqual([]);
  });
});

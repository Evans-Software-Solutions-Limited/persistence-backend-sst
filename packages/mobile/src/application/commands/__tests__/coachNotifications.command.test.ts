import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { processSyncQueue } from "../sync.command";
import type {
  CoachEvent,
  CoachFeedPage,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import {
  COACH_EVENT_READ_ENTITY,
  COACH_EVENT_REMOVED_ENTITY,
  COACH_TODAY_ACTIONED_ENTITY,
  READ_ENDPOINT,
  actionedEndpoint,
  isGoneTodayActioned,
  liveEntries,
  markCoachEventsReadCommand,
  markTodayActionedCommand,
  queuedActioned,
  queuedReads,
  reconcileCoachFeed,
  reconcileCoachToday,
  removeCoachEventsCommand,
} from "../coachNotifications.command";

const U = "coach-1";
const STAMP = new Date("2026-11-29T10:00:00.000Z");

const ev = (id: string, readAt: string | null = null): CoachEvent => ({
  id,
  kind: "check_in_completed",
  client: { id: "c1", name: "Sam Patel", avatarUrl: null },
  relationshipId: null,
  entityType: null,
  entityId: null,
  payload: {},
  occurredAt: "2026-11-29T09:00:00.000Z",
  readAt,
  actionedAt: null,
  actionable: true,
});

const feed = (unreadCount = 2): CoachFeedPage => ({
  data: [ev("a"), ev("b"), ev("c", "2026-11-28T09:00:00.000Z")],
  nextCursor: null,
  unreadCount,
});

const today = (): CoachTodayPayload => ({
  queue: [
    {
      eventId: "a",
      kind: "check_in_completed",
      client: null,
      facts: {},
      action: "review_response",
      occurredAt: "2026-11-29T09:00:00.000Z",
      readAt: null,
    },
    {
      eventId: "b",
      kind: "form_missed",
      client: null,
      facts: {},
      action: "nudge_client",
      occurredAt: "2026-11-29T09:00:00.000Z",
      readAt: null,
    },
  ],
  counts: { total: 2, byKind: { check_in_completed: 1, form_missed: 1 } },
  schedule: [],
  strip: {},
});

let storage: InMemoryStorageAdapter;
const deps = () => ({ storage, userId: U, now: () => STAMP });
const queued = () => storage.getUncompletedMutations();

beforeEach(() => {
  storage = new InMemoryStorageAdapter();
});

describe("read marks", () => {
  it("shows ids read at once and queues one POST", () => {
    storage.cacheCoachNotifications(U, feed());
    expect(markCoachEventsReadCommand(deps(), ["a", "a"])).toBe(true);
    const cached = storage.getCachedCoachNotifications(U)!;
    expect(cached.data[0]!.readAt).toBe(STAMP.toISOString());
    expect(cached.unreadCount).toBe(1);
    expect(queued()).toHaveLength(1);
    expect(queued()[0]).toMatchObject({
      entityType: COACH_EVENT_READ_ENTITY,
      endpoint: READ_ENDPOINT,
      method: "POST",
    });
    expect(JSON.parse(queued()[0]!.payload)).toEqual({ ids: ["a"] });
    expect(queuedReads(storage, U)).toEqual(new Set(["a"]));
  });

  it("doesn't queue ids a waiting mark already covers", () => {
    markCoachEventsReadCommand(deps(), ["a"]);
    expect(markCoachEventsReadCommand(deps(), ["a"])).toBe(false);
    expect(markCoachEventsReadCommand(deps(), ["a", "b"])).toBe(true);
    expect(JSON.parse(queued()[1]!.payload)).toEqual({ ids: ["b"] });
  });

  it("all: reads everything, then nothing more is queued", () => {
    storage.cacheCoachNotifications(U, feed(9));
    markCoachEventsReadCommand(deps(), "all");
    expect(storage.getCachedCoachNotifications(U)!.unreadCount).toBe(0);
    expect(JSON.parse(queued()[0]!.payload)).toEqual({ all: true });
    expect(queuedReads(storage, U)).toBe("all");
    expect(markCoachEventsReadCommand(deps(), ["b"])).toBe(false);
    expect(queued()).toHaveLength(1);
  });

  it("splits more than 500 ids into several bodies; no cache is fine", () => {
    const ids = Array.from({ length: 501 }, (_, i) => `e${i}`);
    expect(markCoachEventsReadCommand(deps(), ids)).toBe(true);
    expect(queued().map((e) => JSON.parse(e.payload).ids.length)).toEqual([
      500, 1,
    ]);
    expect(storage.getCachedCoachNotifications(U)).toBeNull();
  });

  it("ignores another coach's marks and bodies it can't read", () => {
    storage.enqueueMutation({
      entityType: COACH_EVENT_READ_ENTITY,
      entityId: "someone-else:x",
      operation: "update",
      payload: { all: true },
      endpoint: READ_ENDPOINT,
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: COACH_EVENT_READ_ENTITY,
      entityId: `${U}:odd`,
      operation: "update",
      payload: { ids: [1, "z"] },
      endpoint: READ_ENDPOINT,
      method: "POST",
    });
    expect(queuedReads(storage, U)).toEqual(new Set(["z"]));
    expect(liveEntries(storage, COACH_EVENT_READ_ENTITY, U)).toHaveLength(1);
  });

  it("a stored payload that isn't JSON or an object counts for nothing", () => {
    const fake = {
      getUncompletedMutations: () =>
        [
          { payload: "{nope", entityId: `${U}:1` },
          { payload: "[1]", entityId: `${U}:2` },
          { payload: '{"ids":"x"}', entityId: `${U}:3` },
        ].map(
          (e, i) =>
            ({
              ...e,
              id: i,
              entityType: COACH_EVENT_READ_ENTITY,
              status: "pending",
              retryCount: 0,
              maxRetries: 5,
            }) as unknown as SyncQueueEntry,
        ),
    } as unknown as InMemoryStorageAdapter;
    expect(queuedReads(fake, U)).toEqual(new Set());
  });

  it("reconcile keeps queued marks on the server's copy", () => {
    expect(reconcileCoachFeed(storage, U, feed())).toEqual(feed());
    markCoachEventsReadCommand(deps(), ["b"]);
    const r = reconcileCoachFeed(storage, U, feed());
    expect(r.data[1]!.readAt).not.toBeNull();
    expect(r.unreadCount).toBe(1);
    markCoachEventsReadCommand(deps(), "all");
    expect(reconcileCoachFeed(storage, U, feed()).unreadCount).toBe(0);
  });
});

describe("removals (PER-242)", () => {
  const ids = (f: CoachFeedPage) => f.data.map((e) => e.id);

  it("go from the cached page at once, and wait in the queue", () => {
    storage.cacheCoachNotifications(U, feed());
    storage.cacheCoachToday(U, today());
    removeCoachEventsCommand(deps(), { ids: ["a", "c"] });
    const cached = storage.getCachedCoachNotifications(U)!;
    expect(ids(cached)).toEqual(["b"]);
    expect(cached.unreadCount).toBe(1);
    // Today keeps the event.
    expect(storage.getCachedCoachToday(U)).toEqual(today());
    expect(queued()).toMatchObject([
      {
        entityType: COACH_EVENT_REMOVED_ENTITY,
        endpoint: "/trainers/me/notifications/dismiss",
        method: "POST",
        payload: JSON.stringify({ ids: ["a", "c"] }),
      },
    ]);
  });

  it("stay off every page the server sends until they are sent", () => {
    removeCoachEventsCommand(deps(), { ids: ["a"] });
    markCoachEventsReadCommand(deps(), ["a", "b"]);
    const page = reconcileCoachFeed(storage, U, feed(9));
    expect(ids(page)).toEqual(["b", "c"]);
    // "a" was read and removed: it comes off the count once.
    expect(page.unreadCount).toBe(7);
    storage.markMutationFailed(queued()[0]!.id, "offline");
    expect(ids(reconcileCoachFeed(storage, U, feed()))).toEqual(["b", "c"]);
    // Another coach on this phone still sees theirs.
    expect(ids(reconcileCoachFeed(storage, "coach-2", feed()))).toHaveLength(3);
  });

  it("clear all leaves nothing older to count or load", () => {
    const { occurredAt } = ev("c");
    removeCoachEventsCommand(deps(), {
      ids: ["b", "c"],
      older: { than: { occurredAt, id: "c" } },
    });
    const movedUp = { ...ev("z"), occurredAt: "2026-11-28T09:00:00.000Z" };
    const arrived = { ...ev("d"), occurredAt: "2026-11-30T09:00:00.000Z" };
    expect(
      reconcileCoachFeed(storage, U, {
        data: [arrived, ev("d"), ev("c"), ev("b"), ev("a"), movedUp],
        nextCursor: "older",
        unreadCount: 40,
      }),
    ).toEqual({ data: [arrived, ev("d")], nextCursor: null, unreadCount: 2 });
  });

  it("a filtered clear all leaves the older events outside the filter", () => {
    const older = (id: string, over: Partial<CoachEvent> = {}): CoachEvent => ({
      ...ev(id),
      occurredAt: "2026-11-28T09:00:00.000Z",
      ...over,
    });
    const { occurredAt } = ev("c");
    removeCoachEventsCommand(deps(), {
      ids: ["c"],
      older: {
        than: { occurredAt, id: "c" },
        kinds: ["check_in_completed"],
        clientIds: ["c1"],
      },
    });
    const page = reconcileCoachFeed(storage, U, {
      data: [
        older("match"),
        older("other-kind", { kind: "form_missed" }),
        older("other-client", {
          client: { id: "c2", name: null, avatarUrl: null },
        }),
        older("no-client", { client: null }),
      ],
      nextCursor: "older",
      unreadCount: 9,
    });
    expect(ids(page)).toEqual(["other-kind", "other-client", "no-client"]);
    expect(page).toMatchObject({ nextCursor: "older", unreadCount: 8 });
  });
});

describe("Today's done marks", () => {
  it("drops the item and its count at once, queued once", () => {
    storage.cacheCoachToday(U, today());
    markTodayActionedCommand(deps(), "b");
    const cached = storage.getCachedCoachToday(U)!;
    expect(cached.queue.map((i) => i.eventId)).toEqual(["a"]);
    expect(cached.counts.total).toBe(1);
    expect(queued()[0]).toMatchObject({
      entityType: COACH_TODAY_ACTIONED_ENTITY,
      entityId: `${U}:b`,
      endpoint: actionedEndpoint("b"),
      method: "POST",
    });
    markTodayActionedCommand(deps(), "b");
    expect(queued()).toHaveLength(1);
    expect(queuedActioned(storage, U)).toEqual(new Set(["b"]));
    expect(actionedEndpoint("a/b")).toBe("/trainers/me/today/a%2Fb/actioned");
  });

  it("works without a cached Today", () => {
    markTodayActionedCommand(deps(), "a");
    expect(storage.getCachedCoachToday(U)).toBeNull();
    expect(queued()).toHaveLength(1);
  });

  it("reconcile leaves out items still waiting to be marked", () => {
    expect(reconcileCoachToday(storage, U, today())).toEqual(today());
    markTodayActionedCommand(deps(), "a");
    expect(
      reconcileCoachToday(storage, U, today()).queue.map((i) => i.eventId),
    ).toEqual(["b"]);
  });

  it("a 404 for a done mark is resolved; anything else isn't", () => {
    markTodayActionedCommand(deps(), "a");
    const entry = queued()[0]!;
    expect(isGoneTodayActioned(entry, 404)).toBe(true);
    expect(isGoneTodayActioned(entry, 500)).toBe(false);
    expect(isGoneTodayActioned({ ...entry, entityType: "other" }, 404)).toBe(
      false,
    );
  });

  it("the drain sends marks, and resolves a done mark the server lost", async () => {
    await storage.initialize();
    const calls: { url: string; body: unknown }[] = [];
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (url: string, init: { body?: string }) => {
        calls.push({ url, body: init.body ? JSON.parse(init.body) : null });
        const status = url.includes("/today/gone/") ? 404 : 200;
        const json =
          status === 404
            ? { code: "event_not_found", message: "No such notification" }
            : { data: { updated: 1 } };
        return {
          ok: status === 200,
          status,
          text: async () => JSON.stringify(json),
          json: async () => json,
        };
      },
    );
    markCoachEventsReadCommand(deps(), ["a"]);
    markTodayActionedCommand(deps(), "gone");
    const r = await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(r.failed).toBe(0);
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.test/trainers/me/notifications/read",
      "https://api.test/trainers/me/today/gone/actioned",
    ]);
    expect(calls[0]!.body).toEqual({ ids: ["a"] });
    expect(queued()).toHaveLength(0);
    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
  });

  it("uses the real clock when none is given", () => {
    storage.cacheCoachNotifications(U, feed());
    markCoachEventsReadCommand({ storage, userId: U }, ["a"]);
    expect(storage.getCachedCoachNotifications(U)!.data[0]!.readAt).toEqual(
      expect.any(String),
    );
  });
});

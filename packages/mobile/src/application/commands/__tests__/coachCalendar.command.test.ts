import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import type {
  CoachCalendarCache,
  CoachSession,
  MyCoachSessions,
} from "@/domain/models/coachCalendar";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import {
  at,
  mySession,
  session,
} from "@/domain/services/__tests__/coachCalendarFixtures";
import { processSyncQueue } from "../sync.command";
import {
  COACH_SESSION_ENTITY,
  MY_SESSION_ANSWER_ENTITY,
  answerEndpoint,
  applyCoachSessionRefusal,
  calendarReadMark,
  applyCoachSessionSyncSuccess,
  dismissCalendarConflict,
  hasQueuedWrites,
  isSettledAnswerRefusal,
  liveEntries,
  localBase,
  queueAnswerCommand,
  queueCancelSessionCommand,
  queueCreateSessionCommand,
  queueEditSessionCommand,
  reconcileCoachCalendar,
  reconcileMySessions,
  rememberCancelled,
  rememberServerCopy,
  rememberSessions,
  sessionEndpoint,
  sessionSyncState,
} from "../coachCalendar.command";

const U = "coach-1";
const STAMP = new Date("2026-10-27T10:00:00.000Z");

let storage: InMemoryStorageAdapter;
const deps = () => ({ storage, userId: U, now: () => STAMP });

function calendar(sessions: CoachSession[] = [session()]): CoachCalendarCache {
  return {
    from: at(12, 0),
    to: at(31, 0),
    sessions,
    formsDue: [],
    asOf: at(27, 9),
  };
}

const entries = (type = COACH_SESSION_ENTITY): SyncQueueEntry[] =>
  storage.getUncompletedMutations().filter((e) => e.entityType === type);

const body = (e: SyncQueueEntry) =>
  JSON.parse(e.payload) as Record<string, unknown>;

beforeEach(() => {
  storage = new InMemoryStorageAdapter();
});

describe("online answers go in the cache", () => {
  it("does nothing without a cached calendar", () => {
    rememberSessions(deps(), [session()]);
    expect(storage.getCachedCoachCalendar(U)).toBeNull();
  });

  it("merges, cancels and takes the server's copy", () => {
    storage.cacheCoachCalendar(U, calendar());
    rememberSessions(deps(), [session({ id: "s2", startsAt: at(29, 7) })]);
    expect(storage.getCachedCoachCalendar(U)!.sessions).toHaveLength(2);
    rememberCancelled(deps(), session(), "this");
    expect(
      storage.getCachedCoachCalendar(U)!.sessions.find((s) => s.id === "s1")!
        .cancelledAt,
    ).toBe(STAMP.toISOString());
    rememberServerCopy(deps(), session({ revision: 5 }));
    expect(storage.getCachedCoachCalendar(U)!.sessions[0]!.revision).toBe(5);
  });

  it("clears the conflict note once", () => {
    dismissCalendarConflict(deps());
    storage.cacheCoachCalendar(U, { ...calendar(), conflict: true });
    dismissCalendarConflict(deps());
    expect(storage.getCachedCoachCalendar(U)!.conflict).toBe(false);
  });
});

describe("queued writes", () => {
  const input = {
    kind: "in_person" as const,
    startsAt: at(29, 7),
    durationMin: 60,
    location: "Studio A",
    clientIds: ["c-sam"],
    repeat: { frequency: "weekly" as const, count: 2 },
  };

  it("books offline with the online attempt's key", () => {
    storage.cacheCoachCalendar(U, calendar());
    const made = queueCreateSessionCommand(deps(), input, {
      idempotencyKey: "key-1",
      names: { "c-sam": "Sam Patel" },
      workoutName: null,
    });
    expect(made).toHaveLength(2);
    expect(made[0]!.id).toMatch(/^local-/);
    const [e] = entries();
    expect(e).toMatchObject({
      method: "POST",
      endpoint: "/trainers/me/sessions",
      idempotencyKey: "key-1",
      entityId: `${U}:${made[0]!.id}`,
    });
    expect(storage.getCachedCoachCalendar(U)!.sessions).toHaveLength(3);
    expect(localBase(made[1]!.id)).toBe(made[0]!.id);
    expect(sessionSyncState(storage, U, made[1]!.id)).toBe("waiting");
    expect(sessionSyncState(storage, U, "s1")).toBe("synced");
    storage.markMutationInFlight(e!.id);
    storage.markMutationDispatched(e!.id);
    expect(sessionSyncState(storage, U, made[0]!.id)).toBe("sending");
    expect(sessionSyncState(storage, U, "local-unknown")).toBe("synced");
  });

  it("queues an edit with its revision and folds the next one in", () => {
    storage.cacheCoachCalendar(U, calendar([session({ revision: 3 })]));
    queueEditSessionCommand(
      deps(),
      session({ revision: 3 }),
      { durationMin: 45, expectedRevision: 3 },
      "this",
      null,
    );
    queueEditSessionCommand(
      deps(),
      session({ revision: 3 }),
      { location: "Studio B", expectedRevision: 3 },
      "this",
      null,
    );
    queueEditSessionCommand(
      deps(),
      session({ revision: 3 }),
      { notes: "x" },
      "series",
      null,
    );
    const [first, second] = entries();
    expect(entries()).toHaveLength(2);
    expect(first!.endpoint).toBe(sessionEndpoint("s1", "this"));
    expect(body(first!)).toEqual({
      durationMin: 45,
      location: "Studio B",
      expectedRevision: 3,
    });
    expect(second!.endpoint).toBe("/trainers/me/sessions/s1?scope=series");
    const cached = storage.getCachedCoachCalendar(U)!.sessions[0]!;
    expect(cached).toMatchObject({ durationMin: 45, location: "Studio B" });
  });

  it("drops a booking that hasn't been sent, refuses one being sent", () => {
    storage.cacheCoachCalendar(U, calendar());
    const [local] = queueCreateSessionCommand(deps(), input, {
      idempotencyKey: "k",
      names: {},
      workoutName: null,
    });
    expect(queueCancelSessionCommand(deps(), local!, "this")).toBe("dropped");
    expect(entries()).toHaveLength(0);
    expect(storage.getCachedCoachCalendar(U)!.sessions).toHaveLength(1);

    const [sent] = queueCreateSessionCommand(deps(), input, {
      idempotencyKey: "k2",
      names: {},
      workoutName: null,
    });
    const [e] = entries();
    storage.markMutationInFlight(e!.id);
    storage.markMutationDispatched(e!.id);
    expect(queueCancelSessionCommand(deps(), sent!, "this")).toBe("busy");
    // A local session with no create left (it already synced) just goes.
    expect(
      queueCancelSessionCommand(deps(), session({ id: "local-old" }), "this"),
    ).toBe("dropped");
  });

  it("queues a cancel and drops edits it makes pointless", () => {
    const a = session({ id: "a", seriesId: "S", startsAt: at(21, 7) });
    const b = session({ id: "b", seriesId: "S", startsAt: at(28, 7) });
    storage.cacheCoachCalendar(U, calendar([a, b]));
    queueEditSessionCommand(deps(), b, { notes: "x" }, "this", null);
    queueEditSessionCommand(deps(), b, { notes: "y" }, "series", null);
    expect(queueCancelSessionCommand(deps(), a, "series")).toBe("queued");
    const left = entries();
    expect(left.map((e) => e.method)).toEqual(["DELETE"]);
    expect(left[0]!.endpoint).toBe("/trainers/me/sessions/a?scope=series");
    expect(
      storage.getCachedCoachCalendar(U)!.sessions.every((s) => s.cancelledAt),
    ).toBe(true);
  });

  it("cancels without a cached calendar", () => {
    queueEditSessionCommand(deps(), session(), { notes: "x" }, "series", null);
    expect(queueCancelSessionCommand(deps(), session(), "this")).toBe("queued");
    // The series edit isn't covered by a "this" cancel.
    expect(entries().map((e) => e.method)).toEqual(["PATCH", "DELETE"]);
  });
});

describe("the athlete's answers", () => {
  const mine = (): MyCoachSessions => ({
    sessions: [mySession()],
    from: at(27, 0),
    to: at(30, 0),
    asOf: at(27, 0),
  });

  it("shows the answer at once and keeps only the newest unsent one", () => {
    storage.cacheMyCoachSessions(U, mine());
    queueAnswerCommand(deps(), "m1", "accepted");
    expect(storage.getCachedMyCoachSessions(U)!.sessions[0]!.status).toBe(
      "accepted",
    );
    queueAnswerCommand(deps(), "m1", "declined");
    const list = entries(MY_SESSION_ANSWER_ENTITY);
    expect(list).toHaveLength(1);
    expect(body(list[0]!)).toEqual({ status: "declined" });
    expect(list[0]!.endpoint).toBe(answerEndpoint("m1"));
  });

  it("queues without a cache, and settles refused answers", () => {
    queueAnswerCommand(deps(), "m9", "accepted");
    const [e] = entries(MY_SESSION_ANSWER_ENTITY);
    expect(isSettledAnswerRefusal(e!, 409)).toBe(true);
    expect(isSettledAnswerRefusal(e!, 404)).toBe(true);
    expect(isSettledAnswerRefusal(e!, 500)).toBe(false);
  });

  it("reads keep answers still queued", () => {
    const server = {
      ...mine(),
      sessions: [
        mySession(),
        mySession({ id: "m2" }),
        mySession({ id: "m3", cancelledAt: at(27, 1) }),
      ],
    };
    expect(reconcileMySessions(storage, U, server)).toBe(server);
    queueAnswerCommand(deps(), "m1", "accepted");
    queueAnswerCommand(deps(), "m3", "declined");
    storage.enqueueMutation({
      entityType: MY_SESSION_ANSWER_ENTITY,
      entityId: `${U}:m2`,
      operation: "update",
      payload: { status: "maybe" },
      endpoint: answerEndpoint("m2"),
      method: "POST",
    });
    const out = reconcileMySessions(storage, U, server);
    expect(out.sessions.map((s) => s.status)).toEqual([
      "accepted",
      "invited",
      "invited",
    ]);
  });
});

describe("sync replay", () => {
  function entry(over: Partial<SyncQueueEntry>): SyncQueueEntry {
    storage.enqueueMutation({
      entityType: COACH_SESSION_ENTITY,
      entityId: `${U}:s1`,
      operation: "update",
      payload: { expectedRevision: 1 },
      endpoint: sessionEndpoint("s1", "this"),
      method: "PATCH",
    });
    const e = storage.getUncompletedMutations().at(-1)!;
    return { ...e, ...over };
  }

  it("swaps a create's local sessions for the server's", () => {
    storage.cacheCoachCalendar(U, calendar());
    const [local] = queueCreateSessionCommand(
      deps(),
      { kind: "video", startsAt: at(29, 7), durationMin: 45 },
      { idempotencyKey: "k", names: {}, workoutName: null },
    );
    const [create] = entries();
    const server = session({ id: "srv", kind: "video", startsAt: at(29, 7) });
    applyCoachSessionSyncSuccess(storage, create!, {
      data: server,
      series: [server],
    });
    const ids = storage.getCachedCoachCalendar(U)!.sessions.map((s) => s.id);
    expect(ids).toEqual(["s1", "srv"]);
    expect(ids).not.toContain(local!.id);
  });

  it("takes an edit's copies and moves later queued edits on", () => {
    const a = session({ id: "s1", seriesId: "S", revision: 1 });
    const b = session({
      id: "b",
      seriesId: "S",
      startsAt: at(30, 7),
      revision: 1,
    });
    storage.cacheCoachCalendar(U, calendar([a, b]));
    queueEditSessionCommand(deps(), a, { notes: "1" }, "series", null);
    const [sent] = entries();
    storage.markMutationInFlight(sent!.id);
    // Later edits, made while the first was sending.
    queueEditSessionCommand(deps(), a, { notes: "2" }, "series", null);
    queueEditSessionCommand(deps(), b, { notes: "3" }, "this", null);
    queueEditSessionCommand(
      deps(),
      { ...b, revision: 7 },
      { notes: "4" },
      "series",
      null,
    );
    applyCoachSessionSyncSuccess(storage, sent!, {
      data: { ...a, notes: "1", revision: 2 },
      series: [
        { ...a, notes: "1", revision: 2 },
        { ...b, notes: "1", revision: 2 },
      ],
    });
    const later = entries().filter((e) => e.id !== sent!.id);
    expect(later.map((e) => body(e).expectedRevision)).toEqual([2, 2, 7]);
    // Both sessions still have queued edits: the phone's content stays,
    // with the server's revision.
    const cached = storage.getCachedCoachCalendar(U)!.sessions;
    expect(cached.map((s) => s.revision)).toEqual([2, 2]);
  });

  it("takes the server copy when nothing else is queued, ignores the rest", () => {
    storage.cacheCoachCalendar(U, calendar());
    const e = entry({});
    applyCoachSessionSyncSuccess(storage, e, {
      data: session({ notes: "server", revision: 2 }),
    });
    storage.discardEntries([e.id]);
    applyCoachSessionSyncSuccess(storage, e, {
      data: session({ notes: "server", revision: 2 }),
    });
    expect(storage.getCachedCoachCalendar(U)!.sessions[0]!.notes).toBe(
      "server",
    );
    applyCoachSessionSyncSuccess(storage, { ...e, method: "DELETE" }, {});
    applyCoachSessionSyncSuccess(storage, { ...e, entityType: "other" }, {});
    applyCoachSessionSyncSuccess(storage, e, null);
    applyCoachSessionSyncSuccess(
      storage,
      { ...e, entityId: null },
      {
        data: session(),
      },
    );
  });

  it("handles a 404 and a 409 with the server's copy", () => {
    storage.cacheCoachCalendar(U, calendar());
    const gone = entry({});
    expect(applyCoachSessionRefusal(storage, gone, 404, "")).toBe(true);
    expect(entries()).toHaveLength(0);

    const lost = entry({});
    entry({}); // a later queued edit of the same session
    const current = session({ notes: "theirs", revision: 4 });
    expect(
      applyCoachSessionRefusal(
        storage,
        lost,
        409,
        JSON.stringify({ code: "revision_conflict", current }),
      ),
    ).toBe(true);
    expect(entries()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.conflict).toBe(true);
    expect(cache.sessions[0]!.notes).toBe("theirs");
  });

  it("leaves other refusals to the drain", () => {
    const e = entry({});
    expect(applyCoachSessionRefusal(storage, e, 409, "not json")).toBe(false);
    expect(applyCoachSessionRefusal(storage, e, 500, "{}")).toBe(false);
    expect(
      applyCoachSessionRefusal(storage, { ...e, method: "POST" }, 404, ""),
    ).toBe(false);
    expect(
      applyCoachSessionRefusal(storage, { ...e, entityId: null }, 404, ""),
    ).toBe(false);
    // Without a cached calendar the 409 still drops the edit.
    expect(
      applyCoachSessionRefusal(
        storage,
        e,
        409,
        JSON.stringify({ current: session() }),
      ),
    ).toBe(true);
  });
});

describe("reads keep queued intent", () => {
  it("returns the server's range when nothing is queued", () => {
    const server = calendar([session({ notes: "server" })]);
    expect(reconcileCoachCalendar(storage, U, server)).toEqual(server);
    storage.cacheCoachCalendar(U, { ...calendar(), conflict: true });
    expect(reconcileCoachCalendar(storage, U, server).conflict).toBe(true);
  });

  it("keeps the phone's copy of queued sessions and offline bookings in range", () => {
    storage.cacheCoachCalendar(U, calendar([session(), session({ id: "x" })]));
    queueEditSessionCommand(deps(), session(), { notes: "mine" }, "this", null);
    const [inside] = queueCreateSessionCommand(
      deps(),
      { kind: "video", startsAt: at(29, 7), durationMin: 30 },
      { idempotencyKey: "k", names: {}, workoutName: null },
    );
    const [outside] = queueCreateSessionCommand(
      deps(),
      {
        kind: "video",
        startsAt: new Date(2026, 11, 1).toISOString(),
        durationMin: 30,
      },
      { idempotencyKey: "k2", names: {}, workoutName: null },
    );
    // An edit of a session this phone's cache doesn't hold.
    queueEditSessionCommand(
      deps(),
      session({ id: "y" }),
      { notes: "lost" },
      "this",
      null,
    );
    const server = calendar([
      session({ notes: "server" }),
      session({ id: "x", notes: "server" }),
      session({ id: "y", notes: "server", startsAt: at(30, 7) }),
    ]);
    const out = reconcileCoachCalendar(storage, U, server);
    expect(out.sessions.map((s) => `${s.id}:${s.notes}`)).toEqual([
      "s1:mine",
      "x:server",
      `${inside!.id}:null`,
      "y:server",
      // Not in the weeks read, but not sent yet: kept for when it is shown.
      `${outside!.id}:null`,
    ]);
    expect(liveEntries(storage, COACH_SESSION_ENTITY, U)).toHaveLength(4);
  });
});

describe("the drain", () => {
  it("sends a booking and an answer, and settles a refused answer", async () => {
    await storage.initialize();
    storage.cacheCoachCalendar(U, calendar());
    const calls: { url: string; method: string; key?: string }[] = [];
    const server = session({ id: "srv", startsAt: at(29, 7) });
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (
        url: string,
        init: { method: string; headers: Record<string, string> },
      ) => {
        calls.push({
          url,
          method: init.method,
          key: init.headers["Idempotency-Key"],
        });
        if (url.includes("/respond")) {
          const json = { code: "session_started" };
          return {
            ok: false,
            status: 409,
            text: async () => JSON.stringify(json),
            json: async () => json,
          };
        }
        if (url.includes("scope=")) {
          const json = {
            code: "revision_conflict",
            current: session({ notes: "theirs", revision: 3 }),
          };
          return {
            ok: false,
            status: 409,
            text: async () => JSON.stringify(json),
            json: async () => json,
          };
        }
        const json = { data: server, series: [server] };
        return {
          ok: true,
          status: 201,
          text: async () => JSON.stringify(json),
          json: async () => json,
        };
      },
    );
    queueCreateSessionCommand(
      deps(),
      { kind: "in_person", startsAt: at(29, 7), durationMin: 60 },
      { idempotencyKey: "key-9", names: {}, workoutName: null },
    );
    queueEditSessionCommand(deps(), session(), { notes: "x" }, "this", null);
    queueAnswerCommand(deps(), "m1", "accepted");
    const r = await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST https://api.test/trainers/me/sessions",
      "PATCH https://api.test/trainers/me/sessions/s1?scope=this",
      "POST https://api.test/users/me/coach-sessions/m1/respond",
    ]);
    expect(calls[0]!.key).toBe("key-9");
    expect(r.succeeded).toBe(2);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.sessions.map((s) => s.id)).toEqual(["s1", "srv"]);
    expect(cache.sessions[0]!.notes).toBe("theirs");
    expect(cache.conflict).toBe(true);
  });

  it("a cancel it sent stands, though its answer brings no copies", async () => {
    await storage.initialize();
    storage.cacheCoachCalendar(U, calendar([session()]));
    (globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
      ok: true,
      status: 204,
      text: async () => "",
      json: async () => ({}),
    }));
    queueCancelSessionCommand(deps(), session(), "this");
    const mark = calendarReadMark();
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    // A read sent before the server answered, then one sent after.
    const older = reconcileCoachCalendar(
      storage,
      U,
      calendar([session()]),
      mark,
    );
    expect(older.sessions[0]!.cancelledAt).toBeTruthy();
    storage.cacheCoachCalendar(U, older);
    expect(reconcileCoachCalendar(storage, U, calendar([])).sessions).toEqual(
      [],
    );
  });

  /**
   * Drains with every write answered `status`, and the sent rows cleaned up
   * after it (the fake's `pruneCompletedMutations` keeps none).
   */
  const drain = async (status: number, body: () => unknown) => {
    await storage.initialize();
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (_url: string, init: { method: string }) => {
        // S1's edit fails for good; the rest get this answer.
        const bad = init.method === "PATCH" && status === 204;
        const code = bad ? 422 : status;
        return {
          ok: code < 300,
          status: code,
          text: async () => "{}",
          json: async () => body(),
        };
      },
    );
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    warn.mockRestore();
  };
  const weeks = () =>
    [21, 28, 30].map((d, i) =>
      session({ id: `S${i + 1}`, seriesId: "S", startsAt: at(d, 7) }),
    );
  /** The first thing to open the row afterwards is a write, not a read. */
  const openWithWrite = () => {
    rememberSessions(deps(), [session({ id: "other", startsAt: at(29, 9) })]);
    return storage
      .getCachedCoachCalendar(U)!
      .sessions.filter((s) => s.id !== "other");
  };

  it.each([
    [204, "this"],
    [204, "series"],
    [404, "this"],
    [404, "series"],
  ] as const)(
    "a cancel answered %s (%s) stays cancelled once its row is cleaned up",
    async (status, scope) => {
      const all = weeks();
      storage.cacheCoachCalendar(U, calendar(all));
      if (status === 204) {
        // Fails for good, and still reaches the cancelled session.
        queueEditSessionCommand(
          deps(),
          all[0]!,
          { notes: "x" },
          "series",
          null,
        );
        storage.markMutationDispatched(entries()[0]!.id);
      }
      const target = scope === "this" ? all[2]! : all[1]!;
      queueCancelSessionCommand(deps(), target, scope);
      const [cancel] = entries().filter((e) => e.method === "DELETE");
      await drain(status, () => ({}));
      expect(storage.getMutationById(cancel!.id)).toBeNull();
      expect(entries()).toHaveLength(status === 204 ? 1 : 0);
      const gone = openWithWrite().filter((s) => s.cancelledAt);
      expect(gone.map((s) => s.id)).toEqual(
        scope === "this" ? ["S3"] : ["S2", "S3"],
      );
    },
  );

  it.each(["this", "series"] as const)(
    "an edit (%s) stays once its row is cleaned up, its answer read or not",
    async (scope) => {
      for (const readable of [true, false]) {
        storage.clearAll();
        const all = weeks();
        storage.cacheCoachCalendar(U, calendar(all));
        queueEditSessionCommand(deps(), all[1]!, { notes: "x" }, scope, null);
        // Folded into the same row.
        queueEditSessionCommand(
          deps(),
          all[1]!,
          { location: "Gym" },
          scope,
          null,
        );
        expect(entries()).toHaveLength(1);
        const series = (scope === "this" ? [all[1]!] : all.slice(1)).map(
          (s) => ({ ...s, notes: "x", location: "Gym", revision: 2 }),
        );
        await drain(200, () => {
          if (!readable) throw new Error("bad json");
          return { data: series[0], series };
        });
        expect(entries()).toHaveLength(0);
        const cached = storage.getCachedCoachCalendar(U)!;
        expect(cached.queued).toBeUndefined();
        expect(cached.originals).toBeUndefined();
        expect(openWithWrite().map((s) => `${s.notes}:${s.location}`)).toEqual([
          "null:Studio A",
          "x:Gym",
          scope === "this" ? "null:Studio A" : "x:Gym",
        ]);
      }
    },
  );

  it("a booking stays once its row is cleaned up", async () => {
    storage.cacheCoachCalendar(U, calendar());
    queueCreateSessionCommand(
      deps(),
      { kind: "video", startsAt: at(29, 7), durationMin: 30 },
      { idempotencyKey: "k", names: {}, workoutName: null },
    );
    const server = session({ id: "srv", startsAt: at(29, 7) });
    await drain(201, () => ({ data: server, series: [server] }));
    expect(openWithWrite().map((s) => s.id)).toContain("srv");
    expect(openWithWrite().some((s) => s.id.startsWith("local-"))).toBe(false);
  });

  it("a cancel that replaced an edit leaves nothing of it behind", async () => {
    const all = weeks();
    storage.cacheCoachCalendar(U, calendar(all));
    queueEditSessionCommand(deps(), all[1]!, { notes: "x" }, "this", null);
    queueCancelSessionCommand(deps(), all[1]!, "this");
    expect(entries().map((e) => e.method)).toEqual(["DELETE"]);
    await drain(204, () => ({}));
    const [, s2] = openWithWrite();
    expect(s2).toMatchObject({ id: "S2", notes: all[1]!.notes });
    expect(s2!.cancelledAt).toBeTruthy();
  });

  it("the app closed before the answer: sent again, a cancel ends the same", async () => {
    const all = weeks();
    storage.cacheCoachCalendar(U, calendar(all));
    queueCancelSessionCommand(deps(), all[1]!, "series");
    // The server took it; the row goes back to pending on the next start.
    storage.markMutationDispatched(entries()[0]!.id);
    await drain(404, () => ({}));
    expect(entries()).toHaveLength(0);
    expect(openWithWrite().map((s) => !!s.cancelledAt)).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("with no cached row, an answer is dropped and the next read stands", async () => {
    const all = weeks();
    queueCancelSessionCommand(deps(), all[2]!, "this");
    await drain(204, () => ({}));
    expect(entries()).toHaveLength(0);
    expect(storage.getCachedCoachCalendar(U)).toBeNull();
    const read = calendar(all.slice(0, 2));
    expect(reconcileCoachCalendar(storage, U, read)).toEqual(read);
  });

  it("keeps going when the create's answer can't be read", async () => {
    await storage.initialize();
    (globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
      ok: true,
      status: 201,
      text: async () => "",
      json: async () => {
        throw new Error("bad json");
      },
    }));
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    queueCreateSessionCommand(
      deps(),
      { kind: "in_person", startsAt: at(29, 7), durationMin: 60 },
      { idempotencyKey: "k", names: {}, workoutName: null },
    );
    const r = await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(r.succeeded).toBe(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("uses the real clock when none is given", () => {
    storage.cacheCoachCalendar(U, calendar());
    rememberCancelled({ storage, userId: U }, session(), "this");
    expect(storage.getCachedCoachCalendar(U)!.sessions[0]!.cancelledAt).toEqual(
      expect.any(String),
    );
  });
});

describe("queued writes stay in order with online ones", () => {
  const reply = (status: number, json: unknown) => ({
    ok: status < 300,
    status,
    text: async () => JSON.stringify(json),
    json: async () => json,
  });

  it("a timed-out edit the server took doesn't 409 against itself or drop later edits", async () => {
    await storage.initialize();
    const s = session({ revision: 3 });
    storage.cacheCoachCalendar(U, calendar([s]));
    // The online PATCH timed out after the server committed it (3 → 4).
    queueEditSessionCommand(
      deps(),
      s,
      { notes: "a", expectedRevision: 3 },
      "this",
      null,
      { maybeSent: true },
    );
    // The coach edits again, offline.
    queueEditSessionCommand(deps(), s, { location: "Studio B" }, "this", null);
    expect(entries()).toHaveLength(2);
    const sent: Record<string, unknown>[] = [];
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (_url: string, init: { body: string }) => {
        const b = JSON.parse(init.body) as Record<string, unknown>;
        sent.push(b);
        if (b.expectedRevision === 3) {
          return reply(409, {
            code: "revision_conflict",
            current: session({ notes: "a", revision: 4 }),
          });
        }
        const data = session({
          notes: "a",
          location: "Studio B",
          revision: 5,
        });
        return reply(200, { data, series: [data] });
      },
    );
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(sent.map((b) => b.expectedRevision)).toEqual([3, 4]);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.conflict).toBeUndefined();
    expect(cache.sessions[0]).toMatchObject({
      notes: "a",
      location: "Studio B",
      revision: 5,
    });
  });

  it("counts a 409 as this phone's own edit only when the server's copy is it", () => {
    const own = (
      payload: Record<string, unknown>,
      current: CoachSession,
      sentBefore = true,
    ) => {
      storage = new InMemoryStorageAdapter();
      storage.cacheCoachCalendar(U, calendar());
      storage.enqueueMutation({
        entityType: COACH_SESSION_ENTITY,
        entityId: `${U}:s1`,
        operation: "update",
        payload: { ...payload, expectedRevision: 1 },
        endpoint: sessionEndpoint("s1", "this"),
        method: "PATCH",
      });
      // An earlier send got no answer.
      if (sentBefore) storage.markMutationDispatched(entries()[0]!.id);
      const [e] = entries();
      applyCoachSessionRefusal(
        storage,
        e!,
        409,
        JSON.stringify({ code: "revision_conflict", current }),
      );
      return storage.getCachedCoachCalendar(U)!.conflict !== true;
    };
    const full = {
      kind: "video",
      startsAt: at(29, 7),
      durationMin: 45,
      location: null,
      videoUrl: "https://v",
      notes: "n",
      reminderMinutes: null,
      workoutId: "w1",
      clientIds: ["c-b", "c-a"],
    };
    const theirs = session({
      kind: "video",
      startsAt: at(29, 7),
      durationMin: 45,
      location: null,
      videoUrl: "https://v",
      notes: "n",
      reminderMinutes: null,
      workout: { id: "w1", name: "W" },
      attendees: [
        { ...session().attendees[0]!, clientId: "c-a" },
        { ...session().attendees[0]!, clientId: "c-b" },
      ],
      revision: 2,
    });
    expect(own(full, theirs)).toBe(true);
    expect(entries()).toHaveLength(0);
    // Never sent before: the same copy is another device's change.
    expect(own(full, theirs, false)).toBe(false);
    // Someone else changed it too, or changed it differently.
    expect(own(full, { ...theirs, revision: 3 })).toBe(false);
    expect(own({ notes: "mine" }, theirs)).toBe(false);
    expect(own({ clientIds: "c-a" }, theirs)).toBe(false);
    expect(own({ startsAt: 5 }, theirs)).toBe(false);
    expect(own({ surprise: 1 }, theirs)).toBe(false);
    expect(own({ notes: "n" }, { ...theirs, cancelledAt: at(28, 1) })).toBe(
      false,
    );
    expect(own({ workoutId: null }, { ...theirs, workout: null })).toBe(true);
  });

  it("knows which writes overlap one still queued", () => {
    const a = session({ id: "a", seriesId: "S", startsAt: at(21, 7) });
    const b = session({ id: "b", seriesId: "S", startsAt: at(28, 7) });
    const c = session({ id: "c", startsAt: at(29, 7) });
    expect(hasQueuedWrites(storage, U, a, "this")).toBe(false);
    storage.cacheCoachCalendar(U, calendar([a, b, c]));
    queueEditSessionCommand(deps(), b, { notes: "x" }, "this", null);
    expect(hasQueuedWrites(storage, U, b, "this")).toBe(true);
    expect(hasQueuedWrites(storage, U, a, "this")).toBe(false);
    // "This and later" from a reaches b.
    expect(hasQueuedWrites(storage, U, a, "series")).toBe(true);
    expect(hasQueuedWrites(storage, U, c, "series")).toBe(false);
    // A queued "this and later" edit of a covers b.
    storage = new InMemoryStorageAdapter();
    storage.cacheCoachCalendar(U, calendar([a, b, c]));
    queueEditSessionCommand(deps(), a, { notes: "y" }, "series", null);
    expect(hasQueuedWrites(storage, U, b, "this")).toBe(true);
    expect(hasQueuedWrites(storage, U, c, "this")).toBe(false);
    // Without a cached calendar only the row's own session counts.
    storage = new InMemoryStorageAdapter();
    queueEditSessionCommand(deps(), a, { notes: "y" }, "series", null);
    expect(hasQueuedWrites(storage, U, a, "this")).toBe(true);
    expect(hasQueuedWrites(storage, U, b, "series")).toBe(false);
  });

  it("a read keeps the later occurrences a queued 'this and later' write changed", () => {
    const a = session({ id: "a", seriesId: "S", startsAt: at(21, 7) });
    const b = session({ id: "b", seriesId: "S", startsAt: at(28, 7) });
    const c = session({ id: "c", seriesId: "S", startsAt: at(14, 7) });
    storage.cacheCoachCalendar(U, calendar([c, a, b]));
    queueCancelSessionCommand(deps(), a, "series");
    const server = calendar([c, a, b]);
    let out = reconcileCoachCalendar(storage, U, server);
    const cancelled = (id: string) =>
      out.sessions.find((s) => s.id === id)!.cancelledAt !== null;
    expect([cancelled("a"), cancelled("b"), cancelled("c")]).toEqual([
      true,
      true,
      false,
    ]);

    storage = new InMemoryStorageAdapter();
    storage.cacheCoachCalendar(U, calendar([c, a, b]));
    queueEditSessionCommand(deps(), a, { notes: "later" }, "series", null);
    // A queued "this and later" edit of a session the phone doesn't hold.
    queueEditSessionCommand(
      deps(),
      session({ id: "z", seriesId: "S" }),
      { notes: "x" },
      "series",
      null,
    );
    out = reconcileCoachCalendar(storage, U, server);
    expect(out.sessions.map((s) => `${s.id}:${s.notes}`)).toEqual([
      "c:null",
      "a:later",
      "b:later",
    ]);
  });

  it("a timed-out 'this and later' edit the server took moves the later occurrences on too", async () => {
    await storage.initialize();
    const a = session({
      id: "a",
      seriesId: "S",
      startsAt: at(21, 7),
      revision: 3,
    });
    const b = session({
      id: "b",
      seriesId: "S",
      startsAt: at(28, 7),
      revision: 2,
    });
    const c = session({
      id: "c",
      seriesId: "S",
      startsAt: at(29, 7),
      revision: 5,
      cancelledAt: at(20, 1),
    });
    const d = session({
      id: "d",
      seriesId: "S",
      startsAt: at(30, 7),
      revision: 7,
    });
    storage.cacheCoachCalendar(U, calendar([a, b, c, d]));
    // The series PATCH timed out after the server committed it: a 3 → 4,
    // b 2 → 3, d 7 → 8 (c is cancelled, so the server leaves it).
    queueEditSessionCommand(
      deps(),
      a,
      { notes: "a", expectedRevision: 3 },
      "series",
      null,
      { maybeSent: true },
    );
    // The coach then edits b on its own.
    queueEditSessionCommand(deps(), b, { location: "Studio B" }, "this", null);
    const sent: string[] = [];
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (url: string, init: { body: string }) => {
        const rev = (JSON.parse(init.body) as { expectedRevision: number })
          .expectedRevision;
        sent.push(`${url.split("/").at(-1)} r${rev}`);
        if (url.includes("/a?")) {
          return reply(409, {
            code: "revision_conflict",
            current: { ...a, notes: "a", revision: 4 },
          });
        }
        if (rev !== 3) {
          return reply(409, {
            code: "revision_conflict",
            current: { ...b, notes: "a", revision: 3 },
          });
        }
        const data = { ...b, notes: "a", location: "Studio B", revision: 4 };
        return reply(200, { data, series: [data] });
      },
    );
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(sent).toEqual(["a?scope=series r3", "b?scope=this r3"]);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.conflict).toBeUndefined();
    expect(
      cache.sessions.map((s) => `${s.id}:r${s.revision}:${s.location}`),
    ).toEqual([
      "a:r4:Studio A",
      "b:r4:Studio B",
      "c:r5:Studio A",
      "d:r8:Studio A",
    ]);
  });

  it("moves only the occurrences it held before the timed-out series edit, from those revisions", async () => {
    await storage.initialize();
    const a = session({
      id: "a",
      seriesId: "S",
      startsAt: at(21, 7),
      revision: 3,
    });
    const b = session({
      id: "b",
      seriesId: "S",
      startsAt: at(28, 7),
      revision: 2,
    });
    storage.cacheCoachCalendar(U, calendar([a, b]));
    queueEditSessionCommand(
      deps(),
      a,
      { notes: "a", expectedRevision: 3 },
      "series",
      null,
      { maybeSent: true },
    );
    // The replay fails into backoff; meanwhile the coach moves on a week and
    // a read brings in f, already edited on the server (5 → 6).
    const f = session({
      id: "f",
      seriesId: "S",
      startsAt: at(30, 7),
      notes: "a",
      revision: 6,
    });
    storage.cacheCoachCalendar(
      U,
      reconcileCoachCalendar(
        storage,
        U,
        calendar([{ ...a, notes: "a", revision: 4 }, b, f]),
      ),
    );
    queueEditSessionCommand(deps(), f, { location: "Studio F" }, "this", null);
    const sent: string[] = [];
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (url: string, init: { body: string }) => {
        const rev = (JSON.parse(init.body) as { expectedRevision: number })
          .expectedRevision;
        sent.push(`${url.split("/").at(-1)} r${rev}`);
        if (url.includes("/a?")) {
          return reply(409, {
            code: "revision_conflict",
            current: { ...a, notes: "a", revision: 4 },
          });
        }
        if (rev !== 6) {
          return reply(409, {
            code: "revision_conflict",
            current: { ...f, revision: 6 },
          });
        }
        const data = { ...f, location: "Studio F", revision: 7 };
        return reply(200, { data, series: [data] });
      },
    );
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(sent).toEqual(["a?scope=series r3", "f?scope=this r6"]);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.conflict).toBeUndefined();
    expect(cache.sessions.map((s) => `${s.id}:r${s.revision}`)).toEqual([
      "a:r4",
      "b:r3",
      "f:r7",
    ]);
    // The note of what it held goes once the row is settled.
    expect(cache.seriesBases).toEqual({});
  });

  /** A server for a, b and f: a series PATCH of a may already be in. */
  function seriesServer(opts: {
    sent: string[];
    revs: Record<string, number>;
    dropFirst?: string;
  }) {
    let dropped = false;
    return jest.fn(async (url: string, init: { body: string }) => {
      const id = url.split("/").at(-1)!.split("?")[0]!;
      const b = JSON.parse(init.body) as Record<string, unknown>;
      opts.sent.push(`${id} r${String(b.expectedRevision)}`);
      const committed = opts.revs[id]! + 1;
      const copy = session({ id, seriesId: "S", revision: committed });
      if (b.expectedRevision === opts.revs[id]) {
        opts.revs[id] = committed;
        if (id === "a") opts.revs.b! += 1;
        if (opts.dropFirst === id && !dropped) {
          dropped = true;
          throw new TypeError("Network request failed");
        }
        const data = { ...copy, ...b };
        return reply(200, { data, series: [data] });
      }
      return reply(409, {
        code: "revision_conflict",
        current: { ...copy, ...b, revision: opts.revs[id] },
      });
    });
  }

  it("a series edit the drain sent with no answer moves the later occurrences on when it replays", async () => {
    await storage.initialize();
    const a = session({
      id: "a",
      seriesId: "S",
      startsAt: at(21, 7),
      revision: 3,
    });
    const b = session({
      id: "b",
      seriesId: "S",
      startsAt: at(28, 7),
      revision: 2,
    });
    storage.cacheCoachCalendar(U, calendar([a, b]));
    // Offline: a "this and later" edit of a, queued the ordinary way.
    queueEditSessionCommand(deps(), a, { notes: "n" }, "series", null);
    const sent: string[] = [];
    const revs = { a: 3, b: 2 };
    (globalThis as Record<string, unknown>).fetch = seriesServer({
      sent,
      revs,
      dropFirst: "a",
    });
    // The drain sends it, the server commits, the answer is lost.
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(revs).toEqual({ a: 4, b: 3 });
    // Still offline, the coach edits b on its own.
    queueEditSessionCommand(deps(), b, { location: "Studio B" }, "this", null);
    const later = Date.now() + 60 * 60 * 1000;
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
      {
        now: () => later,
      },
    );
    expect(sent).toEqual(["a r3", "a r3", "b r3"]);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.conflict).toBeUndefined();
    expect(cache.sessions.map((s) => `${s.id}:r${s.revision}`)).toEqual([
      "a:r4",
      "b:r4",
    ]);
  });

  it("an earlier edit that syncs moves the noted revisions of a later series edit on", async () => {
    await storage.initialize();
    const a = session({
      id: "a",
      seriesId: "S",
      startsAt: at(21, 7),
      revision: 3,
    });
    const b = session({
      id: "b",
      seriesId: "S",
      startsAt: at(28, 7),
      revision: 2,
    });
    storage.cacheCoachCalendar(U, calendar([a, b]));
    queueEditSessionCommand(deps(), b, { location: "Studio B" }, "this", null);
    queueEditSessionCommand(deps(), a, { notes: "n" }, "series", null);
    const sent: string[] = [];
    const revs = { a: 3, b: 2 };
    (globalThis as Record<string, unknown>).fetch = seriesServer({
      sent,
      revs,
      dropFirst: "a",
    });
    // b's edit syncs (2 → 3); a's series edit commits (b 3 → 4) unanswered.
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(revs).toEqual({ a: 4, b: 4 });
    queueEditSessionCommand(
      deps(),
      { ...b, revision: 3 },
      { videoUrl: "https://v" },
      "this",
      null,
    );
    const later = Date.now() + 60 * 60 * 1000;
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
      {
        now: () => later,
      },
    );
    expect(sent).toEqual(["b r2", "a r3", "a r3", "b r4"]);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    expect(storage.getCachedCoachCalendar(U)!.conflict).toBeUndefined();
  });

  it("a read before a series edit is sent notes the occurrences it brings in", () => {
    const a = session({
      id: "a",
      seriesId: "S",
      startsAt: at(21, 7),
      revision: 3,
    });
    storage.cacheCoachCalendar(U, calendar([a]));
    queueEditSessionCommand(deps(), a, { notes: "n" }, "series", null);
    const f = session({
      id: "f",
      seriesId: "S",
      startsAt: at(30, 7),
      revision: 5,
    });
    const g = session({ id: "g", seriesId: "T", startsAt: at(30, 9) });
    const out = reconcileCoachCalendar(storage, U, calendar([a, f, g]));
    const [row] = entries();
    expect(out.seriesBases).toEqual({ [String(row!.id)]: { f: 5 } });
    // Once sent, a read can't tell whether the server already has it.
    storage.markMutationDispatched(row!.id);
    storage.cacheCoachCalendar(U, { ...out, seriesBases: {} });
    expect(
      reconcileCoachCalendar(storage, U, calendar([a, f])).seriesBases,
    ).toEqual({});
  });

  it("a 409 on a row's first send is a real conflict, even when the server's copy matches", async () => {
    await storage.initialize();
    const a = session({
      id: "a",
      seriesId: "S",
      startsAt: at(21, 7),
      revision: 3,
    });
    const b = session({
      id: "b",
      seriesId: "S",
      startsAt: at(28, 7),
      revision: 2,
    });
    storage.cacheCoachCalendar(U, calendar([a, b]));
    queueEditSessionCommand(deps(), a, { notes: "n" }, "series", null);
    // Another device made the same change first: this phone never sent it.
    (globalThis as Record<string, unknown>).fetch = jest.fn(async () =>
      reply(409, {
        code: "revision_conflict",
        current: { ...a, notes: "n", revision: 4 },
      }),
    );
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const cache = storage.getCachedCoachCalendar(U)!;
    expect(cache.conflict).toBe(true);
    // b wasn't moved on by a guess.
    expect(cache.sessions.map((s) => `${s.id}:r${s.revision}`)).toEqual([
      "a:r4",
      "b:r2",
    ]);
    expect(cache.seriesBases).toEqual({});
  });
});

import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import type {
  CoachCalendarRange,
  CoachSession,
} from "@/domain/models/coachCalendar";
import {
  addDays,
  cachedRange,
  sameDay,
  startOfDay,
} from "@/domain/services/coachCalendar.service";
import {
  formDue,
  session,
} from "@/domain/services/__tests__/coachCalendarFixtures";
import {
  COACH_SESSION_ENTITY,
  applyCoachSessionRefusal,
  applyCoachSessionSyncSuccess,
  calendarReadMark,
  readCoachCalendar,
  queueCancelSessionCommand,
  queueCreateSessionCommand,
  queueEditSessionCommand,
  reconcileAroundToday,
  reconcileCoachCalendar,
  rememberCancelled,
  rememberSessions,
} from "../coachCalendar.command";

/**
 * PER-247: every write to the coach's cached calendar, with the session in
 * the weeks around today, in the weeks browsed, or in both; then either
 * screen's read lands. Asserts what each day shows, not how it is stored.
 *
 * Around today: 12 Oct to 16 Nov. Browsed: 9 Nov to 14 Dec. A weekly series
 * runs every Wednesday from 28 Oct to 2 Dec.
 */
const U = "coach-1";
const on = (m: number, d: number, h = 0) => new Date(2026, m - 1, d, h);
/** When the reads were taken, and when the phone's writes happened. */
const READ = on(10, 27, 9);
const WROTE = on(10, 27, 10);
const NEAR = { from: on(10, 12), to: on(11, 16) };
const FAR = { from: on(11, 9), to: on(12, 14) };
const WEEKS = [
  on(10, 28, 7),
  on(11, 4, 7),
  on(11, 11, 7),
  on(11, 18, 7),
  on(11, 25, 7),
  on(12, 2, 7),
];
const weekly = (over: Partial<CoachSession> = {}) =>
  WEEKS.map((d, i) =>
    session({
      id: `w${i}`,
      seriesId: "S",
      startsAt: d.toISOString(),
      endsAt: new Date(d.getTime() + 3_600_000).toISOString(),
      ...over,
    }),
  );
const range = (
  r: { from: Date; to: Date },
  sessions: CoachSession[],
  asOf = READ,
): CoachCalendarRange => ({
  from: r.from.toISOString(),
  to: r.to.toISOString(),
  sessions: sessions.filter(
    (s) => new Date(s.startsAt) >= r.from && new Date(s.startsAt) < r.to,
  ),
  formsDue: [],
  asOf: asOf.toISOString(),
});

let storage: InMemoryStorageAdapter;
/** When the reads were sent: before any write a test makes. */
let mark = 0;
const deps = () => ({ storage, userId: U, now: () => WROTE });
const readNear = (all: CoachSession[], asOf?: Date) =>
  storage.cacheCoachCalendar(
    U,
    reconcileAroundToday(storage, U, range(NEAR, all, asOf), mark),
  );
const readFar = (all: CoachSession[], asOf?: Date) =>
  storage.cacheCoachCalendar(
    U,
    reconcileCoachCalendar(storage, U, range(FAR, all, asOf), mark),
  );
/** What a day shows, wherever the phone keeps it. */
const day = (d: Date) => {
  const from = startOfDay(d);
  return (
    cachedRange(
      storage.getCachedCoachCalendar(U),
      from,
      addDays(from, 1),
    )?.sessions.filter(
      (s) => !s.cancelledAt && sameDay(new Date(s.startsAt), d),
    ) ?? null
  );
};
const shown = (pick: (s: CoachSession) => unknown = (s) => s.id) =>
  WEEKS.map((d) => day(d)!.map(pick).join() || "-");

beforeEach(() => {
  storage = new InMemoryStorageAdapter();
  mark = calendarReadMark();
  readNear(weekly());
  readFar(weekly());
});

const TARGETS = [
  ["only around today", 0],
  ["in both", 2],
  ["only browsed", 4],
] as const;
const READS = [
  ["no read", () => {}],
  ["Today's read", (all: CoachSession[]) => readNear(all)],
  ["Calendar's read", (all: CoachSession[]) => readFar(all)],
  [
    "both reads",
    (all: CoachSession[]) => {
      readNear(all);
      readFar(all);
    },
  ],
] as const;
const CASES = TARGETS.flatMap(([where, i]) =>
  READS.map(([then, land]) => ({ where, i, then, land })),
);

describe.each(CASES)("target $where, then $then", ({ i, land }) => {
  const target = () => weekly()[i]!;
  const from = <T, U2>(yes: T, no: (k: number) => U2) =>
    WEEKS.map((_, k) => (k >= i ? yes : no(k)));
  const only = <T, U2>(yes: T, no: (k: number) => U2) =>
    WEEKS.map((_, k) => (k === i ? yes : no(k)));
  const id = (k: number) => `w${k}`;
  // The server hasn't seen a queued write: reads bring the old sessions.
  const before = () => land(weekly());

  it("queued edit of one", () => {
    queueEditSessionCommand(deps(), target(), { notes: "x" }, "this", null);
    before();
    expect(shown((s) => s.notes ?? s.id)).toEqual(only("x", id));
  });

  it("queued edit of this and later", () => {
    queueEditSessionCommand(deps(), target(), { notes: "x" }, "series", null);
    before();
    expect(shown((s) => s.notes ?? s.id)).toEqual(from("x", id));
  });

  it("queued cancel of one", () => {
    queueCancelSessionCommand(deps(), target(), "this");
    before();
    expect(shown()).toEqual(only("-", id));
  });

  it("queued cancel of this and later", () => {
    queueCancelSessionCommand(deps(), target(), "series");
    before();
    expect(shown()).toEqual(from("-", id));
  });

  it("answered cancel of one, and of this and later", () => {
    rememberCancelled(deps(), target(), "this");
    before();
    expect(shown()).toEqual(only("-", id));
    rememberCancelled(deps(), target(), "series");
    before();
    // `target` is cancelled already; the later ones follow.
    expect(shown()).toEqual(from("-", id));
  });

  it("answered edit of this and later", () => {
    const at = WROTE.toISOString();
    rememberSessions(
      deps(),
      weekly({ notes: "x", revision: 2, updatedAt: at }).slice(i),
    );
    before();
    expect(shown((s) => s.notes ?? s.id)).toEqual(from("x", id));
  });

  it("an edit that moves it to another day, in the other weeks or neither", () => {
    // 28 Oct → 1 Dec, 11 Nov → 21 Oct, 25 Nov → 22 Oct.
    const to = [on(12, 1, 7), null, on(10, 21, 7), null, on(10, 22, 7)][i]!;
    queueEditSessionCommand(
      deps(),
      target(),
      { startsAt: to.toISOString() },
      "this",
      null,
    );
    before();
    expect(shown()).toEqual(only("-", id));
    expect(day(to)!.map((s) => s.id)).toEqual([`w${i}`]);
  });

  it("a booking, one or weekly, shows on its days only", () => {
    const start = addDays(WEEKS[i]!, 1);
    const booked = queueCreateSessionCommand(
      deps(),
      {
        kind: "video",
        startsAt: start.toISOString(),
        durationMin: 30,
        repeat: { frequency: "weekly", count: 3 },
      },
      { idempotencyKey: "k", names: {}, workoutName: null },
    );
    before();
    for (const s of booked) {
      const got = day(new Date(s.startsAt));
      // A week neither range holds isn't shown at all.
      if (got) expect(got.map((x) => x.id)).toEqual([s.id]);
    }
    expect(shown()).toEqual(WEEKS.map((_, k) => id(k)));
  });

  it("a client's answer in a read", () => {
    const attendees = [
      { ...session().attendees[0]!, status: "declined" as const },
    ];
    const all = weekly().map((s, k) => (k === i ? { ...s, attendees } : s));
    readNear(all);
    readFar(all);
    land(all);
    expect(shown((s) => s.attendees[0]!.status)).toEqual(
      only("declined", () => "accepted"),
    );
  });

  it.each(["this", "series"] as const)(
    "a refused edit (%s) goes back everywhere",
    (scope) => {
      queueEditSessionCommand(deps(), target(), { notes: "x" }, scope, null);
      const [entry] = storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === COACH_SESSION_ENTITY);
      const theirs = { ...target(), notes: "theirs", revision: 5 };
      expect(
        applyCoachSessionRefusal(
          storage,
          entry!,
          409,
          JSON.stringify({ code: "revision_conflict", current: theirs }),
        ),
      ).toBe(true);
      land(weekly().map((s, k) => (k === i ? theirs : s)));
      expect(shown((s) => s.notes ?? s.id)).toEqual(only("theirs", id));
    },
  );

  it.each(["this", "series"] as const)(
    "a refused cancel (%s) goes back everywhere",
    (scope) => {
      queueCancelSessionCommand(deps(), target(), scope);
      const [entry] = storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === COACH_SESSION_ENTITY);
      applyCoachSessionRefusal(
        storage,
        entry!,
        409,
        JSON.stringify({ code: "revision_conflict", current: target() }),
      );
      land(weekly());
      expect(shown()).toEqual(WEEKS.map((_, k) => id(k)));
    },
  );
});

const rows = () =>
  storage
    .getUncompletedMutations()
    .filter((e) => e.entityType === COACH_SESSION_ENTITY);
const refuse = (row: number, current: CoachSession) =>
  applyCoachSessionRefusal(
    storage,
    rows()[row]!,
    409,
    JSON.stringify({ code: "revision_conflict", current }),
  );
/** Answered with no copies (a cancel, or a lost answer), then cleaned up. */
const synced = (row: SyncQueueEntry) => {
  applyCoachSessionSyncSuccess(storage, row, null);
  storage.markMutationCompleted(row.id);
  storage.pruneCompletedMutations();
};
const cache = () => storage.getCachedCoachCalendar(U)!;
const notes = () => shown((s) => s.notes ?? s.id);
const all = weekly;

describe("the two spans", () => {
  /** Weeks past the gap: 28 Dec to 1 Feb. */
  const JAN = { from: on(12, 28), to: new Date(2027, 1, 1) };
  const readJan = (sessions: CoachSession[] = []) =>
    storage.cacheCoachCalendar(
      U,
      reconcileCoachCalendar(storage, U, range(JAN, sessions), mark),
    );

  it("a gap between them isn't loaded, never an empty day", () => {
    readJan();
    expect(day(on(11, 15))).toEqual([]);
    expect(day(on(11, 18))).toBeNull();
    expect(day(on(12, 27))).toBeNull();
    expect(day(on(12, 28))).toEqual([]);
    expect(day(on(11, 4))!.map((s) => s.id)).toEqual(["w1"]);
    // What neither covers has gone from the row too.
    expect(cache().sessions.map((s) => s.id)).toEqual(["w0", "w1", "w2"]);
  });

  it("a queued write in the gap is still there when its week is read again", () => {
    queueCancelSessionCommand(deps(), all()[4]!, "this");
    queueEditSessionCommand(deps(), all()[3]!, { notes: "x" }, "this", null);
    const [booked] = queueCreateSessionCommand(
      deps(),
      {
        kind: "video",
        startsAt: on(11, 26, 7).toISOString(),
        durationMin: 30,
      },
      { idempotencyKey: "k", names: {}, workoutName: null },
    );
    readJan();
    readFar(all());
    expect(day(on(11, 18))![0]!.notes).toBe("x");
    expect(day(on(11, 25))).toEqual([]);
    expect(day(on(11, 26))!.map((s) => s.id)).toEqual([booked!.id]);
  });

  it("moving either leaves what the other covers", () => {
    readFar([]);
    // 11 Nov is in both, and the newest read says it has gone.
    expect(day(on(11, 4))).toHaveLength(1);
    expect(day(on(11, 11))).toEqual([]);
    readFar(all());
    // Today's weeks move on a week, to 19 Oct – 23 Nov.
    const next = { from: on(10, 19), to: on(11, 23) };
    storage.cacheCoachCalendar(
      U,
      reconcileAroundToday(storage, U, range(next, all()), mark),
    );
    expect(day(on(10, 13))).toBeNull();
    expect(shown()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
  });

  it("weeks around today that have passed give way to those just browsed", () => {
    // Five weeks later the calendar shows this week, then leaves it.
    readFar(all(), on(12, 1));
    readJan();
    storage.cacheCoachCalendar(
      U,
      reconcileCoachCalendar(storage, U, range(JAN, [], on(12, 1)), mark),
    );
    expect(cache().today).toBeUndefined();
    readFar(all(), on(12, 1));
    storage.cacheCoachCalendar(
      U,
      reconcileCoachCalendar(storage, U, range(JAN, [], on(12, 1)), mark),
    );
    expect(day(on(12, 2))!.map((s) => s.id)).toEqual(["w5"]);
  });

  it("forms follow the same rules", () => {
    const due = (id: string, d: Date) =>
      formDue({ requestId: id, dueAt: d.toISOString() });
    const land = (
      which: typeof reconcileCoachCalendar,
      r: typeof NEAR,
      formsDue: ReturnType<typeof due>[],
    ) =>
      storage.cacheCoachCalendar(
        U,
        which(storage, U, { ...range(r, []), formsDue }, mark),
      );
    const forms = () => cache().formsDue.map((f) => f.requestId);
    land(reconcileAroundToday, NEAR, [
      due("oct", on(10, 28)),
      due("both", on(11, 11)),
    ]);
    land(reconcileCoachCalendar, FAR, [due("dec", on(12, 2))]);
    // "both" was answered: the newer read of 11 Nov no longer has it.
    expect(forms()).toEqual(["oct", "dec"]);
    // Moved from one span's dates to the other's.
    land(reconcileAroundToday, NEAR, [due("dec", on(10, 30))]);
    expect(forms()).toEqual(["dec"]);
    land(reconcileCoachCalendar, FAR, [due("nov", on(11, 25))]);
    land(reconcileCoachCalendar, JAN, []);
    expect(forms()).toEqual(["dec"]);
  });

  it("signing out clears all of it", () => {
    queueEditSessionCommand(deps(), all()[0]!, { notes: "x" }, "series", null);
    storage.clearAll();
    expect(storage.getCachedCoachCalendar(U)).toBeNull();
    readNear(all());
    expect(day(on(10, 28))![0]!.notes).toBeNull();
  });
});

describe("a write answered while a read is on its way", () => {
  const landed = () => {
    readNear(all());
    readFar(all());
  };

  it("queued before the read, answered before it lands", () => {
    queueEditSessionCommand(deps(), all()[1]!, { notes: "x" }, "series", null);
    queueCancelSessionCommand(deps(), all()[0]!, "this");
    mark = calendarReadMark();
    const [edit, cancel] = rows();
    const series = weekly({ notes: "x", revision: 2 }).slice(1);
    applyCoachSessionSyncSuccess(storage, edit!, { data: series[0], series });
    storage.markMutationCompleted(edit!.id);
    synced(cancel!);
    landed();
    expect(notes()).toEqual(["-", "x", "x", "x", "x", "x"]);
    expect(cache().queued).toBeUndefined();
    expect(cache().originals).toBeUndefined();
    // The next reads have the last word.
    mark = calendarReadMark();
    landed();
    expect(notes()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
  });

  it("moved out of every week held, it doesn't come back on the old day", () => {
    const moved = {
      ...all()[0]!,
      startsAt: new Date(2027, 5, 1, 7).toISOString(),
      revision: 2,
    };
    rememberSessions(deps(), [moved]);
    const before = mark;
    // One read sent after the answer lands first, then the older one.
    mark = calendarReadMark();
    readNear(all().slice(1));
    readFar(all().slice(1));
    mark = before;
    landed();
    expect(shown()).toEqual(["-", "w1", "w2", "w3", "w4", "w5"]);
  });

  it.each(["online", "queued"])(
    "a series cancelled %s reaches weeks the read was still fetching",
    (how) => {
      storage.clearAll();
      readNear(all());
      if (how === "online") rememberCancelled(deps(), all()[1]!, "series");
      else {
        queueCancelSessionCommand(deps(), all()[1]!, "series");
        synced(rows()[0]!);
      }
      readFar(all());
      expect(shown()).toEqual(["w0", "-", "-", "-", "-", "-"]);
      // A read sent since has the last word.
      mark = calendarReadMark();
      landed();
      expect(shown()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
    },
  );

  it("a refused edit doesn't linger behind one whose answer was lost", () => {
    queueEditSessionCommand(deps(), all()[0]!, { notes: "a" }, "series", null);
    queueEditSessionCommand(deps(), all()[3]!, { notes: "b" }, "series", null);
    synced(rows()[0]!);
    refuse(0, { ...all()[3]!, notes: "theirs", revision: 4 });
    expect(notes()).toEqual(["a", "a", "a", "theirs", "a", "a"]);
  });

  it("another device's newer change still wins", () => {
    rememberSessions(deps(), [{ ...all()[0]!, notes: "x", revision: 2 }]);
    readNear(weekly({ notes: "theirs", revision: 3 }));
    expect(day(on(10, 28))![0]!.notes).toBe("theirs");
  });

  it("an answer that couldn't be read keeps what the phone shows", () => {
    queueEditSessionCommand(deps(), all()[2]!, { notes: "x" }, "series", null);
    queueEditSessionCommand(deps(), all()[4]!, { notes: "y" }, "this", null);
    synced(rows()[0]!);
    landed();
    expect(notes()).toEqual(["w0", "w1", "x", "x", "y", "x"]);
  });
});

describe("several queued writes", () => {
  it("refusing the first leaves the second, on the same series", () => {
    queueEditSessionCommand(
      deps(),
      all()[0]!,
      { notes: "first", location: "Gym" },
      "series",
      null,
    );
    queueEditSessionCommand(
      deps(),
      all()[2]!,
      { notes: "second" },
      "series",
      null,
    );
    queueCancelSessionCommand(deps(), all()[5]!, "this");
    refuse(0, { ...all()[0]!, notes: "theirs", revision: 4 });
    const want = ["theirs", "w1", "second", "second", "second", "-"];
    expect(notes()).toEqual(want);
    // And nothing of the first one's other fields stays.
    expect(cache().sessions.every((s) => s.location === "Studio A")).toBe(true);
    readNear([
      { ...all()[0]!, notes: "theirs", revision: 4 },
      ...all().slice(1),
    ]);
    readFar(all());
    expect(notes()).toEqual(want);
    expect(rows()).toHaveLength(2);
  });

  it("refusing the second leaves the first", () => {
    queueEditSessionCommand(deps(), all()[0]!, { notes: "a" }, "series", null);
    queueEditSessionCommand(deps(), all()[3]!, { notes: "b" }, "series", null);
    refuse(1, { ...all()[3]!, notes: "theirs", revision: 4 });
    expect(notes()).toEqual(["a", "a", "a", "a", "a", "a"]);
  });

  it("a refused move goes back to its day, and a later edit stays on it", () => {
    queueEditSessionCommand(
      deps(),
      all()[1]!,
      { startsAt: on(11, 5, 9).toISOString() },
      "series",
      null,
    );
    queueEditSessionCommand(deps(), all()[4]!, { notes: "b" }, "this", null);
    expect(day(on(11, 5))).toHaveLength(1);
    expect(day(on(11, 26))![0]!.notes).toBe("b");
    refuse(0, all()[1]!);
    expect(notes()).toEqual(["w0", "w1", "w2", "w3", "b", "w5"]);
    expect(day(on(11, 5))).toEqual([]);
  });

  it("an answered first edit keeps the second on top, with its name", () => {
    queueEditSessionCommand(deps(), all()[0]!, { notes: "a" }, "series", null);
    queueEditSessionCommand(
      deps(),
      all()[2]!,
      { workoutId: "w9" },
      "this",
      "Legs",
    );
    // Folded in: the name noted first is kept.
    queueEditSessionCommand(
      deps(),
      all()[2]!,
      { location: "Gym" },
      "this",
      null,
    );
    const series = weekly({ notes: "a", revision: 2 });
    const [first] = rows();
    applyCoachSessionSyncSuccess(storage, first!, { data: series[0], series });
    storage.markMutationCompleted(first!.id);
    mark = calendarReadMark();
    readNear(series);
    expect(notes()).toEqual(["a", "a", "a", "a", "a", "a"]);
    expect(day(on(11, 11))![0]).toMatchObject({
      workout: { id: "w9", name: "Legs" },
      location: "Gym",
      revision: 2,
    });
  });

  it("a move the server may already have isn't made twice", () => {
    queueEditSessionCommand(
      deps(),
      all()[1]!,
      { startsAt: on(11, 5, 7).toISOString() },
      "series",
      null,
      { maybeSent: true },
    );
    // The server had it: every later one is a day on, at a new revision.
    const moved = all().map((s, k) =>
      k === 0
        ? s
        : {
            ...s,
            startsAt: addDays(new Date(s.startsAt), 1).toISOString(),
            revision: 2,
          },
    );
    // Only the browsed weeks are read; the edited one isn't among them.
    readFar(moved);
    expect(day(on(11, 26))!.map((s) => s.id)).toEqual(["w4"]);
    expect(day(on(11, 27))).toEqual([]);
  });

  it("a cancel of a session that has gone stays cancelled; an edit goes", () => {
    queueCancelSessionCommand(deps(), all()[1]!, "series");
    queueEditSessionCommand(deps(), all()[0]!, { notes: "x" }, "this", null);
    applyCoachSessionRefusal(storage, rows()[0]!, 404, "");
    expect(notes()).toEqual(["x", "-", "-", "-", "-", "-"]);
    applyCoachSessionRefusal(storage, rows()[0]!, 404, "");
    expect(notes()).toEqual(["w0", "-", "-", "-", "-", "-"]);
    expect(cache().conflict).toBeUndefined();
  });

  it("a write discarded from the queue is undone at once", () => {
    queueEditSessionCommand(deps(), all()[0]!, { notes: "a" }, "series", null);
    queueEditSessionCommand(deps(), all()[2]!, { notes: "b" }, "this", null);
    storage.discardEntries([rows()[0]!.id]);
    // On screen before anything rewrites the row, and the row is untouched.
    const row = JSON.stringify(cache());
    expect(
      readCoachCalendar(storage, U)!.sessions.map((s) => s.notes ?? s.id),
    ).toEqual(["w0", "w1", "b", "w3", "w4", "w5"]);
    expect(JSON.stringify(cache())).toBe(row);
    readNear(all());
    expect(notes()).toEqual(["w0", "w1", "b", "w3", "w4", "w5"]);
  });

  describe.each(["this", "series"] as const)(
    "one that failed for good is discarded, another queued for %s",
    (scope) => {
      /** Edit A of w1 fails for good; B is queued over it; A is discarded. */
      const discardA = () => {
        queueEditSessionCommand(
          deps(),
          all()[1]!,
          { location: "Gym" },
          scope,
          null,
        );
        const a = rows()[0]!.id;
        storage.markMutationDispatched(a);
        queueEditSessionCommand(deps(), all()[1]!, { notes: "b" }, scope, null);
        expect(rows()).toHaveLength(2);
        storage.markMutationPermanentlyFailed(a, "HTTP 422");
        storage.discardEntries([a]);
      };
      const places = () => shown((s) => s.location ?? s.id);
      const reach = scope === "series" ? [1, 2, 3, 4, 5] : [1];

      // A 409 brings the server's copy of the session; a 404 brings nothing.
      it.each([409, 404])("a %s to the other undoes both", (status) => {
        discardA();
        if (status === 409) refuse(0, all()[1]!);
        else applyCoachSessionRefusal(storage, rows()[0]!, 404, "");
        expect(notes()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
        expect(new Set(places())).toEqual(new Set(["Studio A"]));
        expect(cache().originals).toBeUndefined();
      });

      it("accepting the other keeps only its change", () => {
        discardA();
        const series = weekly({ notes: "b", revision: 2 }).filter((_, k) =>
          reach.includes(k),
        );
        applyCoachSessionSyncSuccess(storage, rows()[0]!, {
          data: series[0],
          series,
        });
        expect(notes()).toEqual(
          all().map((s, k) => (reach.includes(k) ? "b" : s.id)),
        );
        expect(new Set(places())).toEqual(new Set(["Studio A"]));
      });

      it("the only write is undone at once", () => {
        queueEditSessionCommand(deps(), all()[1]!, { notes: "a" }, scope, null);
        storage.discardEntries([rows()[0]!.id]);
        storage.cacheCoachCalendar(U, readCoachCalendar(storage, U)!);
        expect(notes()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
        expect(cache().queued).toBeUndefined();
      });
    },
  );

  it("reads as stored while nothing has been discarded", () => {
    queueCancelSessionCommand(deps(), all()[1]!, "series");
    expect(readCoachCalendar(storage, U)).toEqual(cache());
    storage.clearAll();
    expect(readCoachCalendar(storage, U)).toBeNull();
  });

  it("a completed write the phone failed to save is still folded in", () => {
    queueCancelSessionCommand(deps(), all()[1]!, "series");
    storage.markMutationCompleted(rows()[0]!.id);
    rememberSessions(deps(), [{ ...all()[0]!, notes: "x", revision: 2 }]);
    expect(notes()).toEqual(["x", "-", "-", "-", "-", "-"]);
    expect(cache().queued).toBeUndefined();
  });

  it("a queued series cancel reaches weeks read after it", () => {
    storage.clearAll();
    readNear(all());
    queueCancelSessionCommand(deps(), all()[1]!, "series");
    readFar(all());
    expect(shown()).toEqual(["w0", "-", "-", "-", "-", "-"]);
  });
});

/** Rows and queue entries as the version on main writes them. */
describe("what an older version left", () => {
  /** Its cache holds the edit already applied, and no notes of it. */
  const older = (scope: "this" | "series", patch: object) => {
    queueEditSessionCommand(deps(), all()[2]!, patch, scope, null);
    const { today: _t, queued: _q, originals: _o, ...row } = cache();
    storage.cacheCoachCalendar(U, row);
  };

  it("a row without spans is the browsed weeks, then today's too", () => {
    storage.cacheCoachCalendar(U, range(NEAR, all()));
    expect(day(on(11, 4))).toHaveLength(1);
    expect(day(on(11, 18))).toBeNull();
    readFar(all());
    expect(shown()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
  });

  it("the unreleased two-list row reads as its browsed weeks only", () => {
    storage.cacheCoachCalendar(U, {
      ...range(FAR, all()),
      aroundToday: range(NEAR, all()),
    } as never);
    expect(day(on(11, 4))).toBeNull();
    expect(day(on(11, 18))).toHaveLength(1);
    readNear(all());
    expect(cache()).not.toHaveProperty("aroundToday");
    expect(day(on(11, 4))).toHaveLength(1);
  });

  it("its queued edit stays through reads, and later edits go on top", () => {
    older("series", { notes: "x", startsAt: on(11, 12, 7).toISOString() });
    // Folds into the old edit, then a new one of another session.
    queueEditSessionCommand(
      deps(),
      all()[2]!,
      { location: "Gym" },
      "series",
      null,
    );
    queueEditSessionCommand(deps(), all()[4]!, { notes: "y" }, "this", null);
    readNear(all());
    readFar(all());
    expect(notes()).toEqual(["w0", "w1", "-", "-", "-", "-"]);
    expect(
      [on(11, 12), on(11, 19), on(11, 26), on(12, 3)].map(
        (d) => day(d)![0]!.notes,
      ),
    ).toEqual(["x", "x", "y", "x"]);
    expect(day(on(11, 19))![0]!.location).toBe("Gym");
  });

  it("its refused edit takes the server's copy, and a read puts the rest back", () => {
    older("series", { notes: "x" });
    refuse(0, { ...all()[2]!, notes: "theirs", revision: 4 });
    expect(day(on(11, 11))![0]!.notes).toBe("theirs");
    mark = calendarReadMark();
    const server = [
      ...all().slice(0, 2),
      { ...all()[2]!, notes: "theirs", revision: 4 },
      ...all().slice(3),
    ];
    readNear(server);
    readFar(server);
    expect(notes()).toEqual(["w0", "w1", "theirs", "w3", "w4", "w5"]);
  });

  it("an answer moves only the revision of a session its edit still covers", () => {
    older("this", { notes: "x" });
    queueEditSessionCommand(
      deps(),
      all()[0]!,
      { location: "Gym" },
      "series",
      null,
    );
    const series = weekly({ location: "Gym", revision: 2 });
    applyCoachSessionSyncSuccess(storage, rows()[1]!, {
      data: series[0],
      series,
    });
    expect(day(on(11, 11))![0]).toMatchObject({ notes: "x", revision: 2 });
    expect(day(on(11, 18))![0]).toMatchObject({ location: "Gym", revision: 2 });
  });
});

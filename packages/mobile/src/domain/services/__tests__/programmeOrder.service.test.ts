import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  homeReadSentAt,
  isNewerThanRead,
  isUnsettledRead,
  noteHomeReadSent,
  noteSessionDispatched,
  noteReadSent,
  noteSessionSynced,
  readSentAt,
  withSyncTimes,
  isSequenceProgramme,
  minutesLabel,
  programmeOrder,
  programmeWeek,
  type LocalCompletion,
} from "@/domain/services/programmeOrder.service";

const TODAY = "2026-11-30";
const READ_AT = "2026-11-30T08:00:00.000Z";

const seq = (i: number, workoutId: string): TodaysTrainingItem => ({
  assignmentId: `wa-${i}`,
  workoutId,
  name: workoutId,
  estimatedDurationMinutes: 50,
  dueDate: null,
  assignedByType: "personal_trainer",
  sequenceIndex: i,
});

const dated = (id: string, workoutId: string, due: string | null) => ({
  assignmentId: id,
  workoutId,
  name: workoutId,
  estimatedDurationMinutes: null,
  dueDate: due,
  assignedByType: "personal_trainer" as const,
});

const done = (
  id: string,
  workoutId: string,
  completedAt = "2026-11-30T09:00:00.000Z",
): LocalCompletion => ({ id, workoutId, completedAt });

// A 3-workout cycle, two rounds open: A B C A B C.
const CYCLE = [
  seq(3, "A"),
  seq(0, "A"),
  seq(4, "B"),
  seq(1, "B"),
  seq(5, "C"),
  seq(2, "C"),
];

const order = (rows: TodaysTrainingItem[], finished: LocalCompletion[] = []) =>
  programmeOrder(rows, finished, READ_AT, TODAY);

const indexes = (rows: TodaysTrainingItem[]) =>
  rows.map((r) => r.sequenceIndex);

describe("programmeOrder", () => {
  it("orders the programme by sequence index, Next first", () => {
    expect(indexes(order(CYCLE).inOrder)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("keeps dated and single workouts out of the order, unchanged", () => {
    const old = dated("d1", "X", "2026-11-28");
    const single = dated("s1", "Y", null);
    const result = order([old, ...CYCLE, single]);
    expect(result.others).toEqual([old, single]);
    expect(result.inOrder).toHaveLength(6);
  });

  it("moves Next on when Next is finished offline", () => {
    const result = order(CYCLE, [done("local-1", "A")]);
    expect(indexes(result.inOrder)).toEqual([1, 2, 3, 4, 5]);
  });

  it("out-of-order completion offline takes that workout's lowest open row; Next stays", () => {
    const result = order(CYCLE, [done("local-1", "C")]);
    expect(indexes(result.inOrder)).toEqual([0, 1, 3, 4, 5]);
    expect(result.inOrder[0]!.workoutId).toBe("A");
  });

  it("several offline completions apply in the order they were finished", () => {
    const result = order(CYCLE, [
      done("local-2", "A", "2026-11-30T11:00:00.000Z"),
      done("local-1", "A", "2026-11-30T10:00:00.000Z"),
      done("local-3", "B", "2026-11-30T12:00:00.000Z"),
    ]);
    expect(indexes(result.inOrder)).toEqual([2, 4, 5]);
  });

  it("a dated row due today is completed before the programme's row (as on the server)", () => {
    const old = dated("d1", "A", TODAY);
    const result = order([old, ...CYCLE], [done("local-1", "A")]);
    expect(result.others).toEqual([]);
    expect(indexes(result.inOrder)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("a future dated row comes after the programme's row, and a single workout last", () => {
    const future = dated("d2", "A", "2026-12-24");
    const single = dated("s1", "A", null);
    const first = order([single, future, ...CYCLE], [done("local-1", "A")]);
    expect(indexes(first.inOrder)).toEqual([1, 2, 3, 4, 5]);
    const onlyOthers = order([single, future], [done("local-1", "A")]);
    expect(onlyOthers.others).toEqual([single]);
    const onlySingle = order([single], [done("local-1", "A")]);
    expect(onlySingle.others).toEqual([]);
  });

  it("the server wins on refresh: a synced workout finished before the read is ignored", () => {
    const result = order(CYCLE, [
      done("srv-1", "A", "2026-11-30T07:00:00.000Z"),
    ]);
    expect(indexes(result.inOrder)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("a synced workout finished after the read still counts", () => {
    const result = order(CYCLE, [done("srv-1", "A")]);
    expect(indexes(result.inOrder)).toEqual([1, 2, 3, 4, 5]);
  });

  it("a workout of another programme (no matching row) changes nothing", () => {
    expect(indexes(order(CYCLE, [done("local-1", "Z")]).inOrder)).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });
});

describe("isNewerThanRead", () => {
  it("needs a workout and a finish time", () => {
    expect(
      isNewerThanRead(
        { id: "local-1", workoutId: null, completedAt: "x" },
        null,
      ),
    ).toBe(false);
    expect(
      isNewerThanRead(
        { id: "local-1", workoutId: "A", completedAt: null },
        null,
      ),
    ).toBe(false);
  });

  it("counts any workout not on the server yet, and nothing synced without a read time", () => {
    expect(isNewerThanRead(done("local-1", "A"), null)).toBe(true);
    expect(isNewerThanRead(done("srv-1", "A"), null)).toBe(false);
  });
});

describe("programme helpers", () => {
  const base: ActiveProgramme = {
    assignmentId: "pa",
    programId: "p",
    name: "Lean bulk",
    week: 2,
    totalWeeks: 12,
    endDate: null,
    startDate: "2026-11-01",
  };

  it("isSequenceProgramme", () => {
    expect(isSequenceProgramme({ scheduleMode: "sequence" })).toBe(true);
    expect(isSequenceProgramme({ scheduleMode: "dated" })).toBe(false);
    expect(isSequenceProgramme({})).toBe(false);
    expect(isSequenceProgramme(null)).toBe(false);
  });

  it("programmeWeek follows Next for sequence, the calendar for dated", () => {
    expect(
      programmeWeek({
        ...base,
        scheduleMode: "sequence",
        weekOfProgramme: { week: 6, of: 12 },
      }),
    ).toEqual({ week: 6, of: 12 });
    expect(programmeWeek({ ...base, scheduleMode: "sequence" })).toEqual({
      week: 2,
      of: 12,
    });
    expect(
      programmeWeek({ ...base, weekOfProgramme: { week: 9, of: 12 } }),
    ).toEqual({ week: 2, of: 12 });
  });

  it("minutesLabel", () => {
    expect(minutesLabel(55)).toBe("about 55 min");
    expect(minutesLabel(null)).toBeNull();
    expect(minutesLabel(0)).toBeNull();
  });
});

describe("sync time (Inspector Brad, #598)", () => {
  it("a session that reached the server after the read still counts", () => {
    // Finished 10:00 offline, read returned 10:30, synced 10:31.
    const synced = {
      ...done("srv-1", "A", "2026-11-30T10:00:00.000Z"),
      syncedAt: "2026-11-30T10:31:00.000Z",
    };
    expect(isNewerThanRead(synced, "2026-11-30T10:30:00.000Z")).toBe(true);
    // A read after the sync includes it: the server wins.
    expect(isNewerThanRead(synced, "2026-11-30T10:35:00.000Z")).toBe(false);
  });

  it("a read sent in the same millisecond as the sync can't be known to include it", () => {
    // Millisecond clocks tie on a fast phone (and a fast CI runner): the
    // read may have reached the server first, so the workout still counts
    // until a later read settles it.
    const synced = {
      ...done("srv-tie", "A", "2026-11-30T10:00:00.000Z"),
      syncedAt: "2026-11-30T10:31:00.000Z",
    };
    expect(isNewerThanRead(synced, "2026-11-30T10:31:00.000Z")).toBe(true);
  });

  it("a read sent before the sync but answered after it doesn't include the workout", () => {
    // Finished 10:00 offline. Refresh sent 10:30; the session reached the
    // server and was renamed 10:31; the refresh's answer arrived 10:32.
    const synced = {
      ...done("srv-2", "A", "2026-11-30T10:00:00.000Z"),
      syncedAt: "2026-11-30T10:31:00.000Z",
    };
    // Judged by when the read was SENT (10:30), it still counts.
    expect(isNewerThanRead(synced, "2026-11-30T10:30:00.000Z")).toBe(true);
  });

  it("the sync layer's note fills syncedAt, first time only, whether or not a screen saw it", () => {
    noteSessionSynced("srv-note", { at: "2026-11-30T10:31:00.000Z" });
    noteSessionSynced("srv-note", { at: "2026-11-30T11:00:00.000Z" });
    const never = done("srv-other", "A");
    expect(withSyncTimes([done("srv-note", "A"), never])).toEqual([
      {
        ...done("srv-note", "A"),
        syncedAt: "2026-11-30T10:31:00.000Z",
        syncSentAt: null,
      },
      never,
    ]);
  });

  it("remembers when each read was requested", () => {
    const read: unknown[] = [];
    expect(readSentAt(read)).toBeNull();
    noteReadSent(read, "2026-11-30T10:30:00.000Z");
    expect(readSentAt(read)).toBe("2026-11-30T10:30:00.000Z");

    expect(homeReadSentAt("u-home")).toBeNull();
    noteHomeReadSent("u-home", "2026-11-30T10:30:00.000Z");
    expect(homeReadSentAt("u-home")).toBe("2026-11-30T10:30:00.000Z");
    noteHomeReadSent("u-home", null);
    expect(homeReadSentAt("u-home")).toBeNull();
  });

  it("a read sent while the POST was in flight is unsettled; before or after it isn't", () => {
    noteSessionSynced("srv-flight", {
      sentAt: "2026-11-30T10:30:00.000Z",
      at: "2026-11-30T10:31:00.000Z",
    });
    const finished = withSyncTimes([done("srv-flight", "A")]);
    expect(finished[0]!.syncSentAt).toBe("2026-11-30T10:30:00.000Z");
    expect(isUnsettledRead(finished, "2026-11-30T10:30:30.000Z")).toBe(true);
    expect(isUnsettledRead(finished, "2026-11-30T10:29:00.000Z")).toBe(false);
    // Sent in the same millisecond as the sync: can't tell, read again.
    expect(isUnsettledRead(finished, "2026-11-30T10:31:00.000Z")).toBe(true);
    expect(isUnsettledRead(finished, "2026-11-30T10:31:00.001Z")).toBe(false);
    expect(isUnsettledRead(finished, null)).toBe(false);
    // No send time (synced before this run's notes) can't be unsettled.
    expect(
      isUnsettledRead(
        [{ ...done("srv-x", "A"), syncedAt: "2026-11-30T10:31:00.000Z" }],
        "2026-11-30T10:30:30.000Z",
      ),
    ).toBe(false);
  });

  it("noteSessionDispatched keeps the first dispatch; a replay with no note counts from queueing", () => {
    const queued = "2026-11-30T09:00:00.000Z";
    expect(
      noteSessionDispatched("local-d1", "2026-11-30T10:00:00.000Z", {
        replay: false,
        queuedAt: queued,
      }),
    ).toBe("2026-11-30T10:00:00.000Z");
    expect(
      noteSessionDispatched("local-d1", "2026-11-30T10:05:00.000Z", {
        replay: true,
        queuedAt: queued,
      }),
    ).toBe("2026-11-30T10:00:00.000Z");
    // First seen as a replay (an attempt in an earlier app run).
    expect(
      noteSessionDispatched("local-d2", "2026-11-30T10:05:00.000Z", {
        replay: true,
        queuedAt: queued,
      }),
    ).toBe(queued);
  });

  it("reads the sync queue's zone-less SQLite created_at as UTC", () => {
    // `datetime('now')` → "YYYY-MM-DD HH:MM:SS", UTC without a zone.
    const at = noteSessionDispatched("local-d3", "2026-11-30T10:05:00.000Z", {
      replay: true,
      queuedAt: "2026-11-30 09:00:00",
    });
    expect(at).toBe("2026-11-30T09:00:00Z");
    expect(Date.parse(at)).toBe(Date.UTC(2026, 10, 30, 9, 0, 0));
  });
});

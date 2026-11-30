import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  SyncTracker,
  isNewerThanRead,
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

  it("SyncTracker stamps a server id that was local before, once", () => {
    const t = new SyncTracker();
    const local = done("local-1", "A", "2026-11-30T10:00:00.000Z");
    expect(t.observe([local], "2026-11-30T10:05:00.000Z")).toEqual([local]);
    const renamed = { ...local, id: "srv-1" };
    expect(t.observe([renamed], "2026-11-30T10:31:00.000Z")[0]).toEqual({
      ...renamed,
      syncedAt: "2026-11-30T10:31:00.000Z",
    });
    // Later reads keep the first time it was seen synced.
    expect(t.observe([renamed], "2026-11-30T11:00:00.000Z")[0]!.syncedAt).toBe(
      "2026-11-30T10:31:00.000Z",
    );
  });

  it("SyncTracker leaves sessions it never saw as local alone", () => {
    const t = new SyncTracker();
    const backfilled = done("srv-9", "A", "2026-11-01T10:00:00.000Z");
    expect(t.observe([backfilled], "2026-11-30T10:31:00.000Z")).toEqual([
      backfilled,
    ]);
    const blank = { id: "srv-8", workoutId: null, completedAt: null };
    expect(t.observe([blank], "2026-11-30T10:31:00.000Z")).toEqual([blank]);
  });
});

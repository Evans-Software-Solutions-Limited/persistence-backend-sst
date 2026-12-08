import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type {
  RemoteMuscleVolume,
  RemoteRecap,
} from "@/domain/models/trainingReads";
import {
  remoteChestRow,
  remoteDayFixture,
  remoteTotals,
  remoteWorkoutFixture,
} from "./youRemoteFixtures";
import type { ApiPort } from "@/domain/ports/api.port";
import {
  createYouRemoteSource,
  idsKey,
  remoteSummaryRecords,
  remoteWorkoutRecords,
  serverHolds,
  needsRemote,
  remoteHistoryDayModel,
  remoteMuscleRows,
  remoteRecapModel,
  remoteWorkout,
  remoteWorkoutSession,
  youRemoteUnavailable,
} from "../youRemote";

/** 21 Nov 2026, 10:00 on the phone's clock. */
const NOW = new Date(2026, 10, 21, 10, 0);
const totals = remoteTotals;
const chest = remoteChestRow;

const week: RemoteMuscleVolume = {
  days: 7,
  from: "2026-11-15",
  to: "2026-11-21",
  timezone: "Europe/London",
  bodyType: "male",
  muscles: [chest],
  trainNext: ["chest"],
  rest: [],
  totals,
  topLifts: [],
  asOf: "x",
};

const recap: RemoteRecap = {
  period: "3months",
  timezone: "Europe/London",
  from: "2026-09-01",
  to: "2026-11-21",
  previousFrom: "2026-06-01",
  previousTo: "2026-08-31",
  totals,
  previous: { ...totals, workouts: 0 },
  muscles: [chest],
  lifts: [],
  volume: [{ exerciseId: "bench", name: "Bench press", volumeKg: 500 }],
  records: [
    {
      exerciseId: "bench",
      exerciseName: "Bench press",
      recordType: "1rm",
      value: 100,
      achievedAt: "2026-09-14T07:20:00.000Z",
      sessionId: "srv-1",
    },
  ],
  together: { sessions: 0, names: [] },
  asOf: "x",
};

describe("youRemote (BE-H1 seam)", () => {
  it("answers unavailable when there's no server to ask", async () => {
    await expect(youRemoteUnavailable.historyMonth("2026-10")).resolves.toEqual(
      { status: "unavailable" },
    );
    await expect(
      youRemoteUnavailable.historyDay!("2026-10-01"),
    ).resolves.toEqual({ status: "unavailable" });
    await expect(youRemoteUnavailable.recap("3months")).resolves.toEqual({
      status: "unavailable",
    });
    await expect(youRemoteUnavailable.lastSevenDays()).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("needs the server for ranges before the phone's log", () => {
    const since = "2026-11-20T10:00:00.000Z";
    expect(needsRemote(since, new Date("2026-11-01T00:00:00Z"))).toBe(true);
    expect(needsRemote(since, new Date("2026-11-21T00:00:00Z"))).toBe(false);
    expect(needsRemote(null, new Date())).toBe(true);
  });
});

describe("createYouRemoteSource", () => {
  function setup() {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    return {
      api,
      storage,
      source: createYouRemoteSource(api, storage, "u1", () => NOW),
    };
  }

  it("reads each route, keeping the answer by what it covers", async () => {
    const { api, storage, source } = setup();
    api.historyMonths.set("2026-09", {
      month: "2026-09",
      timezone: "Europe/London",
      from: "2026-09-01",
      to: "2026-09-30",
      loggedDays: ["2026-09-14"],
      days: [],
      asOf: "x",
    });
    api.historyDays.set("2026-09-14", remoteDayFixture);
    api.recaps.set("3months", recap);
    api.muscleVolume.set(7, week);

    await expect(source.historyMonth("2026-09")).resolves.toEqual({
      status: "ok",
      data: ["2026-09-14"],
    });
    await expect(source.historyDay!("2026-09-14")).resolves.toEqual({
      status: "ok",
      data: remoteDayFixture,
    });
    await expect(source.recap("3months")).resolves.toEqual({
      status: "ok",
      data: recap,
    });
    await expect(source.lastSevenDays()).resolves.toEqual({
      status: "ok",
      data: week,
    });
    expect(
      storage.getCachedYouRemote("u1", "recap:3months:2026-09-01")?.payload,
    ).toEqual(recap);
    expect(
      storage.getCachedYouRemote("u1", "week:2026-11-15")?.payload,
    ).toEqual(week);
    // Another user's cache is separate.
    expect(storage.getCachedYouRemote("u2", "week:2026-11-15")).toBeNull();
  });

  it("falls back to the kept answer offline, and to unavailable with none", async () => {
    const { api, storage, source } = setup();
    storage.cacheYouRemote("u1", "recap:month:2026-11-01", recap);
    api.shouldFail = true;
    await expect(source.recap("month")).resolves.toEqual({
      status: "ok",
      data: recap,
    });
    await expect(source.historyMonth("2026-09")).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("never shows last period's kept answer as this one (Inspector Brad #545)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    let now = NOW;
    const source = createYouRemoteSource(api, storage, "u1", () => now);
    api.recaps.set("month", recap);
    api.muscleVolume.set(7, week);
    // Fetched during November…
    await source.recap("month");
    await source.lastSevenDays();
    // …then offline on 1 December: November's month and an old week are
    // not this month or this week.
    now = new Date(2026, 11, 1, 9, 0);
    api.shouldFail = true;
    await expect(source.recap("month")).resolves.toEqual({
      status: "unavailable",
    });
    await expect(source.lastSevenDays()).resolves.toEqual({
      status: "unavailable",
    });
    // The same day again still finds its own answer.
    now = new Date(2026, 10, 21, 18, 0);
    await expect(source.recap("month")).resolves.toEqual({
      status: "ok",
      data: recap,
    });
  });

  it("reads a month's day targets, kept for offline (PER-240)", async () => {
    const { api, storage, source } = setup();
    const month = {
      month: "2026-09",
      timezone: "Europe/London",
      from: "2026-09-01",
      to: "2026-09-30",
      loggedDays: ["2026-09-14"],
      days: [],
      targets: [
        {
          date: "2026-09-14",
          targetKcal: 1800,
          targetSource: "history" as const,
        },
        {
          date: "2026-09-15",
          targetKcal: 2400,
          targetSource: "history" as const,
        },
      ],
      asOf: "2026-11-21T10:00:00.000Z",
    };
    api.historyMonths.set("2026-09", month);
    const spy = jest.spyOn(api, "getHistoryMonth");
    // Logged days and targets asked together share one request.
    const [days, targets] = await Promise.all([
      source.historyMonth("2026-09"),
      source.historyTargets!("2026-09"),
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(days).toEqual({ status: "ok", data: ["2026-09-14"] });
    expect(targets).toEqual({
      status: "ok",
      data: { "2026-09-14": 1800, "2026-09-15": 2400 },
    });
    expect(storage.getCachedYouRemote("u1", "month:2026-09")?.payload).toEqual(
      month,
    );
    // Offline: the kept answer still carries each day's target.
    api.shouldFail = true;
    await expect(source.historyTargets!("2026-09")).resolves.toEqual(targets);
    // Nothing kept for that month: unavailable.
    await expect(source.historyTargets!("2026-08")).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("drops kept targets dated on or after the answer's own day (Inspector Brad, round 2)", async () => {
    const { api, storage, source } = setup();
    // Kept on 1 Dec: every December day at 2000, as an answer that guessed
    // the days still to come would hold.
    storage.cacheYouRemote("u1", "month:2026-12", {
      month: "2026-12",
      timezone: "Europe/London",
      from: "2026-12-01",
      to: "2026-12-31",
      loggedDays: [],
      days: [],
      targets: ["2026-11-30", "2026-12-01", "2026-12-03", "2026-12-04"].map(
        (date) => ({ date, targetKcal: 2000, targetSource: "history" }),
      ),
      asOf: new Date(2026, 11, 1, 9, 0).toISOString(),
    });
    api.shouldFail = true;
    await expect(source.historyTargets!("2026-12")).resolves.toEqual({
      status: "ok",
      data: { "2026-11-30": 2000 },
    });
  });

  it("treats a month kept before PER-240 (no targets) as unavailable", async () => {
    const { api, storage, source } = setup();
    storage.cacheYouRemote("u1", "month:2026-09", {
      month: "2026-09",
      loggedDays: [],
      days: [],
    });
    api.shouldFail = true;
    await expect(source.historyTargets!("2026-09")).resolves.toEqual({
      status: "unavailable",
    });
    await expect(
      youRemoteUnavailable.historyTargets!("2026-09"),
    ).resolves.toEqual({ status: "unavailable" });
  });

  it("survives an API call that throws", async () => {
    const storage = new InMemoryStorageAdapter();
    const api = {
      getMuscleVolume: () => {
        throw new Error("boom");
      },
    } as unknown as ApiPort;
    const source = createYouRemoteSource(api, storage, "u1");
    await expect(source.lastSevenDays()).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("remembers a day's workouts so Y2b can open them", async () => {
    const { api, source } = setup();
    expect(remoteWorkout("never-read")).toBeNull();
    expect(remoteWorkout(undefined)).toBeNull();
    api.historyDays.set("2026-09-14", remoteDayFixture);
    await source.historyDay!("2026-09-14");
    expect(remoteWorkout("srv-1")).toMatchObject({
      id: "srv-1",
      name: "Upper A",
      status: "completed",
      retrospectiveDurationSeconds: 600,
    });
  });
});

describe("serverHolds / idsKey", () => {
  it("trusts the server only when it counts every workout the phone holds", () => {
    expect(serverHolds(["a", "b"], [{ id: "a" }])).toBe(true);
    expect(serverHolds(["a", "b"], [])).toBe(true);
    expect(serverHolds(["a", "b"], [{ id: "local-c" }])).toBe(false);
    // An answer kept before ids were sent can't vouch for anything.
    expect(serverHolds(undefined, [{ id: "a" }])).toBe(false);
    expect(serverHolds(undefined, [])).toBe(true);
  });

  it("joins ids in order", () => {
    expect(idsKey([{ id: "a" }, { id: "b" }])).toBe("a,b");
  });
});

describe("remote workout records", () => {
  it("keeps a day's records with its workouts, and copes with none", () => {
    expect(remoteWorkoutRecords("never-read")).toEqual([]);
    expect(
      remoteSummaryRecords({
        ...remoteWorkoutFixture,
        personalRecords: [
          {
            exerciseId: "row",
            exerciseName: "Row",
            recordType: "1rm",
            value: 90,
            setId: null,
          },
        ],
      }),
    ).toEqual([
      {
        exerciseId: "row",
        exerciseName: "Row",
        recordType: "1rm",
        newValue: 90,
        previousValue: null,
      },
    ]);
    // A day kept before records were sent has none.
    const { personalRecords: _omit, ...old } = remoteWorkoutFixture;
    void _omit;
    expect(remoteSummaryRecords(old)).toEqual([]);
  });
});

describe("converters", () => {
  it("turns a server workout into a session the summary reads", () => {
    const s = remoteWorkoutSession(remoteWorkoutFixture, "u1");
    expect(s.userId).toBe("u1");
    expect(s.exercises[0]).toMatchObject({
      exerciseId: "bench",
      exerciseName: "Bench press",
      sortOrder: 0,
    });
    expect(s.exercises[0]!.sets[0]).toMatchObject({
      id: "set-1",
      setNumber: 1,
      weightKg: 100,
      reps: 5,
      isCompleted: true,
      sessionExerciseId: s.exercises[0]!.id,
    });
  });

  it("maps muscle rows, a day and a recap to the phone's models", () => {
    expect(remoteMuscleRows([chest])[0]).toEqual({
      group: "chest",
      label: "Chest",
      credit: 5,
      hardSets: 5,
      weeklyGuide: 10,
      ratio: 0.5,
      share: 100,
      level: 3,
    });
    const day = remoteHistoryDayModel("2026-09-14", remoteDayFixture);
    expect(day.workouts[0]).toEqual({
      id: "srv-1",
      name: "Upper A",
      startedAt: "2026-09-14T07:10:00.000Z",
      totals: { durationSeconds: 600, volumeKg: 500, sets: 5 },
      records: 1,
    });
    expect(day.totals).toEqual(totals);
    const model = remoteRecapModel(recap, "u1");
    expect(model.records[0]).toMatchObject({
      userId: "u1",
      exerciseId: "bench",
      value: 100,
      sessionId: "srv-1",
      setId: null,
    });
    expect(model.volume).toEqual(recap.volume);
    expect(model.muscles[0]!.group).toBe("chest");
  });
});

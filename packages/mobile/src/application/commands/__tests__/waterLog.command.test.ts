import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import {
  defaultHabitConfig,
  type HabitConfig,
} from "@/domain/models/habit-config";
import type { FuelToday } from "@/domain/models/nutrition";
import type { AuthPort } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import { processSyncQueue } from "../sync.command";
import { addWaterCommand, withQueuedWater } from "../waterLog.command";

/**
 * An active, enabled water habit with a litres `targetValue` (value_gte) and a
 * synced goalId — the shape the bridge in `addWaterCommand` looks for.
 */
function waterHabit(over: Partial<HabitConfig> = {}): HabitConfig {
  return {
    ...defaultHabitConfig("water"),
    enabled: true,
    goalId: "g-water",
    targetValue: 2, // 2.0 L/day = 8 cups
    ...over,
  };
}

const USER = "u1";
const DATE = "2026-06-21";
let n = 0;
const deps = (storage: InMemoryStorageAdapter) => ({
  storage,
  userId: USER,
  idFactory: () => `id${++n}`,
});
const day = (cups: number): FuelToday => ({
  date: DATE,
  targets: null,
  consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: cups },
  remainingKcal: 0,
  entriesBySlot: { breakfast: [], lunch: [], snack: [], dinner: [] },
});
const shown = (storage: InMemoryStorageAdapter) =>
  storage.getCachedFuelToday(USER, DATE)?.consumed.waterCups;
const queued = (storage: InMemoryStorageAdapter) =>
  storage.getUncompletedMutations().filter((m) => m.entityType === "water_log");

const auth = {
  getAccessToken: async () => "t",
  getSession: async () => ok({ userId: USER }),
} as unknown as AuthPort;

/** Keeps one total a day, and a write replaces it, as the real one does. */
function server(cups: number) {
  const s = {
    cups,
    offline: false,
    /** Fail this many writes AFTER they've been saved. */
    loseReplies: 0,
    readStatus: 200,
    /** Answer writes with this status, saving nothing. */
    refuseWith: null as null | number,
    bodies: [] as unknown[],
    onRead: null as null | (() => void),
  };
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (s.offline) throw new TypeError("Network request failed");
    const reply = (status: number, data: unknown) => ({
      ok: status < 400,
      status,
      headers: { get: () => null },
      text: async () => JSON.stringify(data),
      json: async () => ({ data }),
    });
    if (!url.includes("/nutrition/water/today")) return reply(200, {});
    if (init.method === "GET") {
      expect(url).toContain(`date=${DATE}`);
      const answer = reply(s.readStatus, { cups: s.cups, goal: 8 });
      s.onRead?.();
      return answer;
    }
    if (s.refuseWith !== null) return reply(s.refuseWith, {});
    const body = JSON.parse(init.body as string) as { cups: number };
    s.bodies.push(body);
    s.cups = body.cups;
    if (s.loseReplies > 0) {
      s.loseReplies--;
      throw new TypeError("The network connection was lost");
    }
    return reply(200, { cups: s.cups, goal: 8 });
  }) as unknown as typeof fetch;
  return s;
}

let clock = Date.now();
/** Each drain runs an hour later, past any wait before a retry. */
const drain = (storage: InMemoryStorageAdapter) => {
  clock += 60 * 60 * 1000;
  return processSyncQueue(storage, auth, "https://api.test", {
    now: () => clock,
  });
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("logging water never replaces what's already there", () => {
  it("nothing cached: a cup is added to the server's total, and the phone takes it on", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(6);
    addWaterCommand(deps(storage), DATE, 1);
    expect(shown(storage)).toBe(1);
    await drain(storage);
    expect(s.cups).toBe(7);
    expect(s.bodies).toEqual([{ date: DATE, cups: 7 }]);
    expect(shown(storage)).toBe(7);
  });

  it("an out-of-date copy is the same: cups from another phone stay", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheFuelToday(USER, DATE, day(4));
    const s = server(8);
    addWaterCommand(deps(storage), DATE, 1);
    await drain(storage);
    expect(s.cups).toBe(9);
    expect(shown(storage)).toBe(9);
  });

  it("offline taps share one row and are added once back online", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(5);
    s.offline = true;
    addWaterCommand(deps(storage), DATE, 1);
    await drain(storage);
    addWaterCommand(deps(storage), DATE, 1);
    addWaterCommand(deps(storage), DATE, 1);
    expect(shown(storage)).toBe(3);
    expect(queued(storage)).toHaveLength(1);
    s.offline = false;
    await drain(storage);
    expect(s.cups).toBe(8);
    expect(queued(storage)).toHaveLength(0);
  });

  it("taking cups off comes off the server's total, never below nothing", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheFuelToday(USER, DATE, day(4));
    const s = server(6);
    addWaterCommand(deps(storage), DATE, -1);
    await drain(storage);
    expect(s.cups).toBe(5);
    s.cups = 1;
    addWaterCommand(deps(storage), DATE, -3);
    await drain(storage);
    expect(s.cups).toBe(0);
  });

  it("does nothing when there's nothing to take off", () => {
    const storage = new InMemoryStorageAdapter();
    addWaterCommand(deps(storage), DATE, -5);
    expect(queued(storage)).toHaveLength(0);
  });

  it("a save whose reply was lost isn't counted twice", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(4);
    s.loseReplies = 1;
    addWaterCommand(deps(storage), DATE, 2);
    await drain(storage);
    expect(queued(storage)).toHaveLength(1);
    // A tap meanwhile gets its own row, as the first may have landed.
    addWaterCommand(deps(storage), DATE, 1);
    expect(queued(storage)).toHaveLength(2);
    await drain(storage);
    await drain(storage);
    expect(s.cups).toBe(7);
    expect(shown(storage)).toBe(7);
  });

  it("nor does its retry undo cups another phone added since", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(4);
    s.loseReplies = 1;
    addWaterCommand(deps(storage), DATE, 2);
    await drain(storage);
    s.cups = 9;
    await drain(storage);
    expect(s.cups).toBe(9);
    // The same for cups taken off.
    s.loseReplies = 1;
    addWaterCommand(deps(storage), DATE, -1);
    await drain(storage);
    s.cups = 10;
    await drain(storage);
    expect(s.cups).toBe(10);
  });

  /**
   * +2 on 5 is refused until it gives up, a newer +1 goes through, then the
   * first is retried from Sync issues.
   */
  const refusedThenRetried = async (status: number) => {
    const storage = new InMemoryStorageAdapter();
    const s = server(5);
    s.refuseWith = status;
    addWaterCommand(deps(storage), DATE, 2);
    const [first] = queued(storage);
    while (storage.getPendingMutations().length > 0) await drain(storage);
    s.refuseWith = null;
    addWaterCommand(deps(storage), DATE, 1);
    await drain(storage);
    expect(s.cups).toBe(6);
    storage.resetFailedEntries([first!.id]);
    await drain(storage);
    expect(queued(storage)).toHaveLength(0);
    return s.cups;
  };

  it.each([400, 401, 403, 404, 422, 429])(
    "a %i proves nothing was saved, so its cups are added in full later",
    async (status) => {
      expect(await refusedThenRetried(status)).toBe(8);
    },
  );

  it.each([500, 502, 503, 504])(
    "a %i may have come after the save, so its cups are never added twice",
    async (status) => {
      expect(await refusedThenRetried(status)).toBe(7);
    },
  );

  it("a refusal doesn't clear up an earlier send that may still have landed", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(5);
    addWaterCommand(deps(storage), DATE, 2);
    s.refuseWith = 503;
    await drain(storage);
    s.refuseWith = 401;
    await drain(storage);
    // The first send's cups turn up late.
    s.refuseWith = null;
    s.cups = 7;
    await drain(storage);
    expect(s.cups).toBe(7);
  });

  it("the app closing before a refusal is noted leaves it as a maybe", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(5);
    s.refuseWith = 401;
    addWaterCommand(deps(storage), DATE, 2);
    // Closed as the refusal arrives: nothing after the send is written.
    const save = storage.updateClaimedMutationPayload.bind(storage);
    const spies = [
      jest
        .spyOn(storage, "updateClaimedMutationPayload")
        .mockImplementationOnce(save)
        .mockImplementation(() => {}),
      jest.spyOn(storage, "markMutationFailed").mockImplementation(() => {}),
    ];
    await drain(storage);
    spies.forEach((spy) => spy.mockRestore());
    expect(queued(storage)[0]).toMatchObject({ status: "in_flight" });
    expect(JSON.parse(queued(storage)[0]!.payload)).toMatchObject({ base: 5 });

    storage.recoverInFlightMutations();
    s.refuseWith = null;
    s.cups = 6;
    await drain(storage);
    expect(s.cups).toBe(7);
    expect(queued(storage)).toHaveLength(0);
  });

  it("a save that never arrived is sent again in full", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(4);
    s.onRead = () => {
      s.offline = true;
    };
    addWaterCommand(deps(storage), DATE, 2);
    await drain(storage);
    expect(s.cups).toBe(4);
    s.onRead = null;
    s.offline = false;
    await drain(storage);
    expect(s.cups).toBe(6);
  });

  it("sends nothing while the total can't be read, and keeps the cups", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(4);
    s.readStatus = 503;
    addWaterCommand(deps(storage), DATE, 1);
    await drain(storage);
    s.readStatus = 200;
    s.cups = "?" as never;
    await drain(storage);
    expect(s.bodies).toEqual([]);
    s.cups = 4;
    await drain(storage);
    expect(s.cups).toBe(5);
  });

  it("a second drain can't send a later tap while the first is on its way", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(4);
    addWaterCommand(deps(storage), DATE, 1);
    let second: Promise<unknown> | null = null;
    s.onRead = () => {
      s.onRead = null;
      addWaterCommand(deps(storage), DATE, 1);
      second = drain(storage);
    };
    await drain(storage);
    await second;
    expect(s.cups).toBe(5);
    await drain(storage);
    expect(s.cups).toBe(6);
    expect(shown(storage)).toBe(6);
  });

  it("a row queued by an older version still sends its total", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(2);
    storage.enqueueMutation({
      entityType: "water_log",
      entityId: DATE,
      operation: "update",
      payload: { date: DATE, cups: 5 },
      endpoint: "/nutrition/water/today",
      method: "PATCH",
    });
    addWaterCommand(deps(storage), DATE, 1);
    expect(queued(storage)).toHaveLength(2);
    await drain(storage);
    expect(s.cups).toBe(6);
  });

  it("the server's day is shown with cups still to be sent on top", () => {
    const storage = new InMemoryStorageAdapter();
    addWaterCommand(deps(storage), DATE, 2);
    expect(withQueuedWater(storage, day(6)).consumed.waterCups).toBe(8);
    const other = { ...day(6), date: "2026-06-22" };
    expect(withQueuedWater(storage, other)).toBe(other);
  });

  it("the server's total can tick the habit; a part-known day never un-ticks it", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit()]);
    const ticks = () => storage.getCachedHabitCompletions(USER, {}).length;
    const s = server(7);
    addWaterCommand(deps(storage), DATE, 1);
    expect(ticks()).toBe(0);
    await drain(storage);
    expect(s.cups).toBe(8);
    expect(ticks()).toBe(1);
    // Hit elsewhere, but this phone has lost its copy of the day.
    storage.cacheFuelToday(USER, DATE, day(0));
    addWaterCommand(deps(storage), DATE, 1);
    expect(ticks()).toBe(1);
  });

  it("an answer after signing out leaves nothing behind", async () => {
    const storage = new InMemoryStorageAdapter();
    const s = server(3);
    addWaterCommand(deps(storage), DATE, 1);
    s.onRead = () => storage.clearAll();
    await drain(storage);
    expect(shown(storage)).toBeUndefined();
  });
});

describe("addWaterCommand → water-habit bridge", () => {
  const completions = (storage: InMemoryStorageAdapter) =>
    storage.getCachedHabitCompletions(USER, { goalId: "g-water" });
  const habitMutations = (storage: InMemoryStorageAdapter) =>
    storage
      .getPendingMutations()
      .filter((m) => m.entityType === "habit_completion");

  it("ticks the water habit when logged litres reach the target (value = target litres)", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit()]); // target 2.0 L = 8 cups
    storage.cacheHome(USER, {} as never);

    addWaterCommand(deps(storage), DATE, 8); // 8 cups × 0.25 = 2.0 L ≥ 2.0

    // Optimistic completion row for today, carrying the litres target.
    const rows = completions(storage);
    expect(rows).toHaveLength(1);
    expect(rows[0].localCompletedDate).toBe(DATE);
    expect(rows[0].value).toBe(2);

    // Enqueued POST /habit-completions with {goalId, date, value} (litres).
    const posts = habitMutations(storage).filter((m) => m.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].endpoint).toBe("/habit-completions");
    expect(JSON.parse(posts[0].payload)).toEqual({
      goalId: "g-water",
      date: DATE,
      value: 2,
    });

    // Home invalidated so the grid re-reads the tick.
    expect(storage.getCachedHome(USER)).toBeNull();
  });

  it("does NOT tick when logged litres are below the target", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit()]); // 2.0 L target

    addWaterCommand(deps(storage), DATE, 7); // 7 cups = 1.75 L < 2.0

    expect(completions(storage)).toHaveLength(0);
    expect(habitMutations(storage)).toHaveLength(0);
  });

  it("un-ticks (DELETE) when a later log drops back below the target", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit()]);

    addWaterCommand(deps(storage), DATE, 8); // tick at 2.0 L
    expect(completions(storage)).toHaveLength(1);

    addWaterCommand(deps(storage), DATE, -4); // 1.0 L < 2.0 → un-tick
    expect(completions(storage)).toHaveLength(0);

    const del = habitMutations(storage).find((m) => m.method === "DELETE")!;
    expect(del.endpoint).toContain("goalId=g-water");
    expect(del.endpoint).toContain(`date=${DATE}`);
  });

  it("no water habit configured → logs water but writes NO completion", () => {
    const storage = new InMemoryStorageAdapter();
    // No habit configs at all.
    addWaterCommand(deps(storage), DATE, 8);
    expect(completions(storage)).toHaveLength(0);
    expect(habitMutations(storage)).toHaveLength(0);
    // The water log itself still fired.
    expect(
      storage.getPendingMutations().filter((m) => m.entityType === "water_log"),
    ).toHaveLength(1);
  });

  it("disabled water habit → no completion", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit({ enabled: false })]);
    addWaterCommand(deps(storage), DATE, 8);
    expect(completions(storage)).toHaveLength(0);
    expect(habitMutations(storage)).toHaveLength(0);
  });

  it("water habit with no synced goalId → no completion", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit({ goalId: null })]);
    addWaterCommand(deps(storage), DATE, 8);
    expect(completions(storage)).toHaveLength(0);
    expect(habitMutations(storage)).toHaveLength(0);
  });

  it("is idempotent: logging MORE cups while already ticked enqueues no duplicate completion", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit()]);

    addWaterCommand(deps(storage), DATE, 8); // tick (2.0 L)
    addWaterCommand(deps(storage), DATE, 2); // 2.5 L, still ≥ 2.0 — no change

    expect(completions(storage)).toHaveLength(1);
    // Exactly one habit mutation (the original POST); no duplicate.
    const posts = habitMutations(storage);
    expect(posts).toHaveLength(1);
    expect(posts[0].method).toBe("POST");
  });

  it("is idempotent: staying below target across taps enqueues nothing", () => {
    const storage = new InMemoryStorageAdapter();
    storage.cacheHabitConfigs(USER, [waterHabit()]);

    addWaterCommand(deps(storage), DATE, 2); // 0.5 L
    addWaterCommand(deps(storage), DATE, 3); // 1.25 L — still < 2.0

    expect(completions(storage)).toHaveLength(0);
    expect(habitMutations(storage)).toHaveLength(0);
  });
});

/**
 * Staging, 10 Dec 2026: "Sync issues" showed
 * `nutrition_entry … HTTP 404: {"error":"entry_not_found"}` with a Retry that
 * could never work.
 *
 * Cause: a Fuel refresh whose GET read the day before a just-sent DELETE
 * landed put the removed food back on the log (`useGetFuelToday` also dropped
 * the refresh asked for after the DELETE). Removing it again queued a SECOND
 * `DELETE /nutrition/entries/:id`. The first deleted the row; the second could
 * only answer 404 `entry_not_found`, which the drain classed as a permanent
 * client error → `permanently_failed`.
 *
 * The fake server below holds real rows and answers like core's handlers
 * (`nutritionEntriesDeleteHandler` / `nutritionEntriesUpdateHandler`).
 */
import { processSyncQueue } from "../sync.command";
import {
  deleteEntryCommand,
  editEntryCommand,
  isGoneNutritionEntryWrite,
  logEntryCommand,
  withQueuedEntryDeletes,
} from "../nutrition.command";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import type { FuelToday, NutritionEntry } from "@/domain/models/nutrition";

jest.mock("@/lib/sentry", () => ({ captureSyncFailure: jest.fn() }));

const BASE = "https://api.test";
const USER = "user-1";
const DAY = "2026-12-09";
const SERVER_ID = "6f1c2a0e-1b7d-4c3e-9a51-0d2b8e7f4a10";

class FakeServer {
  rows = new Map<string, Record<string, unknown>>();
  calls: { url: string; method: string }[] = [];
  offline = false;
  private seq = 0;

  fetch = async (
    url: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ) => {
    this.calls.push({ url, method: init.method });
    if (this.offline) throw new TypeError("Network request failed");
    const reply = (status: number, json: unknown) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => json,
      text: async () => JSON.stringify(json),
    });
    const body = init.body
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {};
    if (url === `${BASE}/nutrition/entries/batch`) {
      const results = (body.entries as Record<string, unknown>[]).map((e) => {
        const id = this.seq++ === 0 ? SERVER_ID : `srv-${this.seq}`;
        this.rows.set(id, e);
        return { clientRequestId: e.clientRequestId, entry: { id, ...e } };
      });
      return reply(200, { data: { results } });
    }
    const id = url.slice(`${BASE}/nutrition/entries/`.length);
    if (init.method === "DELETE") {
      if (!this.rows.delete(id))
        return reply(404, { error: "entry_not_found" });
      return reply(200, { data: { id, deleted: true } });
    }
    if (init.method === "PUT") {
      const row = this.rows.get(id);
      if (!row) return reply(404, { error: "entry_not_found" });
      this.rows.set(id, { ...row, ...body });
      return reply(200, { data: { id, ...row, ...body } });
    }
    return reply(404, { error: "not_found" });
  };

  /** `GET /nutrition/today` as the server holds it now. */
  day(): FuelToday {
    const entries: NutritionEntry[] = [...this.rows.keys()].map((id) => ({
      id,
      userId: USER,
      foodId: null,
      recipeId: null,
      mealId: null,
      mealSlot: "lunch",
      servings: 1,
      kcal: 300,
      proteinG: 20,
      carbsG: 30,
      fatG: 10,
      loggedAt: `${DAY}T12:00:00.000Z`,
      loggedByUserId: null,
      aiEstimated: false,
      aiConfidence: null,
      customName: "Wrap",
    }));
    return {
      date: DAY,
      targets: null,
      consumed: {
        kcal: 300 * entries.length,
        proteinG: 20 * entries.length,
        carbsG: 30 * entries.length,
        fatG: 10 * entries.length,
        waterCups: 0,
      },
      remainingKcal: 0,
      entriesBySlot: { breakfast: [], lunch: entries, snack: [], dinner: [] },
    };
  }
}

const AFTER_BACKOFF = { now: () => Date.now() + 10 * 60_000 };

describe("nutrition entry the server no longer has (entry_not_found)", () => {
  let storage: InMemoryStorageAdapter;
  let auth: InMemoryAuthAdapter;
  let server: FakeServer;
  const deps = () => ({ storage, userId: USER, idFactory: () => "id1" });
  const dayIds = () =>
    storage.getCachedFuelToday(USER, DAY)!.entriesBySlot.lunch.map((e) => e.id);

  beforeEach(async () => {
    storage = new InMemoryStorageAdapter();
    await storage.initialize();
    auth = new InMemoryAuthAdapter();
    server = new FakeServer();
    (globalThis as Record<string, unknown>).fetch = jest.fn(server.fetch);
  });

  async function logAndSync(): Promise<void> {
    logEntryCommand(deps(), {
      mealSlot: "lunch",
      servings: 1,
      kcal: 300,
      proteinG: 20,
      carbsG: 30,
      fatG: 10,
      customName: "Wrap",
      loggedAt: `${DAY}T12:00:00.000Z`,
    });
    await processSyncQueue(storage, auth, BASE);
    expect(dayIds()).toEqual([SERVER_ID]);
  }

  it("a second DELETE of the same entry is resolved, not left on Sync issues (the stuck item)", async () => {
    await logAndSync();
    // Two DELETEs of one entry, as the old deleteEntryCommand queued when the
    // row came back on the log and was removed again (and as Brad's phone has).
    for (let i = 0; i < 2; i++) {
      storage.enqueueMutation({
        entityType: "nutrition_entry",
        entityId: SERVER_ID,
        operation: "delete",
        payload: {},
        endpoint: `/nutrition/entries/${SERVER_ID}`,
        method: "DELETE",
      });
    }

    await processSyncQueue(storage, auth, BASE);

    // Both reached the server: the first deleted the row, the second 404'd.
    expect(
      server.calls.filter((c) => c.method === "DELETE").map((c) => c.url),
    ).toEqual([
      `${BASE}/nutrition/entries/${SERVER_ID}`,
      `${BASE}/nutrition/entries/${SERVER_ID}`,
    ]);
    // Was: permanently_failed with `HTTP 404: {"error":"entry_not_found"}`.
    expect(storage.getFailedExhaustedEntries()).toEqual([]);
    expect(storage.getUncompletedMutations()).toEqual([]);
  });

  it("Retry on an item already stuck from the old build now clears it", async () => {
    await logAndSync();
    server.rows.clear(); // deleted by the first DELETE long ago
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: SERVER_ID,
      operation: "delete",
      payload: {},
      endpoint: `/nutrition/entries/${SERVER_ID}`,
      method: "DELETE",
    });
    const [{ id }] = storage.getUncompletedMutations();
    storage.markMutationPermanentlyFailed(
      id,
      'HTTP 404: {"error":"entry_not_found"}',
    );
    expect(storage.getFailedExhaustedEntries()).toHaveLength(1);

    storage.resetFailedEntries([id]); // the Retry button
    await processSyncQueue(storage, auth, BASE);

    expect(storage.getFailedExhaustedEntries()).toEqual([]);
    expect(storage.getUncompletedMutations()).toEqual([]);
  });

  it("the whole race: the row comes back while its DELETE is unsent, is removed again, and only one DELETE is sent", async () => {
    await logAndSync();
    server.offline = true;
    deleteEntryCommand(deps(), SERVER_ID, DAY);
    await processSyncQueue(storage, auth, BASE); // the DELETE doesn't land

    // A refresh's GET answers with the day as the server still has it. The old
    // hook cached that as-is; it now keeps the removal while the DELETE waits.
    const stale = server.day();
    expect(stale.entriesBySlot.lunch.map((e) => e.id)).toEqual([SERVER_ID]);
    const shown = withQueuedEntryDeletes(storage, stale);
    expect(shown.entriesBySlot.lunch).toEqual([]);
    expect(shown.consumed.kcal).toBe(0);

    // Even if the row is on screen again (e.g. the cache was written before
    // this fix) and removed a second time, only one DELETE is queued.
    storage.cacheFuelToday(USER, DAY, stale);
    deleteEntryCommand(deps(), SERVER_ID, DAY);
    expect(
      storage.getUncompletedMutations().filter((m) => m.operation === "delete"),
    ).toHaveLength(1);

    server.offline = false;
    await processSyncQueue(storage, auth, BASE, AFTER_BACKOFF);
    expect(server.calls.filter((c) => c.method === "DELETE")).toHaveLength(2); // 1 offline try + 1 real
    expect(server.rows.size).toBe(0);
    expect(storage.getFailedExhaustedEntries()).toEqual([]);
    expect(storage.getUncompletedMutations()).toEqual([]);
  });

  it("does not queue a second DELETE while the first is in flight", async () => {
    await logAndSync();
    deleteEntryCommand(deps(), SERVER_ID, DAY);
    const [first] = storage.getUncompletedMutations();
    expect(storage.markMutationInFlight(first.id)).toBe(true);

    deleteEntryCommand(deps(), SERVER_ID, DAY);

    expect(storage.getUncompletedMutations().map((m) => m.id)).toEqual([
      first.id,
    ]);
  });

  it("an edit of an entry deleted elsewhere is dropped, not stuck (no recreate)", async () => {
    await logAndSync();
    server.rows.clear(); // removed on another device
    editEntryCommand(deps(), SERVER_ID, DAY, { servings: 2, kcal: 600 });

    await processSyncQueue(storage, auth, BASE);

    expect(server.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(server.calls.some((c) => c.url.endsWith("/batch"))).toBe(true); // only the original log
    expect(server.rows.size).toBe(0); // not recreated
    expect(storage.getFailedExhaustedEntries()).toEqual([]);
    expect(storage.getUncompletedMutations()).toEqual([]);
  });

  it("an edit after the entry's DELETE is queued is not sent (it could only 404)", async () => {
    await logAndSync();
    server.offline = true;
    deleteEntryCommand(deps(), SERVER_ID, DAY);
    editEntryCommand(deps(), SERVER_ID, DAY, { servings: 2 });

    expect(storage.getUncompletedMutations().map((m) => m.operation)).toEqual([
      "delete",
    ]);
  });

  it("deleting drops an unsent edit of the same entry", async () => {
    await logAndSync();
    server.offline = true;
    editEntryCommand(deps(), SERVER_ID, DAY, { servings: 2 });
    await processSyncQueue(storage, auth, BASE); // PUT doesn't land
    deleteEntryCommand(deps(), SERVER_ID, DAY);

    expect(storage.getUncompletedMutations().map((m) => m.operation)).toEqual([
      "delete",
    ]);
  });

  it("deleting an entry whose create is permanently failed cancels the create and sends nothing", () => {
    const entry = logEntryCommand(deps(), {
      mealSlot: "lunch",
      servings: 1,
      kcal: 300,
      loggedAt: `${DAY}T12:00:00.000Z`,
    });
    const [create] = storage.getUncompletedMutations();
    storage.markMutationPermanentlyFailed(create.id, "HTTP 400: bad");

    deleteEntryCommand(deps(), entry.id, DAY);

    expect(storage.getUncompletedMutations()).toEqual([]);
    expect(storage.getFailedExhaustedEntries()).toEqual([]);
  });
});

describe("isGoneNutritionEntryWrite", () => {
  const del = {
    entityType: "nutrition_entry",
    method: "DELETE",
    endpoint: `/nutrition/entries/${SERVER_ID}`,
  } as const;
  const gone = JSON.stringify({ error: "entry_not_found" });

  it("matches a DELETE or PUT of a server id answered 404 entry_not_found", () => {
    expect(isGoneNutritionEntryWrite(del, 404, gone)).toBe(true);
    expect(
      isGoneNutritionEntryWrite({ ...del, method: "PUT" }, 404, gone),
    ).toBe(true);
  });

  it("leaves every other failure to the ordinary path", () => {
    expect(isGoneNutritionEntryWrite(del, 404, '{"error":"not_found"}')).toBe(
      false,
    );
    expect(isGoneNutritionEntryWrite(del, 404, "<html>")).toBe(false);
    expect(isGoneNutritionEntryWrite(del, 404, "null")).toBe(false);
    expect(isGoneNutritionEntryWrite(del, 400, gone)).toBe(false);
    expect(
      isGoneNutritionEntryWrite({ ...del, method: "POST" }, 404, gone),
    ).toBe(false);
    expect(
      isGoneNutritionEntryWrite({ ...del, entityType: "recipe" }, 404, gone),
    ).toBe(false);
    expect(
      isGoneNutritionEntryWrite(
        { ...del, endpoint: "/nutrition/entries/local-abc" },
        404,
        gone,
      ),
    ).toBe(false);
  });
});

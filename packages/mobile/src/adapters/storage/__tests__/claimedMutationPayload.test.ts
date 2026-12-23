import { DatabaseSync } from "node:sqlite";
import { InMemoryStorageAdapter } from "./in-memory-storage.adapter";
import { SQLiteStorageAdapter } from "../sqlite.adapter";

describe("updateClaimedMutationPayload", () => {
  it("SQLite: rewrites only the row being sent", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE sync_queue (id INTEGER PRIMARY KEY, payload TEXT, status TEXT, updated_at TEXT);
      INSERT INTO sync_queue VALUES (1, '1', 'in_flight', ''), (2, '2', 'pending', ''), (3, '3', 'completed', '');
    `);
    const adapter = new SQLiteStorageAdapter();
    Object.assign(adapter, {
      db: {
        runSync: (q: string, p: (string | number)[]) => db.prepare(q).run(...p),
      },
    });
    for (const id of [1, 2, 3])
      adapter.updateClaimedMutationPayload(id, { new: true });
    expect(
      db
        .prepare("SELECT payload FROM sync_queue ORDER BY id")
        .all()
        .map((r) => r.payload),
    ).toEqual(['{"new":true}', "2", "3"]);
  });

  it("the test double does the same", () => {
    const storage = new InMemoryStorageAdapter();
    storage.enqueueMutation({
      entityType: "water_log",
      entityId: "2026-06-21",
      operation: "update",
      payload: { a: 1 },
      endpoint: "/x",
      method: "PATCH",
    });
    const { id } = storage.getPendingMutations()[0]!;
    storage.updateClaimedMutationPayload(id, { a: 2 });
    expect(storage.getMutationById(id)?.payload).toBe('{"a":1}');
    storage.markMutationInFlight(id);
    storage.updateClaimedMutationPayload(id, { a: 2 });
    expect(storage.getMutationById(id)?.payload).toBe('{"a":2}');
  });
});

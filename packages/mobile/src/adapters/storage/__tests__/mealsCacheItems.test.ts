/** @jest-environment node */
/**
 * PER-177 (Inspector lead): a `GET /meals` list write (`cacheMeals`, items
 * omitted) must not wipe the item detail `GET /meals/:id` cached (`cacheMeal`).
 * Both storage adapters keep a meal's cached items when its list payload has
 * none; a detail write still replaces them.
 */
import { DatabaseSync } from "node:sqlite";
import type { StoragePort } from "@/domain/ports/storage.port";
import type { Food, Meal } from "@/domain/models/nutrition";
import { InMemoryStorageAdapter } from "./in-memory-storage.adapter";
import { SQLiteStorageAdapter } from "../sqlite.adapter";

function sqliteAdapter(): StoragePort {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE cached_meals (user_id TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, synced_at TEXT NOT NULL, PRIMARY KEY (user_id, id));
    CREATE TABLE cached_foods (id TEXT PRIMARY KEY, barcode TEXT, payload TEXT NOT NULL, synced_at TEXT NOT NULL);
  `);
  type P = (string | number | null)[];
  const adapter = new SQLiteStorageAdapter();
  Object.assign(adapter, {
    db: {
      getAllSync: (q: string, p: P = []) => db.prepare(q).all(...p),
      getFirstSync: (q: string, p: P = []) => db.prepare(q).get(...p) ?? null,
      runSync: (q: string, p: P = []) => db.prepare(q).run(...p),
      execSync: (q: string) => db.exec(q),
      withTransactionSync: (fn: () => void) => fn(),
    },
  });
  return adapter;
}

const bagel: Food = {
  id: "f1",
  name: "Bagel",
  brand: null,
  barcode: null,
  kcal: 230,
  proteinG: 8.9,
  carbsG: 46,
  fatG: 1.2,
  servingSize: 1,
  servingUnit: "bagel",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
};

const meal = (over: Partial<Meal> = {}): Meal => ({
  id: "m1",
  userId: "u1",
  name: "Bagel breakfast",
  photoUrl: null,
  totalKcal: 526,
  totalProteinG: 34,
  totalCarbsG: 48,
  totalFatG: 21,
  items: [],
  ...over,
});

const detail = meal({
  items: [
    {
      id: "mi1",
      foodId: "f1",
      recipeId: null,
      servings: 1,
      sortOrder: 0,
      food: bagel,
      recipe: null,
    },
  ],
});

describe.each([
  ["SQLite", sqliteAdapter],
  ["in-memory", () => new InMemoryStorageAdapter() as StoragePort],
])("meals cache keeps item detail (%s)", (_name, make) => {
  it("a list write after the detail keeps the meal's items, and takes the list's other fields", () => {
    const s = make();
    s.cacheMeal("u1", detail);
    s.cacheFoods([bagel]);
    s.cacheMeals("u1", [meal({ name: "Bagel brunch" })]);
    const [m] = s.getCachedMeals("u1");
    expect(m?.name).toBe("Bagel brunch");
    expect(m?.items).toEqual(detail.items);
    // Read again later (offline): still there, and the food cache too.
    expect(s.getCachedMeals("u1")[0]?.items).toHaveLength(1);
    expect(s.getCachedFoodById("f1")?.name).toBe("Bagel");
  });

  it("a list write still drops meals that are gone and adds new ones without items", () => {
    const s = make();
    s.cacheMeal("u1", detail);
    s.cacheMeals("u1", [meal({ id: "m2", name: "Oats" })]);
    expect(s.getCachedMeals("u1").map((m) => [m.id, m.items])).toEqual([
      ["m2", []],
    ]);
  });

  it("a list payload that does carry items wins", () => {
    const s = make();
    s.cacheMeal("u1", detail);
    const changed = meal({
      items: [{ ...detail.items[0]!, id: "mi9", servings: 2 }],
    });
    s.cacheMeals("u1", [changed]);
    expect(s.getCachedMeals("u1")[0]?.items.map((i) => i.id)).toEqual(["mi9"]);
  });

  it("a re-fetched detail whose items changed on the server replaces them", () => {
    const s = make();
    s.cacheMeal("u1", detail);
    s.cacheMeals("u1", [meal()]);
    s.cacheMeal(
      "u1",
      meal({ items: [{ ...detail.items[0]!, id: "mi2", servings: 3 }] }),
    );
    expect(
      s.getCachedMeals("u1")[0]?.items.map((i) => [i.id, i.servings]),
    ).toEqual([["mi2", 3]]);
  });

  it("keeps items per user", () => {
    const s = make();
    s.cacheMeal("u1", detail);
    s.cacheMeals("u2", [meal({ userId: "u2" })]);
    expect(s.getCachedMeals("u2")[0]?.items).toEqual([]);
    expect(s.getCachedMeals("u1")[0]?.items).toHaveLength(1);
  });
});

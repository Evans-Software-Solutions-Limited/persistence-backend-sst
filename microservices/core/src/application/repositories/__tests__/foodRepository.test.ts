/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@persistence/db/client", () => ({
  getDb: vi.fn(),
}));

import { PgDialect } from "drizzle-orm/pg-core";
import { getDb } from "@persistence/db/client";
import { FoodRepository } from "../foodRepository";

const rawFood = {
  id: "f1",
  name: "Oats",
  brand: "Quaker",
  barcode: "123",
  kcal: "150",
  proteinG: "5",
  carbsG: "27",
  fatG: "3",
  servingSize: "40",
  servingUnit: "g",
  source: "openfoodfacts",
  createdBy: null,
  createdAt: new Date(),
};

function selectLimitChain(resolved: unknown) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(resolved),
      }),
    }),
  };
}
function searchChain(resolved: unknown) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        orderBy: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(resolved),
        }),
      }),
    }),
  };
}

describe("FoodRepository", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("getById", () => {
    it("returns a parsed FoodDTO (numerics as numbers)", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(selectLimitChain([rawFood])),
      });
      const out = await new FoodRepository().getById("f1", "u1");
      expect(out?.kcal).toBe(150);
      expect(typeof out?.kcal).toBe("number");
      expect(out?.servingSize).toBe(40);
    });
    it("returns null when not found / not visible to the caller", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(selectLimitChain([])),
      });
      expect(await new FoodRepository().getById("nope", "u1")).toBeNull();
    });

    // Data-isolation guard (Recipes AI). getDb is mocked, so the WHERE never
    // executes — render the captured predicate to SQL and assert the privacy
    // boundary is "own row OR the curated openfoodfacts catalogue", NOT the
    // over-broad "anything except source='user'" (which would leak another
    // user's private ai_recognized food by id). Same predicate backs
    // getByIds/getByBarcode.
    it("scopes visibility to own foods + the curated catalogue only (excludes others' ai_recognized)", async () => {
      let capturedWhere: unknown;
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockImplementation((w: unknown) => {
              capturedWhere = w;
              return { limit: vi.fn().mockResolvedValue([]) };
            }),
          }),
        }),
      });
      await new FoodRepository().getById("f1", "u1");
      const rendered = new PgDialect().sqlToQuery(capturedWhere as any);
      expect(rendered.params).toContain("openfoodfacts");
      expect(rendered.params).toContain("u1");
      expect(rendered.params).toContain(true);
      // The old, leaky predicate bound the string 'user' (source <> 'user').
      expect(rendered.params).not.toContain("user");
    });
  });

  // getByBarcode scopes (or: own / shareable) + orders before limit.
  const barcodeChain = (resolved: unknown) => ({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        orderBy: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(resolved),
        }),
      }),
    }),
  });

  describe("getByBarcode", () => {
    it("returns the matching food", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(barcodeChain([rawFood])),
      });
      const out = await new FoodRepository().getByBarcode("123", "u1");
      expect(out?.barcode).toBe("123");
    });
    it("returns null on a cache miss", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(barcodeChain([])),
      });
      expect(await new FoodRepository().getByBarcode("999", "u1")).toBeNull();
    });

    it("recognises a quarantined OFF barcode without returning the food", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(selectLimitChain([{ id: "f1" }])),
      });
      expect(await new FoodRepository().hasInvalidOffBarcode("01851960")).toBe(
        true,
      );
    });
  });

  describe("search", () => {
    it("maps rows to DTOs", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(searchChain([rawFood])),
      });
      const out = await new FoodRepository().search("oat", "u1", "en-GB");
      expect(out).toHaveLength(1);
      expect(out[0].kcal).toBe(150);
    });
  });

  describe("create", () => {
    it("stringifies numerics, stamps createdBy + source, returns the DTO", async () => {
      const valuesSpy = vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([rawFood]),
      });
      (getDb as any).mockReturnValue({
        insert: vi.fn().mockReturnValue({ values: valuesSpy }),
      });
      const out = await new FoodRepository().create("u1", {
        name: "Oats",
        kcal: 150,
        proteinG: 5,
        carbsG: 27,
        fatG: 3,
        servingSize: 40,
        servingUnit: "g",
      });
      expect(out.id).toBe("f1");
      const passed = valuesSpy.mock.calls[0][0];
      expect(passed.kcal).toBe("150");
      expect(passed.createdBy).toBe("u1");
      expect(passed.source).toBe("user");
    });
  });

  describe("getByIds", () => {
    it("returns [] without querying for an empty id list", async () => {
      const select = vi.fn();
      (getDb as any).mockReturnValue({ select });
      expect(await new FoodRepository().getByIds([], "u1")).toEqual([]);
      expect(select).not.toHaveBeenCalled();
    });
    it("maps matched rows", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue({
          from: () => ({ where: () => Promise.resolve([rawFood]) }),
        }),
      });
      const out = await new FoodRepository().getByIds(["f1"], "u1");
      expect(out[0].kcal).toBe(150);
    });
  });

  describe("upsertManyFromOff", () => {
    it("no-ops for an empty batch (no DB call)", async () => {
      const getDbSpy = getDb as any;
      getDbSpy.mockReturnValue({ insert: vi.fn() });
      expect(await new FoodRepository().upsertManyFromOff([])).toBe(0);
      expect(getDbSpy).not.toHaveBeenCalled();
    });

    it("bulk-upserts OFF rows on conflict and returns the count", async () => {
      const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
      const valuesSpy = vi.fn().mockReturnValue({ onConflictDoUpdate });
      (getDb as any).mockReturnValue({
        insert: vi.fn().mockReturnValue({ values: valuesSpy }),
      });
      const n = await new FoodRepository().upsertManyFromOff([
        {
          barcode: "123",
          name: "Oats",
          brand: "Quaker",
          kcal: 379,
          proteinG: 13,
          carbsG: 67,
          fatG: 8,
          servingSize: 100,
          servingUnit: "g",
          servingQuantity: 220,
          allergenTags: ["en:gluten"],
          categoryTags: ["en:breakfast-cereals"],
          localeTags: ["en:united-kingdom"],
          ingredientsAnalysisTags: null,
          nutritionDataValid: true,
          nutritionDataIssue: null,
          source: "openfoodfacts",
        },
      ]);
      expect(n).toBe(1);
      const passed = valuesSpy.mock.calls[0][0];
      expect(passed[0].source).toBe("openfoodfacts");
      expect(passed[0].createdBy).toBeNull();
      expect(passed[0].kcal).toBe("379");
      // Real pack serving is persisted as a numeric string.
      expect(passed[0].servingQuantity).toBe("220");
      // Conflict-targets the PARTIAL index so it can't overwrite user rows.
      const conflict = onConflictDoUpdate.mock.calls[0][0];
      expect(conflict.targetWhere).toBeDefined();
      expect(conflict.set.createdBy).toBeUndefined();
      expect(conflict.set.source).toBeUndefined();
      // The refresh updates serving_quantity too (so a re-seed backfills it).
      // getDb is mocked, so the raw `excluded.serving_quantity` SQL fragment
      // never hits Postgres — render it to guard the column name / mocked-DB
      // blind spot (reference_drizzle_groupby_param_bug).
      expect(conflict.set.servingQuantity).toBeDefined();
      const renderedSet = new PgDialect().sqlToQuery(
        conflict.set.servingQuantity as any,
      );
      expect(renderedSet.sql).toContain("serving_quantity");
    });

    // ⚠ These three lines ARE the Mealprint backfill (spec-26 § 2.1). The tag
    // columns land NULL on all ~144k already-seeded rows and the values exist
    // only in the OFF dump, so the ONLY route to populating them is re-running
    // the seed and having the conflict branch refresh them. Drop them from the
    // `set` and the re-seed becomes a silent no-op, leaving every curated food
    // permanently excluded from allergen-filtered candidate pools — a failure
    // that presents as "Mealprint can't find anything I can eat" and points
    // nowhere near here.
    it("carries the Mealprint tag columns on insert AND refreshes them on conflict", async () => {
      const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
      const valuesSpy = vi.fn().mockReturnValue({ onConflictDoUpdate });
      (getDb as any).mockReturnValue({
        insert: vi.fn().mockReturnValue({ values: valuesSpy }),
      });
      await new FoodRepository().upsertManyFromOff([
        {
          barcode: "123",
          name: "Oats",
          brand: "Quaker",
          kcal: 379,
          proteinG: 13,
          carbsG: 67,
          fatG: 8,
          servingSize: 100,
          servingUnit: "g",
          servingQuantity: 220,
          allergenTags: ["en:gluten"],
          categoryTags: ["en:breakfast-cereals"],
          localeTags: ["en:united-kingdom"],
          ingredientsAnalysisTags: null,
          nutritionDataValid: true,
          nutritionDataIssue: null,
          source: "openfoodfacts",
        },
      ]);

      const inserted = valuesSpy.mock.calls[0][0][0];
      expect(inserted.allergenTags).toEqual(["en:gluten"]);
      expect(inserted.categoryTags).toEqual(["en:breakfast-cereals"]);
      expect(inserted.localeTags).toEqual(["en:united-kingdom"]);

      const conflict = onConflictDoUpdate.mock.calls[0][0];
      for (const [field, column] of [
        ["allergenTags", "allergen_tags"],
        ["categoryTags", "category_tags"],
        ["localeTags", "locale_tags"],
      ] as const) {
        expect(conflict.set[field], field).toBeDefined();
        // Rendered, not merely present: `getDb` is mocked, so a typo'd column
        // name in the raw `excluded.…` fragment would never reach Postgres in a
        // unit test (the mocked-getDb blind spot).
        const rendered = new PgDialect().sqlToQuery(conflict.set[field] as any);
        expect(rendered.sql, field).toContain(`excluded.${column}`);
      }
    });

    it("writes a NULL allergenTags through as SQL NULL, not an empty array", async () => {
      // The two encodings mean opposite things (`offMapper.mapOffAllergenTags`),
      // and the repository must not normalise one into the other on its way past.
      const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
      const valuesSpy = vi.fn().mockReturnValue({ onConflictDoUpdate });
      (getDb as any).mockReturnValue({
        insert: vi.fn().mockReturnValue({ values: valuesSpy }),
      });
      await new FoodRepository().upsertManyFromOff([
        {
          barcode: "555",
          name: "Unanalysed Thing",
          brand: null,
          kcal: 100,
          proteinG: 1,
          carbsG: 2,
          fatG: 3,
          servingSize: 100,
          servingUnit: "g",
          servingQuantity: null,
          allergenTags: null,
          categoryTags: null,
          localeTags: null,
          ingredientsAnalysisTags: null,
          nutritionDataValid: true,
          nutritionDataIssue: null,
          source: "openfoodfacts",
        },
      ]);
      const inserted = valuesSpy.mock.calls[0][0][0];
      expect(inserted.allergenTags).toBeNull();
      expect(inserted.categoryTags).toBeNull();
      expect(inserted.localeTags).toBeNull();
    });

    it("persists a null servingQuantity when OFF omits the serving", async () => {
      const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
      const valuesSpy = vi.fn().mockReturnValue({ onConflictDoUpdate });
      (getDb as any).mockReturnValue({
        insert: vi.fn().mockReturnValue({ values: valuesSpy }),
      });
      await new FoodRepository().upsertManyFromOff([
        {
          barcode: "999",
          name: "Mystery",
          brand: null,
          kcal: 100,
          proteinG: 1,
          carbsG: 2,
          fatG: 3,
          servingSize: 100,
          servingUnit: "g",
          servingQuantity: null,
          allergenTags: ["en:gluten"],
          categoryTags: ["en:breakfast-cereals"],
          localeTags: ["en:united-kingdom"],
          ingredientsAnalysisTags: null,
          nutritionDataValid: true,
          nutritionDataIssue: null,
          source: "openfoodfacts",
        },
      ]);
      expect(valuesSpy.mock.calls[0][0][0].servingQuantity).toBeNull();
    });
  });
});

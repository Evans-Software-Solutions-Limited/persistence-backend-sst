/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));
import { getDb } from "@persistence/db/client";
import { MealRepository } from "../mealRepository";

const mealRow = {
  id: "m1",
  userId: "u1",
  name: "Usual lunch",
  photoUrl: null,
  totalKcal: "650",
  totalProteinG: "40",
  totalCarbsG: "70",
  totalFatG: "20",
  createdAt: new Date(),
};
const itemRow = {
  id: "mi1",
  mealId: "m1",
  foodId: "f1",
  recipeId: null,
  servings: "2",
  sortOrder: 0,
};

const mealLookup = (rows: unknown) => ({
  from: () => ({ where: () => ({ limit: () => Promise.resolve(rows) }) }),
});
const itemLookup = (rows: unknown) => ({
  from: () => ({ where: () => Promise.resolve(rows) }),
});

describe("MealRepository", () => {
  beforeEach(() => vi.clearAllMocks());

  it("getById returns null when missing / not owned", async () => {
    (getDb as any).mockReturnValue({
      select: vi.fn().mockReturnValueOnce(mealLookup([])),
    });
    expect(await new MealRepository().getById("m1", "u1")).toBeNull();
  });

  it("getById returns the meal with parsed totals + sorted items", async () => {
    (getDb as any).mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce(mealLookup([mealRow]))
        .mockReturnValueOnce(
          itemLookup([
            { ...itemRow, id: "mi2", sortOrder: 1 },
            { ...itemRow, sortOrder: 0 },
          ]),
        ),
    });
    const out = await new MealRepository().getById("m1", "u1");
    expect(out?.totalKcal).toBe(650);
    expect(out?.items.map((i) => i.id)).toEqual(["mi1", "mi2"]);
    expect(out?.items[0].servings).toBe(2);
  });

  describe("getDetail (PER-177)", () => {
    const foodRow = {
      id: "f1",
      name: "Bagel",
      brand: null,
      barcode: null,
      kcal: "230",
      proteinG: "8.9",
      carbsG: "46",
      fatG: "1.2",
      servingSize: "85",
      servingUnit: "g",
      servingQuantity: null,
      source: "openfoodfacts",
      createdBy: null,
    };
    const recipeRow = {
      id: "r1",
      name: "Protein oats",
      servings: "2",
      totalKcal: "840",
      totalProteinG: "64",
      totalCarbsG: null,
      totalFatG: "16",
    };
    const sourceLookup = (rows: unknown, whereSpy = vi.fn()) => ({
      from: () => ({
        where: (cond: unknown) => {
          whereSpy(cond);
          return Promise.resolve(rows);
        },
      }),
    });

    it("returns null when the meal is missing / not owned", async () => {
      const select = vi.fn().mockReturnValueOnce(mealLookup([]));
      (getDb as any).mockReturnValue({ select });
      expect(await new MealRepository().getDetail("m1", "u1")).toBeNull();
      expect(select).toHaveBeenCalledTimes(1);
    });

    it("attaches each item's food and recipe, null when the source is gone", async () => {
      const foodWhere = vi.fn();
      const recipeWhere = vi.fn();
      (getDb as any).mockReturnValue({
        select: vi
          .fn()
          .mockReturnValueOnce(mealLookup([mealRow]))
          .mockReturnValueOnce(
            itemLookup([
              { ...itemRow, id: "mi1", foodId: "f1", sortOrder: 0 },
              {
                ...itemRow,
                id: "mi2",
                foodId: null,
                recipeId: "r1",
                servings: "1",
                sortOrder: 1,
              },
              { ...itemRow, id: "mi3", foodId: "gone", sortOrder: 2 },
              {
                ...itemRow,
                id: "mi4",
                foodId: null,
                recipeId: "not-mine",
                sortOrder: 3,
              },
              {
                ...itemRow,
                id: "mi5",
                foodId: null,
                recipeId: null,
                sortOrder: 4,
              },
            ]),
          )
          .mockReturnValueOnce(sourceLookup([foodRow], foodWhere))
          .mockReturnValueOnce(sourceLookup([recipeRow], recipeWhere)),
      });
      const out = await new MealRepository().getDetail("m1", "u1");
      expect(foodWhere).toHaveBeenCalledTimes(1);
      expect(recipeWhere).toHaveBeenCalledTimes(1);
      const [food, recipe, goneFood, otherRecipe, neither] = out!.items;
      expect(food.food).toMatchObject({
        id: "f1",
        name: "Bagel",
        kcal: 230,
        carbsG: 46,
        fatG: 1.2,
        proteinG: 8.9,
        servingSize: 85,
        servingUnit: "g",
      });
      expect(food.recipe).toBeNull();
      expect(recipe.recipe).toEqual({
        id: "r1",
        name: "Protein oats",
        servings: 2,
        totalKcal: 840,
        totalProteinG: 64,
        totalCarbsG: null,
        totalFatG: 16,
      });
      expect(recipe.food).toBeNull();
      expect(goneFood.food).toBeNull();
      expect(otherRecipe.recipe).toBeNull();
      expect(neither.food).toBeNull();
      expect(neither.recipe).toBeNull();
    });

    it("skips the source lookups when the meal has no items", async () => {
      const select = vi
        .fn()
        .mockReturnValueOnce(mealLookup([mealRow]))
        .mockReturnValueOnce(itemLookup([]));
      (getDb as any).mockReturnValue({ select });
      const out = await new MealRepository().getDetail("m1", "u1");
      expect(out?.items).toEqual([]);
      expect(select).toHaveBeenCalledTimes(2);
    });
  });

  it("list maps rows without items, with each meal's itemCount", async () => {
    (getDb as any).mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              orderBy: () =>
                Promise.resolve([mealRow, { ...mealRow, id: "m2" }]),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: () => ({
            innerJoin: () => ({
              where: () => ({
                groupBy: () => Promise.resolve([{ mealId: "m1", n: "3" }]),
              }),
            }),
          }),
        }),
    });
    const out = await new MealRepository().list("u1");
    expect(out[0].items).toEqual([]);
    expect(out[0].totalProteinG).toBe(40);
    expect(out.map((m) => m.itemCount)).toEqual([3, 0]);
  });

  it("list with no meals skips the count", async () => {
    const select = vi.fn().mockReturnValueOnce({
      from: () => ({ where: () => ({ orderBy: () => Promise.resolve([]) }) }),
    });
    (getDb as any).mockReturnValue({ select });
    expect(await new MealRepository().list("u1")).toEqual([]);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("create inserts meal + items in a tx and returns the hydrated meal", async () => {
    const itemValuesSpy = vi.fn().mockReturnValue({
      returning: () => Promise.resolve([itemRow]),
    });
    const tx = {
      select: vi.fn().mockReturnValue({
        from: () => ({
          where: () => ({ for: () => Promise.resolve([{ id: "f1" }]) }),
        }),
      }),
      insert: vi
        .fn()
        .mockReturnValueOnce({
          values: () => ({ returning: () => Promise.resolve([{ id: "m1" }]) }),
        })
        .mockReturnValueOnce({ values: itemValuesSpy }),
    };
    (getDb as any).mockReturnValue({
      transaction: (cb: any) => cb(tx),
    });
    const out = await new MealRepository().create(
      "u1",
      {
        name: "Usual lunch",
        items: [{ foodId: "f1", servings: 2, sortOrder: 0 }],
      },
      { kcal: 650, proteinG: 40, carbsG: 70, fatG: 20 },
    );
    expect(out.id).toBe("m1");
    expect(itemValuesSpy).toHaveBeenCalled();
  });

  it("rolls back before insert when a linked source is unavailable", async () => {
    const insert = vi.fn();
    const tx = {
      select: vi.fn().mockReturnValue({
        from: () => ({
          where: () => ({ for: () => Promise.resolve([]) }),
        }),
      }),
      insert,
    };
    (getDb as any).mockReturnValue({ transaction: (cb: any) => cb(tx) });

    await expect(
      new MealRepository().create(
        "u1",
        {
          name: "Bad",
          items: [{ foodId: "f1", servings: 1, sortOrder: 0 }],
        },
        { kcal: 1, proteinG: 1, carbsG: 1, fatG: 1 },
      ),
    ).rejects.toMatchObject({
      message: "nutrition_source_unavailable",
      items: ["food:f1"],
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it("locks and rejects a recipe whose nested OFF food is quarantined", async () => {
    const insert = vi.fn();
    const tx = {
      select: vi
        .fn()
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({ for: () => Promise.resolve([{ id: "r1" }]) }),
          }),
        })
        .mockReturnValueOnce({
          from: () => ({
            innerJoin: () => ({
              where: () => ({
                for: () =>
                  Promise.resolve([
                    {
                      id: "off-1",
                      recipeId: "r1",
                      nutritionDataValid: false,
                    },
                  ]),
              }),
            }),
          }),
        }),
      insert,
    };
    (getDb as any).mockReturnValue({ transaction: (cb: any) => cb(tx) });

    await expect(
      new MealRepository().create(
        "u1",
        {
          name: "Bad recipe meal",
          items: [{ recipeId: "r1", servings: 1, sortOrder: 0 }],
        },
        { kcal: 1, proteinG: 1, carbsG: 1, fatG: 1 },
      ),
    ).rejects.toMatchObject({
      message: "nutrition_source_unavailable",
      items: ["recipe:r1"],
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it("update returns null when not owned", async () => {
    (getDb as any).mockReturnValue({
      update: () => ({
        set: () => ({
          where: () => ({ returning: () => Promise.resolve([]) }),
        }),
      }),
    });
    expect(
      await new MealRepository().update("m1", "other", { name: "x" }),
    ).toBeNull();
  });

  it("delete returns true on a row match", async () => {
    (getDb as any).mockReturnValue({
      delete: () => ({
        where: () => ({ returning: () => Promise.resolve([mealRow]) }),
      }),
    });
    expect(await new MealRepository().delete("m1", "u1")).toBe(true);
  });
});

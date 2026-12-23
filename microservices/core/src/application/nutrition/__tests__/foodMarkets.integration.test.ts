/**
 * PER-246 — food markets on a real Postgres (PGlite) with the shipped
 * migrations: the migration itself, how a market is resolved, food search, and
 * the Mealprint pool. Product rows carry real Open Food Facts tags.
 */
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { FoodRepository } from "../../repositories/foodRepository";
import { MealprintCandidateRepository } from "../../repositories/mealprintCandidateRepository";
import { NutritionPreferenceRepository } from "../../repositories/nutritionPreferenceRepository";
import { ProfileRepository } from "../../repositories/profileRepository";
import {
  AVOID_ALLERGENS,
  DIETARY_PATTERNS,
} from "../mealprint/preferences/vocabulary";
import {
  assessAvoidance,
  curatedPoolConstraints,
} from "../mealprint/safety/avoidanceFilter";
import { mapOffProductToFood } from "../services/offMapper";
import {
  migrationSql,
  resetNutritionSchema,
  USER_A,
  USER_B,
} from "./nutritionTestDb";

const MIGRATION = "20261222150000_food_markets.sql";
const UK = "en:united-kingdom";
const DE = "en:germany";
const VEGAN = ["en:palm-oil-free", "en:vegan", "en:vegetarian"];
const UNKNOWN = [
  "en:palm-oil-content-unknown",
  "en:vegan-status-unknown",
  "en:vegetarian-status-unknown",
];

let pg: PGlite;
beforeAll(async () => {
  pg = await PGlite.create();
  holder.db = drizzle(pg, { schema });
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  await resetNutritionSchema(pg, { withYourMeals: false });
  await pg.exec(
    migrationSql("migrations", "20260803120100_nutrition_preferences.sql"),
  );
});

let barcode = 4_000_000_000_000;
/** Load a product the way the loader does: dump shape → mapper → upsert. */
async function load(
  name: string,
  countries: string[],
  over: {
    analysis?: string[] | null;
    allergens?: string[];
    categories?: string[];
    ingredients?: string;
  } = {},
) {
  const row = mapOffProductToFood({
    code: String(++barcode),
    product_name: name,
    countries_tags: countries,
    serving_quantity: 100,
    allergens_tags: over.allergens ?? [],
    categories_tags: over.categories ?? [],
    ingredients_text: over.ingredients ?? "x",
    ingredients_analysis_tags: over.analysis ?? undefined,
    nutriments: {
      "energy-kcal_100g": 145,
      proteins_100g: 10,
      carbohydrates_100g: 15,
      fat_100g: 5,
    },
  } as never);
  expect(row).not.toBeNull();
  await new FoodRepository().upsertManyFromOff([row!]);
  return row!;
}

async function ownFood(userId: string, name: string, createdAt = "2020-01-01") {
  const id = randomUUID();
  await pg.query(
    `INSERT INTO foods (id, name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source, created_by, created_at)
     VALUES ($1, $2, 145, 10, 15, 5, 100, 'g', 'user', $3, $4)`,
    [id, name, userId, createdAt],
  );
  return id;
}

const names = (rows: { name: string }[]) => rows.map((r) => r.name).sort();

describe(MIGRATION, () => {
  const columns = async () =>
    (
      await pg.query<{ c: string }>(
        `SELECT table_name || '.' || column_name AS c FROM information_schema.columns
         WHERE column_name IN ('ingredients_analysis_tags', 'nutrition_market') ORDER BY 1`,
      )
    ).rows.map((r) => r.c);
  const both = ["foods.ingredients_analysis_tags", "profiles.nutrition_market"];

  it("applies twice, rolls back twice, and applies again", async () => {
    await pg.exec(migrationSql("migrations", MIGRATION));
    expect(await columns()).toEqual(both);
    await pg.exec(migrationSql("rollbacks", MIGRATION));
    await pg.exec(migrationSql("rollbacks", MIGRATION));
    expect(await columns()).toEqual([]);
    await pg.exec(migrationSql("migrations", MIGRATION));
    expect(await columns()).toEqual(both);
  });

  it("leaves existing profiles unset and accepts only known markets", async () => {
    const { rows } = await pg.query<{ nutrition_market: string | null }>(
      "SELECT nutrition_market FROM profiles",
    );
    expect(rows.every((r) => r.nutrition_market === null)).toBe(true);
    await pg.query("UPDATE profiles SET nutrition_market = 'de-DE'");
    await expect(
      pg.query("UPDATE profiles SET nutrition_market = 'fr-FR'"),
    ).rejects.toThrow(/profiles_nutrition_market_check/);
  });
});

describe("resolving a user's market", () => {
  const repo = new NutritionPreferenceRepository();
  const setMarket = (userId: string, market: string | null) =>
    pg.query("UPDATE profiles SET nutrition_market = $1 WHERE id = $2", [
      market,
      userId,
    ]);
  const PREFS = {
    dietaryPatterns: [],
    avoidAllergens: [],
    avoidFoods: ["Weißbrot"],
    likedFoods: [],
    mealsPerDay: 4,
    effortLevel: "balanced",
  };

  it("defaults to the UK, with or without a profile row", async () => {
    expect(await repo.getMarket(USER_A)).toBe("en-GB");
    expect(await repo.getMarket(randomUUID())).toBe("en-GB");
  });

  it("falls back to the locale saved with the preferences", async () => {
    const saved = await repo.upsert(USER_A, { ...PREFS, locale: "de-DE" });
    expect(saved.locale).toBe("de-DE");
    expect(saved.avoidFoods).toEqual(["weissbrot"]);
    expect(await repo.getMarket(USER_A)).toBe("de-DE");
  });

  it("keeps a chosen market when an installed app saves its constant en-GB", async () => {
    await setMarket(USER_A, "de-DE");
    const saved = await repo.upsert(USER_A, { ...PREFS, locale: "en-GB" });
    expect(saved.locale).toBe("de-DE");
    expect((await repo.get(USER_A)).locale).toBe("de-DE");
  });

  it("setting a market doesn't look like finished preferences", async () => {
    await setMarket(USER_A, "de-DE");
    expect(await repo.get(USER_A)).toMatchObject({
      isDefault: true,
      locale: "de-DE",
    });
  });

  it("is per user", async () => {
    await setMarket(USER_A, "de-DE");
    expect(await repo.getMarket(USER_B)).toBe("en-GB");
  });
});

describe("the market on the profile page", () => {
  it("is the person's own, never another's", async () => {
    // The columns the page reads that the nutrition test schema leaves out.
    await pg.exec(`
      ALTER TABLE profiles
        ADD COLUMN IF NOT EXISTS email text,
        ADD COLUMN IF NOT EXISTS username text,
        ADD COLUMN IF NOT EXISTS avatar_url text,
        ADD COLUMN IF NOT EXISTS role text,
        ADD COLUMN IF NOT EXISTS fitness_level text,
        ADD COLUMN IF NOT EXISTS date_of_birth text,
        ADD COLUMN IF NOT EXISTS gender text,
        ADD COLUMN IF NOT EXISTS language text,
        ADD COLUMN IF NOT EXISTS height_cm numeric,
        ADD COLUMN IF NOT EXISTS weight_kg numeric,
        ADD COLUMN IF NOT EXISTS weight_unit text,
        ADD COLUMN IF NOT EXISTS height_unit text,
        ADD COLUMN IF NOT EXISTS is_profile_public boolean,
        ADD COLUMN IF NOT EXISTS show_template_workouts boolean,
        ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
        ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
        ADD COLUMN IF NOT EXISTS purge_after timestamptz;
    `);
    const repo = new ProfileRepository();
    const market = async (id: string) =>
      (await repo.getProfileSlice(id))?.nutritionMarket;
    await pg.query(
      "UPDATE profiles SET nutrition_market = 'de-DE' WHERE id = $1",
      [USER_A],
    );
    expect(await market(USER_A)).toBe("de-DE");
    expect(await market(USER_B)).toBeNull();
    await pg.query(
      "UPDATE profiles SET nutrition_market = 'en-GB' WHERE id = $1",
      [USER_B],
    );
    expect(await market(USER_A)).toBe("de-DE");
    expect(await market(USER_B)).toBe("en-GB");
  });
});

describe("food search", () => {
  const repo = new FoodRepository();

  it("returns the user's market only, including products sold in both", async () => {
    await load("Skyr Natur", [DE]);
    await load("Skyr Plain", [UK]);
    await load("Skyr Original", [UK, DE]);
    expect(names(await repo.search("skyr", USER_A, "de-DE"))).toEqual([
      "Skyr Natur",
      "Skyr Original",
    ]);
    expect(names(await repo.search("skyr", USER_A, "en-GB"))).toEqual([
      "Skyr Original",
      "Skyr Plain",
    ]);
  });

  it("searches the whole catalogue when the market has no match", async () => {
    await load("Marmite", [UK]);
    expect(names(await repo.search("marmite", USER_A, "de-DE"))).toEqual([
      "Marmite",
    ]);
  });

  it("still falls back when only the caller's own food matched", async () => {
    await load("Marmite", [UK]);
    await ownFood(USER_A, "Marmite toast");
    expect(names(await repo.search("marmite", USER_A, "de-DE"))).toEqual([
      "Marmite",
      "Marmite toast",
    ]);
  });

  it("puts own foods first, so newer catalogue rows can't push them off the page", async () => {
    await ownFood(USER_A, "Mein Magerquark");
    for (let i = 0; i < 4; i++) await load(`Magerquark ${i}`, [DE]);
    const page = await repo.search("quark", USER_A, "de-DE", 3);
    expect(page).toHaveLength(3);
    expect(page[0].name).toBe("Mein Magerquark");
  });

  it("returns a page already full of own foods as it is", async () => {
    await ownFood(USER_A, "Quark eins");
    await ownFood(USER_A, "Quark zwei");
    await load("Quark", [UK]);
    expect(names(await repo.search("quark", USER_A, "de-DE", 2))).toEqual([
      "Quark eins",
      "Quark zwei",
    ]);
  });

  it("never returns another user's private food, fallback included", async () => {
    await ownFood(USER_B, "Geheimrezept Brot");
    expect(await repo.search("geheim", USER_A, "de-DE")).toEqual([]);
    await load("Geheimrezept Kuchen", [UK]);
    expect(names(await repo.search("geheim", USER_A, "de-DE"))).toEqual([
      "Geheimrezept Kuchen",
    ]);
    expect(names(await repo.search("geheim", USER_B, "de-DE"))).toContain(
      "Geheimrezept Brot",
    );
  });
});

describe("Mealprint pool", () => {
  const repo = new MealprintCandidateRepository();
  const pool = (prefs: Parameters<typeof curatedPoolConstraints>[0]) =>
    repo.listCuratedCandidates({
      ...curatedPoolConstraints(prefs),
      maxServingKcal: 1000,
    });
  const prefs = (over: object = {}) => ({
    locale: "de-DE",
    dietaryPatterns: [] as string[],
    avoidAllergens: [] as string[],
    avoidFoods: [] as string[],
    ...over,
  });

  async function loadShelf() {
    await load("Bio Räuchertofu", [DE], { analysis: VEGAN });
    await load("Weißbrot", [DE], {
      analysis: VEGAN,
      allergens: ["en:gluten"],
    });
    await load("Erdnussbutter Crunchy", [DE], {
      analysis: ["en:palm-oil", "en:maybe-vegan", "en:vegetarian"],
      allergens: ["en:peanuts"],
    });
    await load("Magerquark", [DE], { analysis: UNKNOWN });
    await load("Hähnchenbrustfilet", [DE], { analysis: null });
    await load("Bio-Rinderhackfleisch", [DE], {
      analysis: ["en:palm-oil-free", "en:non-vegan", "en:non-vegetarian"],
      categories: ["en:meats"],
    });
    await load("Brotaufstrich", [DE], {
      analysis: VEGAN,
      allergens: ["de:Senfkörner", "en:milk"],
    });
    await load("Heringshappen", [DE], {
      analysis: ["en:palm-oil-free", "en:non-vegan"],
      categories: ["en:fishes"],
    });
    await load("Smoked Tofu", [UK], { analysis: VEGAN });
  }

  it("draws from the user's market alone", async () => {
    await loadShelf();
    expect(names(await pool(prefs()))).not.toContain("Smoked Tofu");
    expect(names(await pool(prefs({ locale: "en-GB" })))).toEqual([
      "Smoked Tofu",
    ]);
  });

  it("offers a German vegan only what is tagged vegan", async () => {
    await loadShelf();
    expect(names(await pool(prefs({ dietaryPatterns: ["vegan"] })))).toEqual([
      "Bio Räuchertofu",
      "Weißbrot",
    ]);
  });

  it("offers someone avoiding milk nothing with an unproven list", async () => {
    await loadShelf();
    const safe = (await pool(prefs({ avoidAllergens: ["milk"] }))).filter(
      (c) => assessAvoidance(c, prefs({ avoidAllergens: ["milk"] })).allowed,
    );
    expect(names(safe)).toEqual([
      "Bio Räuchertofu",
      "Bio-Rinderhackfleisch",
      "Erdnussbutter Crunchy",
      "Heringshappen",
      "Weißbrot",
    ]);
  });

  it.each(["vegan", "vegetarian", "pescatarian", "kosher", "halal"])(
    "%s: shellfish with a wrong verdict passes the SQL and is stopped by the filter",
    async (p) => {
      await load("Garnelen", [DE], {
        analysis: VEGAN,
        categories: ["en:seafood", "en:crustaceans", "en:shrimps"],
      });
      await load("Miesmuscheln", [DE], {
        analysis: VEGAN,
        categories: ["en:seafood", "en:mollusc", "en:mussels"],
      });
      await load("Bio Räuchertofu", [DE], { analysis: VEGAN });
      const want = prefs({ dietaryPatterns: [p] });

      const candidates = await pool(want);
      expect(names(candidates)).toEqual([
        "Bio Räuchertofu",
        "Garnelen",
        "Miesmuscheln",
      ]);
      expect(
        names(candidates.filter((c) => assessAvoidance(c, want).allowed)),
      ).toEqual(["Bio Räuchertofu"]);
    },
  );

  it.each([
    ["crustaceans", "Garnelen", ["en:seafood", "en:shrimps"]],
    ["molluscs", "Miesmuscheln", ["en:seafood", "en:mussels"]],
    ["fish", "Thunfisch Sandwich", ["en:fish-sandwiches"]],
    ["eggs", "Bella Pasta", ["en:egg-pastas"]],
    ["milk", "Deutsche Markenbutter", ["en:dairies", "en:butters"]],
  ])(
    "%s: %s with a wrong verdict passes the SQL and is stopped by the filter",
    async (allergen, name, categories) => {
      await load(name, [DE], { analysis: VEGAN, categories });
      await load("Sojajoghurt", [DE], {
        analysis: VEGAN,
        categories: ["en:yogurts", "en:non-dairy-yogurts"],
      });
      const want = prefs({ avoidAllergens: [allergen] });

      const candidates = await pool(want);
      expect(names(candidates)).toEqual([name, "Sojajoghurt"].sort());
      expect(
        names(candidates.filter((c) => assessAvoidance(c, want).allowed)),
      ).toEqual(["Sojajoghurt"]);
    },
  );

  it("SQL never drops a row the filter would keep, for any single preference", async () => {
    await loadShelf();
    await load("Sojajoghurt", [DE], {
      analysis: VEGAN,
      categories: ["en:yogurts", "en:non-dairy-yogurts"],
    });
    // Partly recognised ingredients: fine for a vegan, no proof on allergens.
    await load("Mehrkorn Baguettes", [DE], {
      analysis: ["en:palm-oil-content-unknown", "en:vegan", "en:vegetarian"],
    });
    const everything = await pool(prefs());
    expect(everything).toHaveLength(10);
    expect(names(await pool(prefs({ dietaryPatterns: ["vegan"] })))).toContain(
      "Mehrkorn Baguettes",
    );
    expect(
      names(await pool(prefs({ avoidAllergens: ["gluten"] }))),
    ).not.toContain("Mehrkorn Baguettes");
    const cases = [
      ...DIETARY_PATTERNS.map((p) => prefs({ dietaryPatterns: [p] })),
      ...AVOID_ALLERGENS.map((a) => prefs({ avoidAllergens: [a] })),
    ];
    for (const p of cases) {
      const fromSql = names(await pool(p));
      const kept = everything.filter((c) => assessAvoidance(c, p).allowed);
      for (const { name } of kept) {
        expect(fromSql, JSON.stringify(p)).toContain(name);
      }
    }
  });

  it("never puts one user's private food in another's pool", async () => {
    await loadShelf();
    await ownFood(USER_A, "Omas Kartoffelsalat");
    expect(names(await pool(prefs()))).not.toContain("Omas Kartoffelsalat");
    expect(names(await repo.listOwnFoodCandidates(USER_A, 1000))).toEqual([
      "Omas Kartoffelsalat",
    ]);
    expect(await repo.listOwnFoodCandidates(USER_B, 1000)).toEqual([]);
  });

  it("refreshes a stale verdict when the product is loaded again", async () => {
    const row = await load("Haferdrink", [DE], { analysis: UNKNOWN });
    await new FoodRepository().upsertManyFromOff([
      { ...row, ingredientsAnalysisTags: VEGAN },
    ]);
    expect(names(await pool(prefs({ dietaryPatterns: ["vegan"] })))).toEqual([
      "Haferdrink",
    ]);
  });
});

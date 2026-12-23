/**
 * PER-246: German diet words on a person's own foods in the UK market, only
 * where the app offers German. They come after the English rules, so they can
 * only add blocks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessAvoidance } from "../avoidanceFilter";
import {
  AVOID_ALLERGENS,
  DIETARY_PATTERNS,
  NAME_TOKENS,
  type DietaryPattern,
} from "../../preferences/vocabulary";

const judge = (
  name: string,
  pattern: DietaryPattern,
  { locale = "en-GB", isOwn = true } = {},
) =>
  assessAvoidance(
    { id: name, name, allergenTags: null, categoryTags: null, isOwn },
    {
      locale,
      dietaryPatterns: [pattern],
      avoidAllergens: [],
      avoidFoods: [],
    },
  );
const brokenDiets = (name: string, locale?: string) =>
  DIETARY_PATTERNS.filter((p) => !judge(name, p, { locale }).allowed).sort();
const german = (on: boolean) =>
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", on ? "1" : "");

/** German name, English name, and every diet the food breaks. */
const FOODS: Array<[string, string, DietaryPattern[]]> = [
  ["Hähnchenbrust", "Chicken breast", ["pescatarian", "vegan", "vegetarian"]],
  ["Rührei", "Scrambled eggs", ["vegan"]],
  ["Vollmilch", "Whole milk", ["dairy_free", "vegan"]],
  ["Käsebrot", "Bread and cheese", ["dairy_free", "gluten_free", "vegan"]],
  ["Weizenbrötchen", "Wheat roll", ["gluten_free"]],
  [
    "Nudeln mit Sahnesoße",
    "Pasta with cream sauce",
    ["dairy_free", "gluten_free", "vegan"],
  ],
  ["Lachsfilet", "Salmon fillet", ["vegan", "vegetarian"]],
  [
    "Schweineschnitzel",
    "Pork schnitzel",
    ["halal", "kosher", "pescatarian", "vegan", "vegetarian"],
  ],
  ["Garnelenpfanne", "Prawn stir-fry", ["kosher", "vegan", "vegetarian"]],
];

/** Names the English rules judge: every word they know, alone and in a dish. */
const ENGLISH_NAMES = [
  ...Object.values(NAME_TOKENS)
    .flat()
    .flatMap((word) => [word, `Vegan ${word}`, `Rice and ${word} bowl`]),
  "Chicken broth",
  "Beef Broth",
  "Peanut butter",
  "Pecan butter",
  "Sunflower butter",
  "Peanut butter and butter sandwich",
  "Toasting loaf",
  "Gluten free bread",
  "Soya milk",
  "Vegetable curry",
];

beforeEach(() => german(true));
afterEach(() => vi.unstubAllEnvs());

describe("where German is on", () => {
  it.each(FOODS)("%s breaks the same diets as %s", (de, en, diets) => {
    expect(brokenDiets(de, "en-GB")).toEqual(diets);
    expect(brokenDiets(en, "en-GB")).toEqual(diets);
  });

  it.each(FOODS)(
    "and so do both in the German market: %s / %s",
    (de, en, diets) => {
      expect(brokenDiets(de, "de-DE")).toEqual(diets);
      expect(brokenDiets(en, "de-DE")).toEqual(diets);
    },
  );

  it("leaves everything the English rules block exactly as it is", () => {
    let blocked = 0;
    for (const name of ENGLISH_NAMES)
      for (const pattern of DIETARY_PATTERNS) {
        german(false);
        const before = judge(name, pattern);
        if (before.allowed) continue;
        blocked += 1;
        german(true);
        expect(judge(name, pattern), `${name} / ${pattern}`).toEqual(before);
      }
    expect(blocked).toBeGreaterThan(500);
  });

  it("applies to a person's own foods only, not the UK catalogue", () => {
    expect(judge("Vollmilch", "vegan", { isOwn: false }).allowed).toBe(true);
  });

  it("changes no allergen verdict", () => {
    const own = {
      id: "x",
      name: "Vollmilch",
      allergenTags: null,
      categoryTags: null,
      isOwn: true,
    };
    const prefs = {
      locale: "en-GB",
      dietaryPatterns: [],
      avoidAllergens: [...AVOID_ALLERGENS],
      avoidFoods: [],
    };
    const on = assessAvoidance(own, prefs);
    german(false);
    expect(on).toEqual(assessAvoidance(own, prefs));
    expect(on).toMatchObject({ allowed: false, rule: "allergen_unknown" });
  });
});

describe("free-from claims", () => {
  it.each<[string, DietaryPattern]>([
    ["Gluten Free Toast", "gluten_free"],
    ["Gluten-Free Toast", "gluten_free"],
    ["Free From Toast", "gluten_free"],
    ["Dairy Free Butter", "dairy_free"],
    ["Dairy free feta", "dairy_free"],
    ["Egg free mayo", "vegan"],
    ["Meat free bolognese", "vegetarian"],
    ["Vegetarian bolognese", "vegetarian"],
    ["Vegan spaghetti bolognese", "vegan"],
    ["Plant-based feta", "vegan"],
    // The same in German.
    ["Glutenfreies Toastbrot", "gluten_free"],
    ["Vegetarische Bolognese", "vegetarian"],
    ["Vegane Mayo", "vegan"],
  ])("%s stays allowed for %s", (name, pattern) => {
    expect(judge(name, pattern).allowed).toBe(true);
  });

  it.each<[string, DietaryPattern]>([
    ["Gluten free cheese toast", "dairy_free"],
    ["Gluten free Käsetoast", "dairy_free"],
    ["Dairy free Toast", "gluten_free"],
    ["Dairy free mayo", "vegan"],
    ["Egg free Hähnchenbrust", "vegan"],
    ["Meat free Garnelenpfanne", "vegetarian"],
    // A German claim covers only the word beside it, also in the UK market.
    ["Hähnchen mit veganer Soße", "vegetarian"],
    ["Käsepizza, nicht vegan", "vegan"],
  ])("%s is still blocked for %s", (name, pattern) => {
    expect(judge(name, pattern).allowed).toBe(false);
  });
});

describe("English words that only look German", () => {
  it.each<[string, DietaryPattern]>([
    ["Crunchy Peanut Butter", "vegan"],
    ["Peanut Butter", "dairy_free"],
    ["Smooth Almond Butter", "vegan"],
    ["Peanut-Butter", "vegan"],
    ["Crunchy almond-butter", "dairy_free"],
    ["Cashew nut-butter", "dairy_free"],
    ["Cashew Nut Butter", "dairy_free"],
    ["Hazelnut Butter", "vegan"],
    ["Pistachio Butter", "dairy_free"],
    ["Macadamia Nut Butter", "vegan"],
    ["Tahini Butter", "dairy_free"],
    ["Walnut Butter", "vegan"],
    ["Sunflower Seed Butter", "dairy_free"],
    ["Pumpkin Seed Butter", "vegan"],
    ["Sesame Butter", "vegan"],
    ["Butterbean Stew", "vegan"],
    ["Butterbeans", "dairy_free"],
    ["Vegetable Broth", "gluten_free"],
    ["Chicken broths", "gluten_free"],
    ["Seeds for toasting", "gluten_free"],
  ])("%s stays allowed for %s", (name, pattern) => {
    expect(judge(name, pattern).allowed).toBe(true);
  });

  it.each<[string, DietaryPattern]>([
    // The exemption covers one word, not the name.
    ["Peanut Butter mit Vollmilch", "dairy_free"],
    ["Peanut Butter Buttermilch", "vegan"],
    ["Almond Butter with Milk Chocolate", "vegan"],
    ["Almond Butter with Milk Chocolate", "dairy_free"],
    ["Almond Butter mit Vollmilchschokolade", "dairy_free"],
    ["Almond Butter and Butter", "vegan"],
    ["Butterbean and Feta Salad", "vegan"],
    ["Garlic Butterbeans in Butter", "dairy_free"],
    // Only directly after the nut, and only the bare word.
    ["Almond Croissant Butter", "dairy_free"],
    ["Almond, Butter", "dairy_free"],
    ["Peanut & butter", "dairy_free"],
    ["Peanut - butter", "vegan"],
    ["Peanut--butter", "vegan"],
    ["Almond Buttermilk", "dairy_free"],
    ["Butterfly Chicken", "dairy_free"],
    ["Peanut Butterkeks", "gluten_free"],
    ["Broth mit Nudeln", "gluten_free"],
    ["Toasting Weizenbrot", "gluten_free"],
    // "Brot" + "hefe", not "broth".
    ["Brothefe", "gluten_free"],
    // The English rules still have their say on broth.
    ["Chicken Broth", "vegetarian"],
    ["Chicken Broth", "vegan"],
    ["Beef Broth", "pescatarian"],
  ])("%s is blocked for %s", (name, pattern) => {
    expect(judge(name, pattern).allowed).toBe(false);
  });

  it("the German market has no such exemption, as before", () => {
    const market = { locale: "de-DE" };
    expect(judge("Broth", "gluten_free", market).allowed).toBe(false);
    expect(judge("Toasting", "gluten_free", market).allowed).toBe(false);
  });
});

describe("with German switched off", () => {
  beforeEach(() => german(false));

  it.each(FOODS)("%s is judged by the English rules alone", (de) => {
    for (const pattern of DIETARY_PATTERNS)
      expect(judge(de, pattern)).toMatchObject({ allowed: true });
  });

  it("the German market is the same either way", () => {
    for (const name of [...FOODS.flatMap(([de, en]) => [de, en]), "Broth"])
      for (const pattern of DIETARY_PATTERNS) {
        german(false);
        const off = judge(name, pattern, { locale: "de-DE" });
        german(true);
        expect(judge(name, pattern, { locale: "de-DE" })).toEqual(off);
      }
  });
});

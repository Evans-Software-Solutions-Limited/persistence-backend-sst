/**
 * PER-246: German diet words on a person's own foods in the UK market, only
 * where the app offers German. They come after the English rules, so they can
 * only add blocks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessAvoidance } from "../avoidanceFilter";
import { GERMAN_NAME_AXES, SHARED_WORDS } from "../germanMarket";
import {
  AVOID_ALLERGENS,
  DIETARY_PATTERNS,
  NAME_TOKENS,
  singularise,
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

describe("a claim clears only the food it describes", () => {
  it.each<[string, DietaryPattern]>([
    ["Gluten Free Toast", "gluten_free"],
    ["Gluten-Free Toast", "gluten_free"],
    ["Cheese and onion gluten free toastie", "gluten_free"],
    ["Dairy Free Butter", "dairy_free"],
    ["Dairy free feta", "dairy_free"],
    ["Plant-based feta", "vegan"],
    ["Egg free mayo", "vegan"],
    ["Vegan Mayo", "vegan"],
    ["Meat free bolognese", "vegetarian"],
    ["Vegetarian bolognese", "vegetarian"],
    // The same in German, by the German rules.
    ["Glutenfreies Toastbrot", "gluten_free"],
    ["Vegetarische Bolognese", "vegetarian"],
    ["Vegane Mayo", "vegan"],
    ["Vegane Bratwurst", "vegetarian"],
  ])("%s is allowed for %s", (name, pattern) => {
    expect(judge(name, pattern).allowed).toBe(true);
  });

  it.each<[string, DietaryPattern]>([
    // The claim is about another food in the name.
    ["Hähnchen mit Vegan-Mayo", "vegetarian"],
    ["Hähnchenbrust mit Vegankäse", "vegetarian"],
    ["Hähnchen, Soße vegan", "vegetarian"],
    ["Hähnchen mit veganer Soße", "vegetarian"],
    ["Rindergulasch mit Veganz Brot", "vegetarian"],
    ["Vegan mayo with Hähnchen", "vegetarian"],
    ["Vegan mayo with Hähnchen", "vegan"],
    ["Rührei Vegan-Speck", "vegan"],
    ["Vollmilch Vegankäse", "dairy_free"],
    ["Käsebrot mit Vegan-Butter", "dairy_free"],
    ["Schweinebraten Halal-Soße", "halal"],
    ["Dairy free feta with Butter", "dairy_free"],
    ["Gluten free toast, Weizenbrot", "gluten_free"],
    ["Gluten free, Toast", "gluten_free"],
    // About another diet.
    ["Gluten free cheese toast", "dairy_free"],
    ["Gluten free Käsetoast", "dairy_free"],
    ["Dairy free Toast", "gluten_free"],
    ["Dairy free mayo", "vegan"],
    // An English claim never excuses a word that is only German.
    ["Vegetarian Hähnchenbrust", "vegetarian"],
    ["Dairy free Vollmilch", "dairy_free"],
    ["Egg free Rührei", "vegan"],
    ["Meat free Schwein", "vegetarian"],
    // A claim that doesn't rule out the whole group.
    ...["Lactose Free", "Lactose-free", "Lactofree", "Laktosefreier"].flatMap(
      (claim) =>
        ["Kefir", "Skyr", "Quark", "Feta"].flatMap(
          (food): Array<[string, DietaryPattern]> => [
            [`${claim} ${food}`, "vegan"],
            [`${claim} ${food}`, "dairy_free"],
          ],
        ),
    ),
    ["Kefir laktosefrei", "dairy_free"],
    ["Cow's milk free feta", "dairy_free"],
    ["Non-dairy quark", "dairy_free"],
    ["Wheat free toast", "gluten_free"],
    ["Free From Toast", "gluten_free"],
    ["Free from dairy toast", "gluten_free"],
    ["Fish free scampi", "kosher"],
    ["Fish free scampi", "vegetarian"],
    ["Fat substitute salami", "vegetarian"],
    ["Meat free feta", "vegan"],
    ["Meat free mayo", "vegan"],
    ["Egg free feta", "vegan"],
    ["Vegetarian feta", "vegan"],
    ["Vegetarian mayo", "vegan"],
    ["Halal salami", "vegetarian"],
    // No claim at all.
    ["Non-vegan feta", "vegan"],
    ["Not vegan mayo", "vegan"],
    ["Nicht vegan Mayo", "vegan"],
    ["Käsepizza, nicht vegan", "vegan"],
    ["Not gluten free toast", "gluten_free"],
    ["Not dairy-free butter", "dairy_free"],
  ])("%s is blocked for %s", (name, pattern) => {
    expect(judge(name, pattern).allowed).toBe(false);
  });

  it("blocks every only-German word the German market blocks, whatever is claimed beside it", () => {
    const shapes = [
      (w: string) => w,
      (w: string) => `Vegan mayo mit ${w}`,
      ...[
        "Vegan",
        "Vegetarian",
        "Plant-based",
        "Halal",
        "Dairy free",
        "Egg-free",
        "Meat free",
        "Gluten Free",
        "Lactose free",
        "Non-dairy",
        "Free from",
        "Alcohol free",
        "Non-vegan",
      ].flatMap((claim) => [
        (w: string) => `${claim} ${w}`,
        (w: string) => `${w} ${claim}`,
        (w: string) => `${w}, Soße ${claim}`,
        (w: string) => `${w} mit ${claim}-Mayo`,
        (w: string) => `${claim} toast mit ${w}`,
      ]),
    ];
    let checked = 0;
    for (const [axis, { anywhere, wordStart, wholeWord }] of Object.entries(
      GERMAN_NAME_AXES,
    ))
      for (const word of [...anywhere, ...wordStart, ...wholeWord]) {
        if (SHARED_WORDS[axis]?.words.includes(singularise(word))) continue;
        for (const shape of shapes)
          for (const pattern of DIETARY_PATTERNS) {
            const name = shape(word);
            const market = judge(name, pattern, { locale: "de-DE" });
            // Blocked for this word, not for the "toast" or "mayo" beside it.
            if (market.allowed || market.evidence !== word) continue;
            checked += 1;
            expect(judge(name, pattern).allowed, `${name} / ${pattern}`).toBe(
              false,
            );
          }
      }
    expect(checked).toBeGreaterThan(5000);
  });
});

describe("English words that only look German", () => {
  it.each<[string, DietaryPattern]>([
    ["Crunchy Peanut Butter", "vegan"],
    ["Peanut Butter", "dairy_free"],
    ["Smooth Almond Butter", "vegan"],
    ["Almond butters", "vegan"],
    ["Nut Butters", "dairy_free"],
    ["Almondbutter", "dairy_free"],
    ["Butterfly prawns", "dairy_free"],
    ["Butterflied sea bass", "dairy_free"],
    ["Butterfish fillet", "dairy_free"],
    ["Butterhead lettuce", "vegan"],
    ["Omakase tofu", "vegan"],
    ["Lemon rind", "vegetarian"],
    ["Candied Orange Rind", "vegan"],
    ["Pickled watermelon rinds", "pescatarian"],
    ["Cheese rind", "vegetarian"],
    ["Speckled lentils", "vegan"],
    ["Speckled eggs", "halal"],
    ["Mothering Sunday cake", "vegetarian"],
    ["Brothers Pear Cider", "gluten_free"],
    ["Brothy beans", "gluten_free"],
    ["Cocoa Butter", "vegan"],
    ["Shea Butter", "dairy_free"],
    ["Apple-Butter", "dairy_free"],
    ["Almonds Butter", "vegan"],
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
    ["Peanut Butterkeks", "gluten_free"],
    ["Broth mit Nudeln", "gluten_free"],
    ["Toasting Weizenbrot", "gluten_free"],
    ["Rind mit Reis", "vegetarian"],
    ["Pork rind", "vegetarian"],
    ["Rinderhack", "vegetarian"],
    ["Lemon, Rind", "vegetarian"],
    ["Lemon Rinderhack", "vegetarian"],
    ["Speck", "halal"],
    ["Speckled Speck", "vegetarian"],
    ["Hering", "vegetarian"],
    ["Butterflied Lachs in Butter", "dairy_free"],
    ["Omakase Käse", "dairy_free"],
    ["Almondbutterkeks", "dairy_free"],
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

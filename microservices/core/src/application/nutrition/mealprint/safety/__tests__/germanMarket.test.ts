/**
 * PER-246 — the German market's safety rules, on real products.
 *
 * Every catalogue row below is copied from the Open Food Facts dump of
 * 22 Dec 2026 (barcode in the comment), so the tags are what production gets,
 * including the ones that are wrong or missing.
 */
import { describe, expect, it } from "vitest";
import {
  assessAvoidance,
  curatedPoolConstraints,
  type AvoidancePreferences,
  type AvoidanceSubject,
} from "../avoidanceFilter";
import {
  AVOID_ALLERGENS,
  DIETARY_PATTERNS,
  normaliseFoodText,
  resolveNutritionMarket,
  tokeniseFoodName,
  type AllergenKey,
  type DietaryPattern,
} from "../../preferences/vocabulary";

const german = (
  over: Partial<AvoidancePreferences> = {},
): AvoidancePreferences => ({
  locale: "de-DE",
  dietaryPatterns: [],
  avoidAllergens: [],
  avoidFoods: [],
  ...over,
});
const pattern = (...dietaryPatterns: DietaryPattern[]) =>
  german({ dietaryPatterns });
const avoiding = (...avoidAllergens: AllergenKey[]) =>
  german({ avoidAllergens });

function product(
  name: string,
  ingredientsAnalysisTags: string[] | null,
  allergenTags: string[] | null = [],
  categoryTags: string[] = [],
): AvoidanceSubject {
  return {
    id: name,
    name,
    allergenTags,
    categoryTags,
    ingredientsAnalysisTags,
    isOwn: false,
  };
}
const own = (name: string): AvoidanceSubject => ({
  id: name,
  name,
  allergenTags: null,
  categoryTags: null,
  ingredientsAnalysisTags: null,
  isOwn: true,
});

const VEGAN = ["en:palm-oil-free", "en:vegan", "en:vegetarian"];
const UNKNOWN = [
  "en:palm-oil-content-unknown",
  "en:vegan-status-unknown",
  "en:vegetarian-status-unknown",
];

// 21329883
const RAEUCHERTOFU = product("Bio Räuchertofu", VEGAN, [], ["de:bio-tofu"]);
// 29073405
const WEISSBROT = product(
  "Weißbrot",
  VEGAN,
  ["en:gluten"],
  ["en:plant-based-foods", "en:breads", "en:white-breads"],
);
// 4002575610659
const ERDNUSSBUTTER = product(
  "Erdnussbutter Crunchy",
  ["en:palm-oil", "en:maybe-vegan", "en:vegetarian"],
  ["en:peanuts"],
  ["en:plant-based-foods", "en:spreads"],
);
// 4021851153246
const RINDERHACK = product(
  "Bio-Rinderhackfleisch",
  ["en:palm-oil-free", "en:non-vegan", "en:non-vegetarian"],
  [],
  ["en:meats-and-their-products", "en:meats"],
);
// 2230664009899
const HAEHNCHEN = product("Hähnchenbrustfilet", null);
// 4337256933933 — milk, with an EMPTY allergen list
const MAGERQUARK = product("Magerquark", UNKNOWN);
// 28252016
const LACHSFILET = product(
  "Lachsfilet",
  null,
  [],
  ["en:seafood", "en:fishes-and-their-products", "en:fishes"],
);

const allowed = (s: AvoidanceSubject, p: AvoidancePreferences) =>
  assessAvoidance(s, p).allowed;

describe("German catalogue: patterns come from tags", () => {
  it("keeps products OFF calls vegan, for every meat-free pattern", () => {
    for (const p of ["vegan", "vegetarian", "pescatarian", "kosher"] as const) {
      expect(allowed(RAEUCHERTOFU, pattern(p)), p).toBe(true);
      expect(allowed(WEISSBROT, pattern(p)), p).toBe(true);
    }
  });

  it("treats 'maybe vegan' as no, while the vegetarian yes still counts", () => {
    expect(assessAvoidance(ERDNUSSBUTTER, pattern("vegan"))).toMatchObject({
      allowed: false,
      rule: "pattern_unverified",
      cause: "vegan",
    });
    expect(allowed(ERDNUSSBUTTER, pattern("vegetarian"))).toBe(true);
  });

  it.each(DIETARY_PATTERNS)(
    "excludes untagged and unknown rows for %s",
    (p) => {
      expect(allowed(HAEHNCHEN, pattern(p))).toBe(false);
      expect(allowed(MAGERQUARK, pattern(p))).toBe(false);
    },
  );

  it("is why the UK rules can't be reused: they let untagged German chicken through", () => {
    expect(
      allowed(HAEHNCHEN, { ...pattern("vegetarian"), locale: "en-GB" }),
    ).toBe(true);
  });

  it("excludes tagged meat, and needs BOTH verdicts when two patterns are set", () => {
    expect(allowed(RINDERHACK, pattern("vegetarian"))).toBe(false);
    expect(allowed(ERDNUSSBUTTER, pattern("vegetarian", "vegan"))).toBe(false);
  });

  it("doesn't believe a vegetarian tag on a product OFF itself files under meat", () => {
    expect(
      assessAvoidance(
        product("Salami Klassik", VEGAN, [], ["en:prepared-meats"]),
        pattern("vegetarian"),
      ),
    ).toMatchObject({ rule: "pattern_tag", evidence: "en:prepared-meats" });
    // 23070523 — a meat SUBSTITUTE is not filed under a meat category.
    expect(
      allowed(
        product(
          "Vegane Aufstrich Type Feine Leberwurst",
          VEGAN,
          [],
          ["en:plant-based-foods", "en:liverwurst-spread-substitutes"],
        ),
        pattern("vegan"),
      ),
    ).toBe(true);
  });

  it("vetoes a pattern on a readable allergen tag beside an unreadable one", () => {
    expect(
      assessAvoidance(
        product("Brotaufstrich", VEGAN, ["de:Senfkörner", "en:milk"]),
        pattern("vegan"),
      ),
    ).toMatchObject({ rule: "pattern_tag", evidence: "en:milk" });
  });

  it("still checks alcohol for halal, which no verdict covers", () => {
    expect(allowed(RAEUCHERTOFU, pattern("halal"))).toBe(true);
    expect(allowed(product("Weinsauce", VEGAN), pattern("halal"))).toBe(false);
  });

  it("judges dairy-free and gluten-free on a readable allergen list", () => {
    expect(allowed(RAEUCHERTOFU, pattern("dairy_free"))).toBe(true);
    expect(allowed(RAEUCHERTOFU, pattern("gluten_free"))).toBe(true);
    expect(allowed(WEISSBROT, pattern("gluten_free"))).toBe(false);
    expect(allowed(MAGERQUARK, pattern("dairy_free"))).toBe(false);
  });

  it("applies no rule at all when no pattern or allergen is set", () => {
    expect(allowed(HAEHNCHEN, german())).toBe(true);
  });
});

describe("German catalogue: allergens fail closed", () => {
  it.each(AVOID_ALLERGENS)(
    "%s: excludes untagged rows and lists built from unread ingredients",
    (key) => {
      expect(
        allowed(product("Reis", VEGAN, null), avoiding(key)),
        "null list",
      ).toBe(false);
      expect(assessAvoidance(MAGERQUARK, avoiding(key))).toMatchObject({
        allowed: false,
        rule: "allergen_unknown",
      });
      expect(allowed(LACHSFILET, avoiding(key)), "no analysis").toBe(false);
      expect(allowed(RAEUCHERTOFU, avoiding(key)), "read, clear").toBe(true);
    },
  );

  it("excludes the avoided allergen's own tag", () => {
    expect(allowed(ERDNUSSBUTTER, avoiding("peanuts"))).toBe(false);
    expect(allowed(ERDNUSSBUTTER, avoiding("milk"))).toBe(true);
    expect(allowed(WEISSBROT, avoiding("gluten"))).toBe(false);
  });

  it("excludes a product whose category gives the allergen away", () => {
    const heringshappen = product(
      "Heringshappen",
      ["en:non-vegan", "en:vegetarian-status-unknown"],
      [],
      ["en:seafood", "en:fishes"],
    );
    expect(assessAvoidance(heringshappen, avoiding("fish"))).toMatchObject({
      allowed: false,
      rule: "allergen_tag",
      cause: "fish",
      evidence: "en:fishes",
    });
    expect(allowed(heringshappen, avoiding("peanuts"))).toBe(true);
  });

  // One real category per allergen, on a row OFF calls vegan with an empty list.
  const GIVEAWAYS: Record<AllergenKey, string> = {
    peanuts: "en:peanuts",
    nuts: "en:almonds",
    soybeans: "en:soy-based-drinks",
    gluten: "en:breads",
    sesame: "en:tahini",
    celery: "en:celery",
    mustard: "en:mustards",
    lupin: "en:lupin-beans",
    sulphites: "en:wines",
    milk: "en:yogurts",
    eggs: "en:mayonnaises",
    fish: "en:fishes",
    crustaceans: "en:shrimps",
    molluscs: "en:mussels",
  };
  const ANIMAL = ["milk", "eggs", "fish", "crustaceans", "molluscs"];

  it.each(AVOID_ALLERGENS)(
    "%s: a vegan verdict explains the category away only if it is animal-derived",
    (key) => {
      const row = (analysis: string[]) =>
        product("Erdnüsse geröstet", analysis, [], [GIVEAWAYS[key]]);
      expect(allowed(row(VEGAN), avoiding(key))).toBe(ANIMAL.includes(key));
      expect(allowed(row(["en:non-vegan"]), avoiding(key))).toBe(false);
    },
  );

  it("still finds the peanuts when milk is avoided as well", () => {
    expect(
      assessAvoidance(
        product("Erdnüsse geröstet", VEGAN, [], ["en:yogurts", "en:peanuts"]),
        avoiding("milk", "peanuts"),
      ),
    ).toMatchObject({ allowed: false, cause: "peanuts" });
  });

  it("applies the gluten categories to the gluten-free pattern too", () => {
    expect(
      allowed(
        product("American Sandwich", VEGAN, [], ["en:breads"]),
        pattern("gluten_free"),
      ),
    ).toBe(false);
  });

  it("keeps a vegan yoghurt filed under yoghurts for someone avoiding milk", () => {
    expect(
      allowed(
        product("Sojajoghurt", VEGAN, ["en:soybeans"], ["en:yogurts"]),
        avoiding("milk"),
      ),
    ).toBe(true);
  });

  it("leaves the UK market exactly as it was", () => {
    expect(allowed(MAGERQUARK, { ...avoiding("milk"), locale: "en-GB" })).toBe(
      true,
    );
    const { locale: _locale, ...noLocale } = avoiding("milk");
    expect(allowed(MAGERQUARK, noLocale)).toBe(true);
  });
});

describe("German names on a person's own foods", () => {
  it.each([
    ["Hähnchenbrustfilet", "vegetarian"],
    ["Bio Schweine- und Rinderhackfleisch", "vegetarian"],
    ["Mini Weißwurst", "vegetarian"],
    ["Delikatess minni snack-salami klassik", "vegetarian"],
    ["Putenbrust", "vegetarian"],
    ["Wildlachsfilets handfiletiert", "vegan"],
    ["Magerquark", "vegan"],
    ["Fettarmer Joghurt mild cremig gerührt", "dairy_free"],
    ["Käsespätzle", "gluten_free"],
    ["Roggenvollkornbrot", "gluten_free"],
    ["Rührei", "vegan"],
    ["Honigsenf", "vegan"],
    ["Garnelenpfanne", "vegetarian"],
    ["Schinkennudeln", "halal"],
    ["Rotweinkuchen", "halal"],
    // "pflanzlich" is about the oil or fat.
    ["Thunfisch in pflanzlichem Öl", "vegetarian"],
    ["Sardinen pflanzliches Öl", "vegetarian"],
    ["Milchschokolade mit pflanzlichen Fetten", "vegan"],
    // A claim about one part says nothing about the rest.
    ["Hähnchen mit veganer Mayo", "vegetarian"],
    ["Rinderhack und vegetarische Bällchen", "vegetarian"],
    ["Vegane Pizza mit Mozzarella", "vegan"],
    ["Käsebrot, glutenfreie Kekse", "gluten_free"],
    ["Schweinebraten mit Halal-Rind", "halal"],
    ["Joghurt, nicht vegan", "vegan"],
    ["Weizenbrot (nicht glutenfrei)", "gluten_free"],
    // "frei" is about what follows, not the word before.
    ["Hähnchenbrust frei von Antibiotika", "vegetarian"],
    ["Milch frei von Gentechnik", "dairy_free"],
    ["Eier frei laufender Hühner", "vegan"],
    ["Lachs frei Haus", "vegetarian"],
    // "-frei" can also start a longer word.
    ["Bio Ei-Freilandhaltung", "vegan"],
    ["Gans-Freiland Keule", "vegetarian"],
    // A claim that is one of several alternatives doesn't cover the others.
    ["Burger Rind/vegan", "vegetarian"],
    ["Burger Rind + vegan", "vegetarian"],
    ["Burger Rind & vegetarisch", "vegetarian"],
    ["Burger Rind|vegan", "vegetarian"],
    ["Burger Rind oder vegan", "vegetarian"],
    ["Burger Rind, vegan oder Käse", "vegetarian"],
  ] as const)("%s doesn't fit %s", (name, p) => {
    expect(assessAvoidance(own(name), pattern(p))).toMatchObject({
      allowed: false,
      rule: "pattern_name",
      cause: p,
    });
  });

  it.each([
    ["Vegane Bratwurst", "vegan"],
    ["Bio Räuchertofu", "vegan"],
    ["Schnitzel (vegan)", "vegan"],
    ["Schnitzel [vegan]", "vegan"],
    ["Schnitzel - vegan", "vegan"],
    ["Ei-freie Nudeln", "vegan"],
    ["Schinkenwürstchen, vegetarisch", "vegetarian"],
    ["Bolognese auf Pflanzenbasis", "vegan"],
    ["Vegane Bratwurst mit Paprika", "vegan"],
    ["Milch-freier Drink", "dairy_free"],
    ["Schinken-frei", "vegetarian"],
    ["Haferdrink mit Ananas-Kokos", "vegan"],
    ["Kokosmilch", "dairy_free"],
    ["Erdnussbutter Crunchy", "vegan"],
    ["Reisbrei", "vegan"],
    ["Tamarindenpaste", "vegetarian"],
    ["Linseneintopf ohne Speck", "vegetarian"],
    ["Fleischfreie Frikadellenmischung, vegetarisch", "vegetarian"],
    ["Glutenfreies Brot", "gluten_free"],
    ["Buchweizenmehl", "gluten_free"],
    ["Honigmelone", "vegan"],
    ["Austernpilze", "vegetarian"],
    ["Weißweinessig", "halal"],
  ] as const)("%s fits %s", (name, p) => {
    expect(allowed(own(name), pattern(p))).toBe(true);
  });

  it.each([
    "bzw.",
    "bzw",
    "beziehungsweise",
    "or",
    "od.",
    "oder",
    "und/oder",
    "sowie",
    "wahlweise",
    "alternativ",
    "respektive",
    "resp.",
    "statt",
    "anstatt",
    "plus",
    "inkl.",
    "samt",
    "nebst",
    "neben",
    "auch",
    "vs.",
    "instead of",
    "\\",
    "•",
    "·",
  ])("'%s' keeps a claim away from the other option, either way round", (w) => {
    for (const name of [`Burger Rind ${w} vegan`, `Vegan ${w} Rind Burger`]) {
      expect(allowed(own(name), pattern("vegetarian")), name).toBe(false);
    }
  });

  it.each([
    // Not on any list: an unknown word before the claim is not a yes.
    "Burger Rind halb vegan",
    "Hähnchen Bowl Tofu vegan",
    "Burger Rind–vegan",
    "Burger Rind vegan möglich",
    "Burger Rind (auch vegan)",
    "Burger Rind, optional vegan",
  ])("%s may still be meat", (name) => {
    expect(allowed(own(name), pattern("vegetarian"))).toBe(false);
  });

  it.each([
    "Schnitzel vegan",
    "Hähnchen Schnitzel vegan",
    "Schnitzel 200g vegan",
    "Vegane Mini Bratwurst",
    "Bratwurst vegetarisch vegan",
  ])("%s is still meat-free", (name) => {
    expect(allowed(own(name), pattern("vegetarian"))).toBe(true);
  });

  it("does not read lactose-free milk as dairy-free", () => {
    expect(allowed(own("Laktosefreie Milch"), pattern("dairy_free"))).toBe(
      false,
    );
  });

  it("never clears an allergen by name, own food or not", () => {
    expect(assessAvoidance(own("Reis"), avoiding("milk"))).toMatchObject({
      allowed: false,
      rule: "allergen_unknown",
    });
  });

  it("judges an own COPY of a catalogue product on the tags it kept", () => {
    expect(allowed({ ...MAGERQUARK, isOwn: true }, pattern("vegetarian"))).toBe(
      false,
    );
    expect(allowed({ ...RAEUCHERTOFU, isOwn: true }, pattern("vegan"))).toBe(
      true,
    );
  });

  it("doesn't apply German words in the UK market", () => {
    expect(
      allowed(own("Magerquark"), { ...pattern("vegan"), locale: "en-GB" }),
    ).toBe(true);
  });
});

describe("curatedPoolConstraints", () => {
  it("asks SQL for no more than the UK always has", () => {
    expect(
      curatedPoolConstraints({
        ...pattern("vegan"),
        avoidAllergens: ["peanuts"],
        locale: "en-GB",
      }),
    ).toMatchObject({
      locale: "en-GB",
      requireKnownAllergens: true,
      requiredAnalysisTags: [],
      excludedAnalysisTags: [],
    });
  });

  it("asks for every verdict the patterns need in Germany", () => {
    const c = curatedPoolConstraints(pattern("vegan", "halal"));
    expect(c.requiredAnalysisTags).toEqual(["en:vegan", "en:vegetarian"]);
    expect(c.requireKnownAllergens).toBe(false);
    expect(c.excludedAnalysisTags).toEqual([]);
    expect(c.forbiddenAllergenTags).toContain("en:milk");
  });

  it("needs a list built from read ingredients for allergens, dairy- and gluten-free", () => {
    for (const prefs of [
      avoiding("milk"),
      pattern("dairy_free"),
      pattern("gluten_free"),
    ]) {
      expect(curatedPoolConstraints(prefs)).toMatchObject({
        requireKnownAllergens: true,
        excludedAnalysisTags: ["en:vegan-status-unknown"],
      });
    }
  });
});

describe("market and text helpers", () => {
  it("takes the first usable market, most deliberate first", () => {
    expect(resolveNutritionMarket("de-DE", "en-GB")).toBe("de-DE");
    expect(resolveNutritionMarket(null, "de-DE")).toBe("de-DE");
    expect(resolveNutritionMarket("fr-FR", undefined)).toBe("en-GB");
    expect(resolveNutritionMarket()).toBe("en-GB");
  });

  it("keeps ß words whole, however they were typed", () => {
    expect(tokeniseFoodName("Weißbrot")).toEqual(["weissbrot"]);
    expect(normaliseFoodText("SÜẞKARTOFFEL")).toBe(
      normaliseFoodText("Süsskartoffel"),
    );
  });
});

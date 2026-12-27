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
  type NameAxis,
} from "../../preferences/vocabulary";
import { GERMAN_NAME_AXES, matchGermanAxisNames } from "../germanMarket";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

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

  // Each row claims to be vegan and lists no allergens, so the category is the
  // only thing left that says otherwise.
  const ANIMAL_PRODUCTS: [string, string[]][] = [
    ["Garnelen", ["en:seafood", "en:crustaceans", "en:shrimps"]],
    ["Meeresfrüchtemischung", ["en:frozen-foods", "en:seafood"]],
    ["Miesmuscheln", ["en:seafood", "en:mollusc", "en:mussels"]],
    // The same roots without their parent, and OFF's other spelling.
    ["Flusskrebse", ["en:crustaceans"]],
    ["Miesmuscheln Natur", ["en:mollusc"]],
    ["Austern", ["en:molluscs"]],
    ["Kalles Original", ["en:spreads", "en:fish-eggs", "en:caviars"]],
    ["Bio Rinderbrühe", ["en:broths", "en:beef-broth"]],
    ["Hühnerbrühe", ["en:broths", "en:meat-broths", "en:poultry-broth"]],
    ["Chili con Carne", ["en:meals", "en:meals-with-meat"]],
    ["Pizza Tonno", ["en:meals", "en:meals-with-fish", "en:tuna-pizzas"]],
    ["Pizza Salami", ["en:pizzas", "en:pizzas-with-meat"]],
    ["Gulaschsuppe", ["en:soups", "en:meat-and-vegetable-soups"]],
    ["Putenbrust-Ei Sandwich", ["en:sandwiches-with-meat-and-vegetables"]],
    ["Thunfisch Sandwich", ["en:sandwiches", "en:fish-sandwiches"]],
    ["Hähnchen Sandwich", ["en:sandwiches", "en:poultry-sandwiches"]],
    ["Geflügelsalat", ["en:prepared-salads", "en:salads-with-meat"]],
    ["Thunfischsalat", ["en:prepared-salads", "en:salads-with-fish"]],
    ["Tortellini Carne", ["en:pastas", "en:pasta-stuffed-with-meat"]],
    ["Lasagne Bolognese", ["en:lasagnas", "en:meat-lasagnas"]],
    ["Gänseleber", ["en:foies-gras"]],
    // 26 rows in the dump; the ones with a verdict are mis-filed butter.
    ["Butterschmalz", ["en:animal-fats", "en:lards"]],
    ["Blattgelatine", ["en:cooking-helpers", "en:gelatin"]],
  ];
  it.each(
    (
      ["vegan", "vegetarian", "pescatarian", "kosher", "halal"] as const
    ).flatMap((p) =>
      ANIMAL_PRODUCTS.map(([name, tags]) => [p, name, tags] as const),
    ),
  )("%s: a wrong verdict doesn't let %s through", (p, name, tags) => {
    expect(
      assessAvoidance(product(name, VEGAN, [], tags), pattern(p)),
    ).toMatchObject({ allowed: false, rule: "pattern_tag", cause: p });
  });

  it("keeps vegan fish and meat substitutes, and vegetable broth", () => {
    for (const [name, tags] of [
      [
        "Vegane Backfisch",
        ["en:meat-analogues", "en:breaded-fish-substitutes"],
      ],
      ["Veganer Räucherlax", ["en:fish-analogues", "en:salmon-analogues"]],
      ["Vegane Salami", ["en:meat-alternatives", "en:salami-substitutes"]],
      ["Gemüsebrühe", ["en:broths", "en:vegetable-broths"]],
      ["Zwiebelschmalz", ["en:vegetable-fats", "en:vegan-onion-schmalz"]],
    ] as const) {
      const row = product(name, VEGAN, [], [...tags]);
      expect(allowed(row, pattern("vegan")), name).toBe(true);
      expect(allowed(row, pattern("vegetarian")), name).toBe(true);
    }
  });

  it.each([
    ["Rindertalg", ["en:fats", "en:animal-fats"]],
    ["Weidebutter", ["en:animal-fats", "en:butters"]],
    ["Ghee", ["en:clarified-butter", "en:ghee"]],
    ["Bella Pasta", ["en:pastas", "en:egg-pastas"]],
    ["Vollmilchschokolade", ["en:chocolates", "en:milk-chocolates"]],
    ["Propolis", ["en:bee-products"]],
  ])("vegan alone: a wrong verdict doesn't let %s through", (name, tags) => {
    expect(
      assessAvoidance(product(name, VEGAN, [], tags), pattern("vegan")),
    ).toMatchObject({ allowed: false, rule: "pattern_tag", cause: "vegan" });
  });

  describe("plant-based dairy filed under dairy", () => {
    const SUBSTITUTES: [string, string[]][] = [
      ["Tropical Coconut", ["en:milk-chocolates", "en:plant-milk-chocolates"]],
      ["Sojajoghurt", ["en:yogurts", "en:non-dairy-yogurts"]],
      ["Barista Hafer", ["en:milks", "en:milk-substitutes"]],
      ["Veganer Block", ["en:cheeses", "en:cheese-substitutes"]],
    ];
    const cases = (["vegan", "dairy_free"] as const).flatMap((p) =>
      SUBSTITUTES.map(([name, tags]) => [p, name, tags] as const),
    );

    it.each(cases)(
      "%s: keeps %s only with verdict, substitute category and read ingredients",
      (p, name, tags) => {
        const judge = (analysis: string[], categories: readonly string[]) =>
          allowed(product(name, analysis, [], [...categories]), pattern(p));
        expect(judge(VEGAN, tags)).toBe(true);
        expect(judge(VEGAN, [tags[0]!]), "no substitute").toBe(false);
        expect(
          judge(["en:palm-oil-free", "en:non-vegan"], tags),
          "no verdict",
        ).toBe(false);
        expect(judge(["en:vegan"], tags), "never read").toBe(false);
        expect(
          judge(["en:palm-oil-content-unknown", "en:vegan"], tags),
          "partly read",
        ).toBe(false);
      },
    );

    it.each([
      "en:meats",
      "en:fishes",
      "en:egg-pastas",
      "en:honeys",
      "en:animal-fats",
    ])("doesn't excuse %s on the same row", (tag) => {
      const row = product(
        "Sojajoghurt",
        VEGAN,
        [],
        ["en:yogurts", "en:non-dairy-yogurts", tag],
      );
      expect(assessAvoidance(row, pattern("vegan"))).toMatchObject({
        allowed: false,
        evidence: tag,
      });
    });

    it.each([
      ["Kokosjoghurt", "en:non-dairy-yogurts"],
      ["Soja Joghurt", "en:non-dairy-yogurts"],
      ["Skyr Alternative", "en:non-dairy-yogurts"],
      ["Frischkäse Alternative", "en:cheese-substitutes"],
      // English words are checked separately from German ones.
      ["Cheddar Style Slices", "en:cheese-substitutes"],
      ["Vegetable Cheese Slices", "en:cheese-substitutes"],
    ])("dairy_free: a dairy word in the name doesn't hide %s", (name, tag) => {
      const judge = (
        analysis: string[],
        allergens: string[],
        categories: string[],
      ) =>
        allowed(
          product(name, analysis, allergens, categories),
          pattern("dairy_free"),
        );
      expect(judge(VEGAN, [], [tag])).toBe(true);
      expect(judge(VEGAN, ["en:milk"], [tag]), "milk tag").toBe(false);
      expect(judge(VEGAN, [], []), "no substitute").toBe(false);
      expect(judge(["en:palm-oil-free"], [], [tag]), "no verdict").toBe(false);
      expect(judge(["en:vegan"], [], [tag]), "never read").toBe(false);
      expect(
        judge(["en:palm-oil-content-unknown", "en:vegan"], [], [tag]),
        "partly read",
      ).toBe(false);
    });

    it.each(["Skyr", "Butter", "Weidebutter", "Cheddar"])(
      "dairy_free: still rejects %s with a wrong verdict and no substitute category",
      (name) => {
        expect(
          assessAvoidance(product(name, VEGAN), pattern("dairy_free")),
        ).toMatchObject({ allowed: false, rule: "pattern_name" });
      },
    );

    it.each<[DietaryPattern, string]>([
      ["halal", "Frischkäse Alternative Schinken"],
      ["halal", "Käse Alternative in Weinsauce"],
      ["gluten_free", "Cheese Alternative Bread"],
    ])("%s: still rejects %s on the rest of its name", (p, name) => {
      const row = product(name, VEGAN, [], ["en:cheese-substitutes"]);
      expect(assessAvoidance(row, pattern("dairy_free", p))).toMatchObject({
        allowed: false,
        rule: "pattern_name",
        cause: p,
      });
    });

    it.each(["en:meats", "en:fishes", "en:egg-pastas", "en:honeys"])(
      "vegan and dairy_free together: still rejects %s",
      (tag) => {
        const row = product(
          "Frischkäse Alternative",
          VEGAN,
          [],
          ["en:cheese-substitutes", tag],
        );
        expect(
          assessAvoidance(row, pattern("dairy_free", "vegan")),
        ).toMatchObject({ allowed: false, cause: "vegan", evidence: tag });
      },
    );

    it("doesn't excuse a milk tag on the allergen list", () => {
      const row = product(
        "Sojajoghurt",
        VEGAN,
        ["en:milk"],
        ["en:yogurts", "en:non-dairy-yogurts"],
      );
      expect(allowed(row, pattern("vegan"))).toBe(false);
      expect(allowed(row, pattern("dairy_free"))).toBe(false);
    });
  });

  it("still offers butter to vegetarians, though it is an animal fat", () => {
    const butter = product(
      "Weidebutter",
      ["en:palm-oil-free", "en:non-vegan", "en:vegetarian"],
      ["en:milk"],
      ["en:dairies", "en:animal-fats", "en:butters"],
    );
    expect(allowed(butter, pattern("vegetarian"))).toBe(true);
    expect(allowed(butter, pattern("vegan"))).toBe(false);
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
      ["en:palm-oil-free", "en:non-vegan", "en:vegetarian-status-unknown"],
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
  const READ_NON_VEGAN = ["en:palm-oil-free", "en:non-vegan"];

  it.each(AVOID_ALLERGENS)(
    "%s: no verdict explains the category away by itself",
    (key) => {
      for (const analysis of [VEGAN, READ_NON_VEGAN]) {
        expect(
          assessAvoidance(
            product("Mischung", analysis, [], [GIVEAWAYS[key]]),
            avoiding(key),
          ),
        ).toMatchObject({ allowed: false, rule: "allergen_tag", cause: key });
      }
    },
  );

  it.each<[AllergenKey, string, string[]]>([
    ["crustaceans", "Garnelen", ["en:seafood", "en:crustaceans", "en:shrimps"]],
    ["crustaceans", "Krabbenchips", ["en:snacks", "en:prawn-crackers"]],
    ["molluscs", "Miesmuscheln", ["en:seafood", "en:mollusc", "en:mussels"]],
    ["fish", "Thunfisch Sandwich", ["en:sandwiches", "en:fish-sandwiches"]],
    ["fish", "Kalles Original", ["en:spreads", "en:fish-eggs", "en:caviars"]],
    ["fish", "Pizza Tonno", ["en:meals", "en:meals-with-fish"]],
    ["fish", "Thunfischsalat", ["en:salads-with-fish", "en:tuna-salads"]],
    ["fish", "Fischsauce", ["en:sauces", "en:nuoc-mam-sauce"]],
    ["fish", "Fischöl", ["en:fats", "en:fish-oils"]],
    ["eggs", "Bella Pasta", ["en:pastas", "en:egg-pastas"]],
    ["eggs", "Ei-Aufstrich", ["en:spreads", "en:egg-salads"]],
    ["eggs", "Rührei", ["en:eggs-and-their-products"]],
    ["eggs", "Remoulade", ["en:sauces", "en:remoulade-sauces"]],
    ["eggs", "Sauce Hollandaise", ["en:sauces", "en:hollandaise-sauce"]],
    ["milk", "Deutsche Markenbutter", ["en:dairies", "en:butters"]],
    ["milk", "Ghee", ["en:clarified-butter", "en:ghee"]],
    ["milk", "Vollmilchschokolade", ["en:milk-chocolates"]],
  ])("%s: %s is excluded, whatever its verdict", (key, name, tags) => {
    expect(
      assessAvoidance(product(name, VEGAN, [], tags), avoiding(key)),
    ).toMatchObject({ allowed: false, rule: "allergen_tag", cause: key });
  });

  it.each(["fish", "crustaceans", "molluscs"] as const)(
    "%s: excludes a product filed under seafood and nothing more exact",
    (key) => {
      expect(
        assessAvoidance(
          product("Meeresfrüchte", VEGAN, [], ["en:seafood"]),
          avoiding(key),
        ),
      ).toMatchObject({ cause: key, evidence: "en:seafood" });
    },
  );

  it("doesn't hide salmon from someone avoiding only shellfish", () => {
    const salmon = product(
      "Lachsfilet",
      READ_NON_VEGAN,
      ["en:fish"],
      ["en:seafood", "en:fishes"],
    );
    expect(allowed(salmon, avoiding("crustaceans", "molluscs"))).toBe(true);
    expect(allowed(salmon, avoiding("fish"))).toBe(false);
  });

  it.each<[AllergenKey, string, string[]]>([
    ["milk", "Sojajoghurt", ["en:yogurts", "en:non-dairy-yogurts"]],
    ["milk", "Barista Hafer", ["en:milks", "en:milk-substitutes"]],
    ["milk", "Veganer Block", ["en:cheeses", "en:cheese-substitutes"]],
    [
      "milk",
      "Tropical Coconut",
      ["en:milk-chocolates", "en:plant-milk-chocolates"],
    ],
    ["eggs", "Vegan Mayo", ["en:mayonnaises", "en:plant-based-mayonnaises"]],
  ])(
    "%s: keeps %s, which needs both the verdict and the substitute category",
    (key, name, tags) => {
      const root = [tags[0]!];
      const judge = (analysis: string[], categories: string[]) =>
        allowed(product(name, analysis, [], categories), avoiding(key));
      expect(judge(VEGAN, tags)).toBe(true);
      expect(judge(VEGAN, root), "verdict alone").toBe(false);
      expect(judge(READ_NON_VEGAN, tags), "category alone").toBe(false);
    },
  );

  // "Mehrkorn Baguettes" and "Naan bread" are in the dump like this, with a
  // vegan verdict and no gluten tag.
  const PARTLY_READ = [
    "en:palm-oil-content-unknown",
    "en:vegan",
    "en:vegetarian",
  ];

  it.each(AVOID_ALLERGENS)(
    "%s: a list from partly recognised ingredients proves nothing",
    (key) => {
      expect(
        assessAvoidance(product("Mehrkorn", PARTLY_READ), avoiding(key)),
      ).toMatchObject({ allowed: false, rule: "allergen_unknown" });
    },
  );

  it.each(["dairy_free", "gluten_free"] as const)(
    "%s: needs every ingredient recognised",
    (p) => {
      expect(
        assessAvoidance(product("Mehrkorn", PARTLY_READ), pattern(p)),
      ).toMatchObject({ allowed: false, rule: "pattern_unverified" });
      // An OFF palm-oil tag we have never seen is not proof either.
      expect(
        allowed(
          product("Mehrkorn", ["en:palm-oil-something-new", "en:vegan"]),
          pattern(p),
        ),
      ).toBe(false);
    },
  );

  it.each(["palm-oil-free", "palm-oil", "may-contain-palm-oil"])(
    "accepts a list built from ingredients tagged %s",
    (tag) => {
      const row = product("Linsen", [`en:${tag}`, "en:vegan"]);
      expect(allowed(row, avoiding("gluten"))).toBe(true);
      expect(allowed(row, pattern("gluten_free"))).toBe(true);
    },
  );

  it.each(AVOID_ALLERGENS)(
    "%s: a verdict without read ingredients proves nothing",
    (key) => {
      // 8,057 rows carry a verdict but no ingredients, and no palm-oil tag.
      expect(
        assessAvoidance(
          product("Lasagneblätter", ["en:vegan", "en:vegetarian"]),
          avoiding(key),
        ),
      ).toMatchObject({ allowed: false, rule: "allergen_unknown" });
    },
  );

  it("needs read ingredients for dairy-free and gluten-free too", () => {
    const row = product("Lasagneblätter", ["en:vegan", "en:vegetarian"]);
    expect(allowed(row, pattern("dairy_free"))).toBe(false);
    expect(allowed(row, pattern("gluten_free"))).toBe(false);
    expect(allowed(row, pattern("vegan"))).toBe(true);
  });

  it("still finds the peanuts when milk is avoided as well", () => {
    expect(
      assessAvoidance(
        product(
          "Erdnussjoghurt",
          VEGAN,
          [],
          ["en:yogurts", "en:non-dairy-yogurts", "en:peanuts"],
        ),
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
    // "-freie" clears the ingredient it is attached to and nothing else.
    ["Laktosefreie Milch", "dairy_free"],
    ["Zuckerfreier Joghurt", "dairy_free"],
    ["Glutenfreie Salami", "vegetarian"],
    ["Gelatinefreie Schinkenpfanne", "vegetarian"],
    ["Milchzuckerfreier Drink", "dairy_free"],
    ["Weizenalkoholfrei", "gluten_free"],
    ["Käsekokosmilchfrei", "dairy_free"],
    ["Putensalamischweinefrei", "vegetarian"],
    ["Haehnchenschweinefrei", "vegetarian"],
    ["Pastaemmentalersahnefrei", "dairy_free"],
    ["Tofueigelbmayonnaisefrei", "vegan"],
    ["Schweinefleischfrei", "halal"],
    ["Käsesahnefrei", "dairy_free"],
    ["Lachsgarnelenfrei", "vegetarian"],
    ["Dinkelbrotglutenfrei", "gluten_free"],
    ["Nicht gelatinefreie Gummibärchen", "vegetarian"],
    ["Kein gelatinefreies Dessert", "vegetarian"],
    // Umlauts typed as "ae", "oe" and "ue".
    ["Haehnchenbrust", "vegetarian"],
    ["Gefluegelsalat", "vegetarian"],
    ["Doener", "vegetarian"],
    ["Kaesebroetchen", "dairy_free"],
    ["Spaetzle", "gluten_free"],
    ["Ruehrei", "vegan"],
    ["Gluehwein", "halal"],
    // Plurals of words matched whole, and "contains" claims.
    ["Aale", "vegetarian"],
    ["Rehe", "vegetarian"],
    ["Mayos", "vegan"],
    ["Weißbiere", "halal"],
    ["Weizenbiere", "halal"],
    ["Glutenhaltiger Riegel", "gluten_free"],
    ["Gluten-haltige Riegel", "gluten_free"],
    ["Eihaltige Pasta", "vegan"],
    ["Alkoholhaltiges Dessert", "halal"],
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
    ["Ei-freie Nudeln", "vegan"],
    ["Bolognese auf Pflanzenbasis", "vegan"],
    ["Vegane Bratwurst mit Paprika", "vegan"],
    ["Milch-freier Drink", "dairy_free"],
    ["Schinken-frei", "vegetarian"],
    ["Gelatinefreie Gummibärchen", "vegetarian"],
    ["Speck-freie Erbsensuppe", "vegetarian"],
    ["Speckfreie Erbsensuppe", "vegetarian"],
    ["Schweinefreier Eintopf", "halal"],
    ["Milchfreier Drink", "dairy_free"],
    ["Hühnerfreies Frikassee", "vegetarian"],
    ["Haehnchenfreie Suppe", "vegetarian"],
    ["Weizenfreie Suppe", "gluten_free"],
    // The "ue" in "sauer" is not an umlaut.
    ["Milchsauer vergorenes Gemüse", "dairy_free"],
    ["Fleischlosen Eintopf", "vegetarian"],
    ["Haferdrink mit Ananas-Kokos", "vegan"],
    ["Kokosmilch", "dairy_free"],
    ["Erdnussbutter Crunchy", "vegan"],
    ["Reisbrei", "vegan"],
    ["Tamarindenpaste", "vegetarian"],
    ["Linseneintopf ohne Speck", "vegetarian"],
    ["Vegetarische Frikadellenmischung", "vegetarian"],
    ["Glutenfreies Brot", "gluten_free"],
    ["Buchweizenmehl", "gluten_free"],
    ["Honigmelone", "vegan"],
    ["Austernpilze", "vegetarian"],
    ["Weißweinessig", "halal"],
  ] as const)("%s fits %s", (name, p) => {
    expect(allowed(own(name), pattern(p))).toBe(true);
  });

  it.each([
    ["Veganer Käse Schinken Toast", "vegetarian"],
    ["Vegane Soße Hähnchen Reis", "vegetarian"],
    ["Vegane Mayo Käse Sandwich", "dairy_free"],
    ["Vegan halb Rind Burger", "vegetarian"],
    ["Burger Rind-vegan", "vegetarian"],
    // An amount glued to the food word.
    ["2Hähnchenbrustfilets", "vegetarian"],
    ["1Lachsfilet", "vegetarian"],
    ["500gHackfleisch", "vegetarian"],
    ["500 gHack", "vegetarian"],
    ["2Toastbrot", "gluten_free"],
    // "2 g ans" and "1 l achs" are not how these read.
    ["2Gans", "vegetarian"],
    ["1Lachs", "vegetarian"],
    ["Ei2x", "vegan"],
    // Next to the chicken, but describing the sauce.
    ["Hähnchen vegane Soße", "vegetarian"],
    // A compound vouches for itself, not for its neighbour.
    ["Veganmayo Käse Sandwich", "dairy_free"],
    ["Burger Rind bzw. vegan", "vegetarian"],
    ["Vegan bzw. Rind Burger", "vegetarian"],
    ["Burger Rind vegan möglich", "vegetarian"],
    ["Nicht vegane Wurst", "vegetarian"],
    // Probably fine, but the claim isn't directly beside the word.
    ["Schnitzel (vegan)", "vegan"],
    ["Schinkenwürstchen, vegetarisch", "vegetarian"],
    ["Vegane Mini Bratwurst", "vegan"],
  ] as const)("%s doesn't fit %s: the claim isn't about it", (name, p) => {
    expect(allowed(own(name), pattern(p))).toBe(false);
  });

  it.each([
    "Schnitzel vegan",
    "Schnitzel 200g vegan",
    "Schnitzel vegan 2x90g",
    "Schnitzel 100% vegan",
    "Bratwurst vegetarisch vegan",
    "Vegane 4 Bratwurst",
    "Veganschnitzel",
    "2xVeganschnitzel",
    "Reis mit veganem Hähnchen und Paprika",
  ])("%s is meat-free", (name) => {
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

/**
 * Every stem and every claim, in every arrangement. A claim may vouch for a
 * food word only from directly beside it, so exactly those arrangements pass.
 */
describe("a claim clears only the word directly beside it", () => {
  const SEPARATORS = [
    "-",
    " - ",
    "–",
    " – ",
    "—",
    "/",
    " / ",
    "\\",
    "|",
    "+",
    " & ",
    ",",
    ", ",
    ";",
    ": ",
    " (",
    ") ",
    "[",
    "•",
    "·",
    " · ",
    ".",
    "! ",
    "_",
    "*",
    "\u200b",
  ];
  const JOINERS = [" oder ", " bzw. ", " or ", " mit ", " xyz "];
  const FILLERS = ["Tofu", "Tofu Rewe"];
  const GLUED_AMOUNTS = [
    "2",
    "1,5",
    "½",
    "100%",
    "2x",
    "500g",
    "1kg",
    "250ml",
    "1l",
    "4Stk",
    "3er",
    "2x90g",
  ];

  it.each(Object.keys(GERMAN_NAME_AXES))("%s", (key) => {
    const axis = GERMAN_NAME_AXES[key];
    const match = (name: string) =>
      matchGermanAxisNames(name, [{ key } as NameAxis]);
    const stems = [...axis.anywhere, ...axis.wordStart, ...axis.wholeWord];
    const claims = axis.clearedBy.flatMap((c) => [c, `${c}e`, `${c}er`]);
    const wrong: string[] = [];
    const expectClear = (name: string) => {
      if (match(name) !== null) wrong.push(`should clear: ${name}`);
    };
    const expectHit = (name: string) => {
      if (match(name) === null) wrong.push(`should match: ${name}`);
    };

    // A number in front must not undo an exception ("2 Glasnudelsalat" is not
    // "g" + "lasnudelsalat"), nor hide a real match behind one.
    for (const exception of axis.except) {
      for (const amount of ["2", "2 ", "2x", "500g", "500 g"]) {
        expectClear(`${amount}${exception}`);
        expectClear(`${amount}${exception}salat`);
        for (const stem of axis.anywhere) {
          // "Buchweizen" + "mehl" is an exception itself.
          if (match(`${exception}${stem}`) !== null) {
            expectHit(`${amount}${exception}${stem}`);
          }
          expectHit(`${amount}${exception} ${stem}`);
        }
      }
    }
    // A compound claim clears its own word with an amount in front, too.
    for (const claim of axis.clearedBy) {
      for (const stem of axis.anywhere) {
        for (const amount of ["2", "2x", "500g", "500 g"]) {
          expectClear(`${amount}${claim}${stem}`);
          expectHit(`${amount}${claim}${stem} Tofu ${stem}`);
          expectHit(`${amount}${stem}${claim}`);
        }
      }
    }

    for (const stem of stems) {
      for (const ending of ["", "e", "em", "en", "er", "es"]) {
        for (const free of [`${stem}frei${ending}`, `${stem}-frei${ending}`]) {
          expectClear(`${free} Tofu`);
          expectHit(`${free} Tofu ${stem}`);
        }
        expectHit(`zuckerfrei${ending} ${stem}`);
        expectHit(`${stem} frei${ending} Tofu`);
      }
      expectHit(stem);
      const capital = stem.charAt(0).toUpperCase() + stem.slice(1);
      for (const amount of GLUED_AMOUNTS) {
        expectHit(`${amount}${stem}`);
        expectHit(`${amount}${capital} Tofu`);
        expectHit(`Tofu ${stem}${amount}`);
        expectHit(`${stem}${amount}Tofu`);
      }
      for (const claim of claims) {
        expectClear(`${claim} ${stem}`);
        expectClear(`${stem} ${claim}`);
        expectClear(`${claim} 200g ${stem}`);
        expectClear(`${stem} 200g ${claim}`);
        expectClear(`Tofu ${claim} ${stem} Tofu`);
        for (const amount of GLUED_AMOUNTS) {
          expectClear(`${claim} ${amount}${stem}`);
          expectClear(`${stem}${amount} ${claim}`);
          expectHit(`${claim} Tofu ${amount}${stem}`);
          expectHit(`${claim} ${amount}Tofu ${stem}`);
          expectHit(`${stem}${amount} Tofu ${claim}`);
          expectHit(`${stem} ${amount}Tofu ${claim}`);
        }

        // The claim is directly beside the word but belongs to the next one.
        expectHit(`${stem} ${claim} Tofu`);
        expectHit(`${stem} nicht ${claim}`);
        expectHit(`nicht ${claim} ${stem}`);
        for (const between of [...SEPARATORS, ...JOINERS]) {
          expectHit(`${stem}${between}${claim}`);
          expectHit(`${claim}${between}${stem}`);
        }
        for (const filler of FILLERS) {
          for (const sep of [" ", ...SEPARATORS]) {
            expectHit(`${stem}${sep}${filler} ${claim}`);
            expectHit(`${stem} ${filler}${sep}${claim}`);
            expectHit(`${claim}${sep}${filler} ${stem}`);
            expectHit(`${claim} ${filler}${sep}${stem}`);
          }
        }
        // One claim never covers two food words, on either side of it.
        for (const other of [stems[0], stems[stems.length - 1]]) {
          expectHit(`${claim} ${other} ${stem}`);
          expectHit(`${stem} ${other} ${claim}`);
          expectHit(`${stem} ${claim} ${other}`);
        }
      }
    }
    expect(wrong.slice(0, 20)).toEqual([]);
  });
});

/**
 * "a", "o" or "u" before a stem starting with "e" looks like a typed-out umlaut
 * ("Pastaemmentaler"), so each prefix ends in one of them.
 */
describe("a joined -frei clears one listed stem and nothing longer", () => {
  const PREFIXES = ["Pasta", "Mango", "Tofu"];
  const FREE = ["frei", "freie", "freiem", "freien", "freier", "freies"];

  it.each(Object.keys(GERMAN_NAME_AXES))("%s", (key) => {
    const axis = GERMAN_NAME_AXES[key];
    const matches = (name: string) =>
      matchGermanAxisNames(name, [{ key } as NameAxis]) !== null;
    const stems = [...axis.anywhere, ...axis.wordStart, ...axis.wholeWord];
    const wrong: string[] = [];

    for (const stem of stems) {
      for (const free of FREE) {
        for (const join of ["", "e", "en", "er", "n", "s"]) {
          if (matches(`${stem}${join}${free}`)) {
            wrong.push(`should clear: ${stem}${join}${free}`);
          }
        }
      }
    }

    for (const stem of axis.anywhere) {
      for (const prefix of PREFIXES) {
        // Reading "ae" as an umlaut must not lose the stem.
        if (!matches(`${prefix}${stem}`)) {
          wrong.push(`should match: ${prefix}${stem}`);
        }
        for (const free of FREE) {
          for (const last of ["", ...stems]) {
            const word = `${prefix}${stem}${last}${free}`;
            if (!matches(word)) wrong.push(`should match: ${word}`);
          }
        }
      }
    }
    expect(wrong.slice(0, 20)).toEqual([]);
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
        excludedAnalysisTags: [
          "en:vegan-status-unknown",
          "en:palm-oil-content-unknown",
        ],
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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assessAvoidance,
  type AvoidanceSubject,
  type AvoidanceVerdict,
} from "../avoidanceFilter";
import {
  DIETARY_PATTERNS,
  NAME_TOKENS,
  type DietaryPattern,
} from "../../preferences/vocabulary";

function judge(
  name: string,
  diet: DietaryPattern,
  row: Partial<AvoidanceSubject> = {},
  locale = "en-GB",
): AvoidanceVerdict {
  return assessAvoidance(
    {
      id: "food",
      name,
      allergenTags: null,
      categoryTags: null,
      isOwn: true,
      ...row,
    },
    {
      locale,
      dietaryPatterns: [diet],
      avoidAllergens: [],
      avoidFoods: [],
    },
  );
}

const brokenDiets = (name: string, row?: Partial<AvoidanceSubject>) =>
  DIETARY_PATTERNS.filter((diet) => !judge(name, diet, row).allowed).sort();

/** The same switch as the app's language setting. */
const offerGerman = (isOn: boolean) =>
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", isOn ? "1" : "");

afterEach(() => vi.unstubAllEnvs());

const DAIRY: DietaryPattern[] = ["dairy_free", "vegan"];
const GLUTEN: DietaryPattern[] = ["gluten_free"];
const FISH: DietaryPattern[] = ["vegan", "vegetarian"];
const MEAT: DietaryPattern[] = ["pescatarian", "vegan", "vegetarian"];
const PORK: DietaryPattern[] = ["halal", "kosher", ...MEAT];

/** A name, its clearly labelled partner, and every diet each one breaks. */
const PAIRS: [string, DietaryPattern[], string, DietaryPattern[]][] = [
  // The names Brad approved.
  ["Wheat free rye bread", GLUTEN, "Gluten free bread", []],
  ["Free from dairy bread", GLUTEN, "Free from gluten bread", []],
  [
    "Cheese sandwich",
    ["dairy_free", "gluten_free", "vegan"],
    "Gluten free sandwich",
    [],
  ],
  ["Tomato toastie", GLUTEN, "Gluten free toastie", []],
  ["Falafel wrap", GLUTEN, "Gluten free falafel wrap", GLUTEN],
  ["Falafel sub", GLUTEN, "Gluten free sub", []],
  ["Tomato panini", GLUTEN, "Gluten free panini", []],
  ["Burger bun", GLUTEN, "Gluten free burger bun", []],
  ["Scotch broth", GLUTEN, "Vegetable broth", []],
  ["Broth mix", GLUTEN, "Vegetable broth", []],
  ["Lactose Free Milk", DAIRY, "Dairy Free Milk", []],
  ["Lactofree Milk", DAIRY, "Oat Milk", []],
  ["Cow's milk free goat's cheese", DAIRY, "Vegan cheese", []],
  ["Butterfish", FISH, "Vegan butterfish", []],
  ["Omakase", ["kosher", ...FISH], "Vegan omakase", []],
  ["Marshmallows", PORK, "Vegan marshmallows", []],
  ["Bone broth", MEAT, "Vegan bone broth", []],
  [
    "Butterfly Cakes",
    ["dairy_free", "gluten_free", "vegan"],
    "Vegan gluten free butterfly cakes",
    [],
  ],
  // The same kinds of gap.
  ["Marshmallows", PORK, "Halal marshmallows", MEAT],
  ["Mince pies", ["gluten_free", ...MEAT], "Gluten free pies", []],
  ["Chocolate cake", ["gluten_free", "vegan"], "Rice cakes", []],
  [
    "Margherita pizza",
    ["dairy_free", "gluten_free", "vegan"],
    "Gluten free vegan pizza",
    [],
  ],
  ["Chocolate chip cookies", GLUTEN, "Gluten free chocolate chip cookies", []],
  ["Soy sauce", GLUTEN, "Gluten free soy sauce", []],
  ["Beef burger", ["gluten_free", ...MEAT], "Gluten free bean burger", GLUTEN],
  ["Shepherd's pie", MEAT, "Vegetarian shepherd's pie", []],
  ["Black pudding", ["gluten_free", ...PORK], "Rice pudding", []],
  ["Feta salad", DAIRY, "Vegan feta salad", []],
  ["Red Leicester", DAIRY, "Vegan red Leicester", []],
  ["Water kefir", [], "Vegan kefir", []],
  ["Garlic mayo", ["vegan"], "Vegan garlic mayo", []],
  ["Halibut", FISH, "Vegan halibut", []],
  ["Scampi", ["kosher", ...FISH], "Vegan scampi", []],
];

describe("names of foods with no tags", () => {
  it.each(PAIRS)("%s breaks %j; %s breaks %j", (blocked, a, safe, b) => {
    offerGerman(false);
    expect(brokenDiets(blocked)).toEqual([...a].sort());
    expect(brokenDiets(safe)).toEqual([...b].sort());
  });

  it("blocks each of them with German on as well", () => {
    for (const [name, diets] of PAIRS) {
      offerGerman(true);
      expect(brokenDiets(name), name).toEqual(expect.arrayContaining(diets));
    }
  });

  it.each(["Lactose Free Milk", "Marshmallows", "Butterfish"])(
    "applies to %s in the catalogue and in the German market",
    (name) => {
      offerGerman(false);
      expect(judge(name, "vegan", { isOwn: false }).allowed).toBe(false);
      expect(judge(name, "vegan", {}, "de-DE").allowed).toBe(false);
    },
  );

  it("reads German claims about words both languages use", () => {
    offerGerman(true);
    expect(judge("Vegane Marshmallows", "vegan", {}, "de-DE").allowed).toBe(
      true,
    );
    expect(judge("Glutenfreie Pizza", "gluten_free").allowed).toBe(true);
  });
});

describe("a claim excuses only the food beside it", () => {
  it.each<[string, DietaryPattern]>([
    ["Chicken with vegan mayo", "vegan"],
    ["Vegan mayo chicken", "vegan"],
    ["Vegan mayo egg sandwich", "vegan"],
    ["Bread and vegan butter with cheese", "vegan"],
    ["Chicken, vegan mayo", "vegetarian"],
    ["Bacon sandwich (gluten free bread)", "gluten_free"],
    ["Gluten free oat biscuits", "gluten_free"],
    ["Egg and gluten free toast", "vegan"],
    ["Dairy free chicken nuggets", "vegetarian"],
    ["Non-vegan cheese", "vegan"],
    ["Not gluten free bread", "gluten_free"],
    ["Free from bread", "gluten_free"],
    ["Milk free cheese", "dairy_free"],
    ["Non-dairy creamer with milk protein", "dairy_free"],
  ])("%s stays blocked for %s", (name, diet) => {
    offerGerman(false);
    expect(judge(name, diet).allowed).toBe(false);
  });

  it.each<[string, DietaryPattern]>([
    ["White bread (gluten free)", "gluten_free"],
    ["Bread, gluten free", "gluten_free"],
    ["Bread gluten and dairy free, gluten free", "gluten_free"],
    ["Gluten free white sliced bread", "gluten_free"],
    ["Gluten free bread flour", "gluten_free"],
    ["Gluten free, wheat free bread, gluten free", "gluten_free"],
    ["Made without gluten bread", "gluten_free"],
    ["Vegan cream cheese", "dairy_free"],
    ["Vegan mac & cheese", "dairy_free"],
    ["Vegan strawberry ice cream", "vegan"],
    ["Vegan-friendly cheese", "vegan"],
    ["Milk free chocolate", "vegan"],
    ["Meat free 8 sausages", "vegetarian"],
    ["Meat free 300g sausages", "vegetarian"],
    ["Bacon substitute", "vegetarian"],
    ["Vegetable stew without beef, vegetarian", "vegetarian"],
    ["Peanut butter", "vegan"],
    ["Red kidney beans", "vegan"],
    ["Wafer thin turkey", "gluten_free"],
    ["Burger sauce", "vegetarian"],
    ["Mushroom burger", "vegetarian"],
    ["Trout pate", "pescatarian"],
    ["Fish burger", "pescatarian"],
    ["Chicken burrito bowl", "gluten_free"],
    ["Alcohol free lager", "halal"],
  ])("%s is allowed for %s", (name, diet) => {
    offerGerman(false);
    expect(judge(name, diet).allowed).toBe(true);
  });
});

describe("tagged foods and allergies are unchanged", () => {
  it.each([false, true])("only ever adds blocks (German on: %s)", (isOn) => {
    offerGerman(isOn);
    const words = Object.values(NAME_TOKENS).flat();
    const names = words.flatMap((word) => [
      word,
      `${word}s`,
      `Vegan ${word}`,
      `Gluten free ${word} with rice`,
      `Rice and ${word}`,
    ]);
    for (const name of names) {
      for (const diet of DIETARY_PATTERNS) {
        // A tag that means nothing, so only the older rules run.
        const before = judge(name, diet, { categoryTags: ["en:snacks"] });
        if (!before.allowed) {
          expect(judge(name, diet), `${name} / ${diet}`).toEqual(before);
        }
      }
    }
  });

  // Every one of these would be blocked by name if it had no tags.
  it.each<[string, DietaryPattern]>([
    ["Marshmallows", "vegan"],
    ["Chocolate cake", "gluten_free"],
    ["Lactose Free Milk", "dairy_free"],
  ])("%s with any tag is allowed for %s", (name, diet) => {
    expect(judge(name, diet).allowed).toBe(false);
    for (const row of [
      { allergenTags: [] },
      { allergenTags: ["en:nuts"] },
      { categoryTags: ["en:snacks"] },
      { ingredientsAnalysisTags: ["en:vegan-status-unknown"] },
    ]) {
      expect(judge(name, diet, row).allowed, JSON.stringify(row)).toBe(true);
    }
  });

  it("still excludes an untagged food for its allergens, not its name", () => {
    const verdict = assessAvoidance(
      {
        id: "food",
        name: "Marshmallows",
        allergenTags: null,
        categoryTags: null,
      },
      { dietaryPatterns: ["vegan"], avoidAllergens: ["milk"], avoidFoods: [] },
    );
    expect(verdict).toMatchObject({ rule: "allergen_unknown" });
  });

  it("ignores names when no diet is set", () => {
    const verdict = assessAvoidance(
      {
        id: "food",
        name: "Marshmallows",
        allergenTags: null,
        categoryTags: [],
      },
      { dietaryPatterns: [], avoidAllergens: [], avoidFoods: [] },
    );
    expect(verdict.allowed).toBe(true);
  });
});

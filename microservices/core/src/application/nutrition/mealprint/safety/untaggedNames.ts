/**
 * A stricter reading of English names, for foods with no tags at all.
 *
 * The rules in `vocabulary.ts` let one claim clear a whole name, so "Lactose Free
 * Milk" was offered to a vegan, and they don't know that a sandwich holds bread.
 * A tagged food has its tags as a second check. An untagged one has only its
 * name, so this runs after those rules and can only add blocks.
 */

import {
  NAME_TOKENS,
  singularise,
  type NameAxis,
} from "../preferences/vocabulary";
import { DENYING_WORDS, nameWords, type NameWord } from "./germanMarket";

interface UntaggedWord {
  word: string;
  /** Counts only directly after one of these: "bone broth". */
  onlyAfter?: readonly string[];
  /** Counts only directly before one of these: "butterfly cake". */
  onlyBefore?: readonly string[];
  /** Doesn't count directly after one of these: "rice cake". */
  notAfter?: readonly string[];
  /** Doesn't count directly before one of these: "pizza base". */
  notBefore?: readonly string[];
}

interface UntaggedAxis {
  /** Words the English rules don't know. Singular. */
  words: readonly (string | UntaggedWord)[];
  /**
   * Claims that rule out the WHOLE group. The same test as `SHARED_WORDS` in
   * `germanMarket.ts`: "lactose free" is still dairy, "wheat free" may be rye,
   * "milk free" may be goat's cheese, and "free from" doesn't say from what.
   */
  claims: readonly string[];
  /** Words that still belong to the claim after an excused one: "vegan cream cheese". */
  forms: readonly string[];
}

const PLANT_BASED = [
  "vegan",
  "plantbased",
  "pflanzlich",
  "aufpflanzenbasis",
] as const;
const MEAT_FREE = [
  ...PLANT_BASED,
  "vegetarian",
  "vegetarisch",
  "veggie",
  "meatfree",
  "meatless",
  "fleischfrei",
] as const;

const VEGETABLE_FILLINGS = [
  "aubergine",
  "bean",
  "beetroot",
  "butternut",
  "cauli",
  "cauliflower",
  "chickpea",
  "falafel",
  "fruit",
  "halloumi",
  "jackfruit",
  "lentil",
  "mushroom",
  "nut",
  "paneer",
  "plant",
  "potato",
  "quinoa",
  "seitan",
  "soya",
  "spinach",
  "squash",
  "tempeh",
  "tofu",
  "veg",
  "vege",
  "vegetable",
];

/** "trout pate", "sweetcorn kebab". Fish is left to the seafood group. */
const FILLINGS_WITHOUT_MEAT = [
  ...VEGETABLE_FILLINGS,
  ...NAME_TOKENS.seafood,
  "sweetcorn",
];

/** "burger buns", "hot dog relish": sold for a burger, not a burger. */
const BURGER_EXTRAS = [
  "bun",
  "cheese",
  "gherkin",
  "mix",
  "relish",
  "roll",
  "sauce",
  "seasoning",
];

/** Gelatine: from pigs unless the name says otherwise. */
const GELATINE_SWEETS: readonly (string | UntaggedWord)[] = [
  "marshmallow",
  "mallow",
  "gummy",
  { word: "cotta", onlyAfter: ["panna"] },
  {
    word: "jelly",
    notAfter: [
      "butter",
      "chilli",
      "cranberry",
      "mint",
      "pepper",
      "quince",
      "redcurrant",
      "royal",
    ],
    notBefore: ["bean"],
  },
];

const PLANT_MILKS = ["almond", "coconut", "oat", "soy", "soya"];

const UNTAGGED_AXES: Readonly<Record<string, UntaggedAxis>> = {
  meat: {
    words: [
      ...GELATINE_SWEETS,
      { word: "broth", onlyAfter: ["bone"] },
      { word: "stock", onlyAfter: ["bone"] },
      { word: "dog", onlyAfter: ["hot"], notBefore: BURGER_EXTRAS },
      { word: "pudding", onlyAfter: ["black", "white"] },
      { word: "pie", onlyAfter: ["cottage", "shepherd"] },
      { word: "blanket", onlyAfter: ["in"] },
      {
        word: "burger",
        notAfter: FILLINGS_WITHOUT_MEAT,
        notBefore: BURGER_EXTRAS,
      },
      { word: "kebab", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "kofta", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "pate", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "wing", notAfter: FILLINGS_WITHOUT_MEAT },
      "biltong",
      { word: "bolognese", notAfter: FILLINGS_WITHOUT_MEAT },
      "bratwurst",
      "bresaola",
      "boeuf",
      "cheeseburger",
      "collagen",
      "doner",
      "drumstick",
      "frankfurter",
      "goose",
      "haggis",
      "jambon",
      "jamon",
      { word: "hamburger", notBefore: BURGER_EXTRAS },
      { word: "hotdog", notBefore: BURGER_EXTRAS },
      { word: "iberico", notBefore: ["cheese"] },
      { word: "jerky", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "kiev", notAfter: FILLINGS_WITHOUT_MEAT },
      "meatloaf",
      "mortadella",
      "nduja",
      { word: "nugget", notAfter: FILLINGS_WITHOUT_MEAT },
      "oxtail",
      "pastrami",
      "peperami",
      "pheasant",
      "pollo",
      "poulet",
      "poultry",
      { word: "ragu", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "rasher", notAfter: FILLINGS_WITHOUT_MEAT },
      "rib",
      "rump",
      { word: "serrano", notBefore: ["chilli", "pepper"] },
      "sirloin",
      "saucisson",
      "scratching",
      "suet",
      "tenderloin",
      "tripe",
    ],
    claims: MEAT_FREE,
    forms: [
      "burger",
      "jerky",
      "kebab",
      "meatball",
      "mince",
      "pate",
      "rasher",
      "rib",
      "sausage",
      "steak",
      "wing",
    ],
  },
  pork: {
    words: [
      ...GELATINE_SWEETS,
      { word: "pudding", onlyAfter: ["black", "white"] },
      { word: "blanket", onlyAfter: ["in"] },
      { word: "iberico", notBefore: ["cheese"] },
      { word: "serrano", notBefore: ["chilli", "pepper"] },
      "bratwurst",
      "jambon",
      "jamon",
      "mortadella",
      "nduja",
      "peperami",
      "scratching",
    ],
    claims: [...MEAT_FREE, "porkfree", "halal", "kosher"],
    forms: ["sausage"],
  },
  seafood: {
    words: [
      { word: "sole", onlyAfter: ["dover", "lemon"] },
      { word: "sauce", onlyAfter: ["worcester", "worcestershire"] },
      {
        word: "sushi",
        notAfter: [...VEGETABLE_FILLINGS, "avocado", "cucumber"],
        notBefore: ["ginger", "nori", "rice", "seasoning", "vinegar"],
      },
      "barramundi",
      "basa",
      "bream",
      "butterfish",
      "catfish",
      "ceviche",
      "cockle",
      "cuttlefish",
      "dashi",
      "eel",
      "fishcake",
      "hake",
      "halibut",
      "kedgeree",
      "langoustine",
      "monkfish",
      "omakase",
      "pilchard",
      "plaice",
      "sashimi",
      "snapper",
      "sprat",
      "swordfish",
      "tilapia",
      "turbot",
      "whelk",
    ],
    claims: [...PLANT_BASED, "vegetarian", "vegetarisch", "veggie"],
    forms: [],
  },
  shellfish: {
    words: [
      "cockle",
      "cuttlefish",
      "langoustine",
      "omakase",
      "scampi",
      "seafood",
      "whelk",
    ],
    claims: [
      ...PLANT_BASED,
      "vegetarian",
      "vegetarisch",
      "veggie",
      "shellfishfree",
    ],
    forms: [],
  },
  honey: { words: [], claims: [...PLANT_BASED, "honeyfree"], forms: [] },
  dairy: {
    words: [
      // Buttercream.
      { word: "butterfly", onlyBefore: ["bun", "cake"] },
      { word: "chocolate", onlyAfter: ["white"] },
      {
        word: "pizza",
        notBefore: [
          "base",
          "crust",
          "dough",
          "flour",
          "sauce",
          "seasoning",
          "topping",
        ],
      },
      { word: "lasagne", notBefore: ["pasta", "sheet"] },
      { word: "lasagna", notBefore: ["pasta", "sheet"] },
      { word: "cappuccino", notAfter: PLANT_MILKS },
      { word: "latte", notAfter: PLANT_MILKS },
      { word: "milkshake", notAfter: PLANT_MILKS },
      "brie",
      "burrata",
      "buttered",
      "buttercream",
      "buttermilk",
      "butterscotch",
      "buttery",
      "camembert",
      "cheeseburger",
      "cheesy",
      "creme",
      "edam",
      "emmental",
      "feta",
      "fromage",
      "gelato",
      "gorgonzola",
      "gouda",
      "gruyere",
      "hollandaise",
      { word: "kefir", notAfter: ["coconut", "water"] },
      "labneh",
      { word: "leicester", onlyAfter: ["red"] },
      "manchego",
      "paneer",
      "pecorino",
      "provolone",
      "quark",
      "quesadilla",
      "raita",
      "reggiano",
      "roquefort",
      "skyr",
      "stilton",
      "tzatziki",
      "wensleydale",
    ],
    claims: [...PLANT_BASED, "dairyfree", "milchfrei"],
    forms: ["cheese", "cheesecake", "cream", "yoghurt", "yogurt"],
  },
  egg: {
    words: [
      { word: "cake", notAfter: ["corn", "lentil", "oat", "potato", "rice"] },
      {
        word: "muffin",
        notAfter: ["bottom", "breakfast", "english", "toasting"],
      },
      {
        word: "waffle",
        notAfter: ["brown", "potato"],
        notBefore: ["cut", "fry"],
      },
      { word: "pudding", onlyAfter: ["sponge", "toffee", "yorkshire"] },
      "aioli",
      "brownie",
      "cupcake",
      "eclair",
      "gateau",
      "hollandaise",
      "macaron",
      "mayo",
      "nougat",
      "pancake",
      "profiterole",
      "sponge",
      "trifle",
    ],
    claims: [...PLANT_BASED, "eggfree", "eifrei"],
    forms: ["cake"],
  },
  gluten: {
    words: [
      // Barley.
      { word: "broth", onlyAfter: ["scotch", "scottish"] },
      { word: "broth", onlyBefore: ["mix"] },
      { word: "ale", notAfter: ["ginger"] },
      { word: "beer", notAfter: ["ginger", "root"] },
      "lager",
      "malt",
      "malted",
      { word: "sauce", onlyAfter: ["soy", "soya"] },
      { word: "cake", notAfter: ["corn", "lentil", "rice"] },
      { word: "roll", notAfter: ["paper"] },
      { word: "tart", notBefore: ["cherry"] },
      {
        word: "burger",
        notAfter: ["bunless"],
        notBefore: ["gherkin", "relish", "sauce", "seasoning"],
      },
      {
        word: "pudding",
        onlyAfter: [
          "black",
          "christmas",
          "sponge",
          "suet",
          "toffee",
          "white",
          "yorkshire",
        ],
      },
      { word: "egg", onlyAfter: ["scotch"] },
      { word: "finger", onlyAfter: ["fish"] },
      "bao",
      "bap",
      "battenberg",
      "biscuit",
      "bloomer",
      "breaded",
      "breadstick",
      "brownie",
      "bun",
      { word: "burrito", notAfter: ["naked"], notBefore: ["bowl"] },
      "calzone",
      "cannelloni",
      "cheeseburger",
      "conchiglie",
      "cookie",
      "crispbread",
      "croquette",
      "crouton",
      "crumbed",
      "crumble",
      "cupcake",
      "digestive",
      "dough",
      "dumpling",
      "eclair",
      "enchilada",
      "farfalle",
      "farro",
      "filo",
      "fishcake",
      "flatbread",
      "freekeh",
      "gateau",
      "gingerbread",
      "goujon",
      "gyoza",
      "hamburger",
      "hotdog",
      { word: "dog", onlyAfter: ["hot"] },
      "kiev",
      "linguine",
      "matzo",
      "nugget",
      "orzo",
      "panettone",
      "panini",
      "pappardelle",
      "pierogi",
      "pizza",
      "pretzel",
      "profiterole",
      "quesadilla",
      "ramen",
      "rigatoni",
      "rusk",
      "samosa",
      "sandwich",
      "seitan",
      "shortbread",
      "shortcake",
      "sponge",
      "stollen",
      "strudel",
      "stuffing",
      "sub",
      "tagliolini",
      "teacake",
      "tartlet",
      "tempura",
      "toast",
      "toastie",
      "tortellini",
      "tortelloni",
      "trifle",
      "udon",
      {
        word: "vermicelli",
        notAfter: ["bean", "potato", "rice"],
        notBefore: ["rice"],
      },
      { word: "wafer", notBefore: ["thin"] },
      "wellington",
      "wonton",
    ],
    claims: ["glutenfree", "glutenfrei", "gf"],
    // "gluten free burger bun", "gluten free bread flour".
    forms: [
      "baguette",
      "biscuit",
      "bread",
      "bun",
      "cake",
      "cookie",
      "cracker",
      "crouton",
      "crust",
      "dough",
      "flatbread",
      "flour",
      "fusilli",
      "loaf",
      "noodle",
      "pasta",
      "penne",
      "roll",
      "sandwich",
      "sponge",
    ],
  },
};

// Alcohol has no entry: its words are left to the rules in `vocabulary.ts`.

/** What "free" can follow, or "free from" can name. */
const FREE_FROM_GROUPS: ReadonlySet<string> = new Set([
  "added",
  "alcohol",
  "dairy",
  "egg",
  "fat",
  "fish",
  "gelatine",
  "gluten",
  "honey",
  "lactose",
  "meat",
  "milk",
  "nut",
  "pork",
  "seafood",
  "shellfish",
  "soya",
  "sugar",
  "wheat",
]);

/**
 * Groups that can share one "free": "gluten and dairy free". Not egg or milk,
 * because "egg and gluten free toast" is egg on toast.
 */
const SHARED_FREE_GROUPS: ReadonlySet<string> = new Set([
  "dairy",
  "gluten",
  "lactose",
  "wheat",
]);

/** "meat substitute", "bacon alternative". */
const STAND_INS = ["alternative", "analogue", "replacement", "substitute"];

/**
 * Words that may stand between a claim and the food: "gluten free white bread",
 * "vegan garlic mayo". Each is a look, a size, a way of cooking, or a flavour
 * nobody would call vegan or gluten free by itself, so the claim is about the
 * food after it. Anything not listed blocks, so a word nobody thought of is safe.
 *
 * ⚠ Never add a food that is itself sold as free-from: "vegan mayo chicken" and
 * "gluten free oat biscuits" say nothing about the chicken or the biscuits.
 */
const DESCRIPTIONS: ReadonlySet<string> = new Set(
  `butterfly artisan baby back baked bbq best big black blue brown cajun chargrilled chunky
  classic clotted cocktail cold condensed cooked creamy crispy  crunchy
  crusty curried crushed cut dark deep deluxe double dried extra farmhouse fiery
  firm flavour flavoured fresh fried frozen fruity giant golden grated grilled
  ground handmade homemade hot ice iced irish italian jumbo juicy katsu large
  light little long luxury mature medium mexican mild mini minced mixed
  multigrain multiseed natural new organic original peppered plain premium
   pulled quick red reduced roast roasted rustic salted savoury scottish
  sea seeded short shredded single skinny sliced small smoked smokey smoky smooth
  soft sour southern spiced spicy sticky stonebaked streaky strong style sweet
  tasty tex thai thick thin tiger toasted traditional ultimate vintage warm
  whipped white whole wholegrain wholemeal
  apple apricot aubergine banana basil beetroot berry blackberry blackcurrant
  blueberry butternut caramel carrot cherry chilli chive chocolate cinnamon
  coconut coffee courgette cranberry cumin fruit garlic ginger grape herb kale
  lavender leek lemon lime mango maple mint mushroom olive onion orange paprika
  passion peach pear pepper pineapple pistachio plum potato pumpkin raisin
  raspberry rhubarb rosemary sage salt spinach squash strawberry sultana tomato
   turmeric vanilla vegetable veg yuzu
  chip chunk katsu mac macaroni margherita quarter pounder caterpillar victoria
  topped puff rolled shortcrust hoisin peri shawarma  tikka caramelised cumberland lincolnshire korean buffalo ripple pound green marble multi grain english cornish jaffa`
    .split(/\s+/u)
    .map(singularise),
);

/** One "vegan" or "gluten and dairy free" in the name. */
interface Claim {
  start: number;
  /** The word after the claim. */
  end: number;
  says: readonly string[];
}

/** A forbidden food in the name: "bread", or "bone broth" as one food. */
interface Food {
  start: number;
  end: number;
  text: string;
}

const isWord = (text: string, word: string): boolean =>
  text === `${word}s` || singularise(text) === singularise(word);

const isOneOf = (text: string | undefined, list: readonly string[]): boolean =>
  text !== undefined && list.some((entry) => isWord(text, entry));

/** Amounts say nothing, and would come between "meat free" and "8 sausages". */
const withoutAmounts = (name: string): string =>
  name
    .replace(
      /(?<![\p{L}\p{N}])\d[\d.,/]*\s?(?:g|kg|ml|cl|l|oz|lb|pk|pack|x)?(?![\p{L}\p{N}])/giu,
      " ",
    )
    .replace(/\b(mac|macaroni)\s*(?:and|'?n'?|&)\s*(?=cheese\b)/giu, "$1 ");

/** The word before `index`, stepping over a possessive: "shepherd's pie". */
function indexBefore(words: readonly NameWord[], index: number): number {
  return words[index - 1]?.text === "s" ? index - 2 : index - 1;
}

function foodAt(
  words: readonly NameWord[],
  index: number,
  axis: NameAxis,
): Food | null {
  const { text } = words[index];
  const previous = indexBefore(words, index);
  const before = words[previous]?.text;
  const after = words[index + 1]?.text;

  const known = axis.tokens.find((token) => isWord(text, token));
  if (known !== undefined) {
    const qualifier = axis.tokenQualifiers?.[known];
    if (
      !isOneOf(before, qualifier?.before ?? []) &&
      !isOneOf(after, qualifier?.after ?? [])
    ) {
      return { start: index, end: index + 1, text };
    }
  }

  const entry = UNTAGGED_AXES[axis.key].words
    .map((word) => (typeof word === "string" ? { word } : word))
    .find(
      ({ word, onlyAfter, onlyBefore, notAfter, notBefore }) =>
        isWord(text, word) &&
        (onlyAfter === undefined || isOneOf(before, onlyAfter)) &&
        (onlyBefore === undefined || isOneOf(after, onlyBefore)) &&
        !isOneOf(before, notAfter ?? []) &&
        !isOneOf(after, notBefore ?? []),
    );
  if (entry === undefined) return null;
  return {
    start: entry.onlyAfter === undefined ? index : previous,
    end: entry.onlyBefore === undefined ? index + 1 : index + 2,
    text,
  };
}

const ALL_CLAIMS: ReadonlySet<string> = new Set(
  Object.values(UNTAGGED_AXES).flatMap(({ claims }) => claims),
);

/** "vegan", "vegans", "vegane". */
const claimWord = (text: string): string | undefined =>
  [text, singularise(text), text.replace(/e[mnrs]?$/u, "")].find((word) =>
    ALL_CLAIMS.has(word),
  );

/** The claim that begins at `start`, or `null`. "Not vegan" makes no claim. */
function claimAt(words: readonly NameWord[], start: number): Claim | null {
  if (DENYING_WORDS.has(words[start - 1]?.text)) return null;

  const single = claimWord(words[start].text);
  if (single !== undefined) {
    const end = words[start + 1]?.text === "friendly" ? start + 2 : start + 1;
    return { start, end, says: [single] };
  }

  const group = (index: number) => singularise(words[index]?.text ?? "");
  // "free from gluten", "without dairy".
  const named = ["free from", "without"].find((phrase) =>
    phrase.split(" ").every((word, step) => words[start + step]?.text === word),
  );
  if (named !== undefined) {
    const index = start + named.split(" ").length;
    return FREE_FROM_GROUPS.has(group(index))
      ? { start, end: index + 1, says: [`${group(index)}free`] }
      : null;
  }

  // "gluten free", "gluten, wheat and dairy free".
  const groups: string[] = [];
  let index = start;
  while (SHARED_FREE_GROUPS.has(group(index)) && group(index + 1) !== "free") {
    groups.push(group(index));
    index += ["and", "or"].includes(group(index + 1)) ? 2 : 1;
  }
  if (!FREE_FROM_GROUPS.has(group(index)) || group(index + 1) !== "free") {
    return null;
  }
  return {
    start,
    end: index + 2,
    says: [...groups, group(index)].map((name) => `${name}free`),
  };
}

function findClaims(words: readonly NameWord[]): Claim[] {
  const claims: Claim[] = [];
  let index = 0;
  while (index < words.length) {
    const claim = claimAt(words, index);
    if (claim !== null) claims.push(claim);
    index = claim?.end ?? index + 1;
  }
  return claims;
}

/** Is there a claim directly before the food, with only descriptions between? */
function isClaimedBefore(
  words: readonly NameWord[],
  food: Food,
  axis: NameAxis,
  claims: readonly Claim[],
): boolean {
  const { claims: accepted, forms } = UNTAGGED_AXES[axis.key];
  const isForm = isOneOf(food.text, forms);
  let index = food.start;
  while (index > 0 && words[index].isCompound) {
    const claim = claims.find(({ end }) => end === index);
    if (claim?.says.some((said) => accepted.includes(said))) return true;
    if (claim !== undefined) index = claim.start;
    else if (DESCRIPTIONS.has(singularise(words[index - 1].text))) index -= 1;
    else if (isForm && foodAt(words, index - 1, axis) !== null) index -= 1;
    else return false;
  }
  return false;
}

/** "Penne (gluten free)". In "chicken, vegan mayo" the claim is about the mayo. */
function isClaimedAfter(
  words: readonly NameWord[],
  food: Food,
  axis: NameAxis,
  claims: readonly Claim[],
): boolean {
  const said: string[] = [];
  let index = food.end;
  let claim = claims.find(({ start }) => start === index);
  while (claim !== undefined) {
    said.push(...claim.says);
    index = claim.end;
    claim = claims.find(({ start }) => start === index);
  }
  return (
    words[index]?.isCompound !== true &&
    said.some((name) => UNTAGGED_AXES[axis.key].claims.includes(name))
  );
}

/** "no beef", "bacon alternative". */
function isDenied(
  words: readonly NameWord[],
  food: Food,
  axis: NameAxis,
): boolean {
  const next = words[food.end];
  return (
    (words[food.start].isCompound &&
      ["no", "without"].includes(words[food.start - 1].text)) ||
    (["meat", "pork"].includes(axis.key) &&
      next?.isCompound === true &&
      isOneOf(next.text, STAND_INS))
  );
}

/** The first word in `name` that belongs to one of `axes`, or `null`. */
export function matchUntaggedName(
  name: string,
  axes: readonly NameAxis[],
): string | null {
  const words = nameWords(withoutAmounts(name));
  const claims = findClaims(words);
  // The "milk" in "milk free" is not a food.
  const isInClaim = (index: number) =>
    claims.some(({ start, end }) => start <= index && index < end);

  for (const axis of axes) {
    if (UNTAGGED_AXES[axis.key] === undefined) continue;
    for (let index = 0; index < words.length; index += 1) {
      const food = isInClaim(index) ? null : foodAt(words, index, axis);
      if (
        food !== null &&
        !isDenied(words, food, axis) &&
        !isClaimedBefore(words, food, axis, claims) &&
        !isClaimedAfter(words, food, axis, claims)
      ) {
        return food.text;
      }
    }
  }
  return null;
}

/**
 * A stricter reading of English names, for foods with no tags at all.
 *
 * The rules in `vocabulary.ts` let one claim clear a whole name, so "Lactose Free
 * Milk" was offered to a vegan, and they don't know that a sandwich holds bread.
 * A tagged food has its tags as a second check. An untagged one has only its
 * name, so this runs after those rules and can only add blocks.
 */

import {
  NAME_AXES,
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
  /** Also part of the food when it comes just before: the "pigs" in blankets. */
  opensWith?: string;
  /** One of these must come later in the name: "pigs in puff pastry blankets". */
  closesWith?: readonly string[];
  /** Counts only when the name also has one of these: "natural casings". */
  alongside?: readonly string[];
  /** Counts in a meal, whatever comes next: see `isPartOfMeal`. */
  countsInMeal?: boolean;
  /** Doesn't count when the name says it is made of one of these: `isMadeOf`. */
  unlessMadeOf?: readonly string[];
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
  /**
   * Foods named after what is in them, so a claim before the filling is about
   * the whole thing: "gluten free cheese and onion sandwich".
   */
  dishes?: readonly string[];
  /**
   * What may stand between the claim and a dish, besides `DESCRIPTIONS`.
   *
   * ⚠ Only things nobody sells with this claim. Nobody labels ham gluten free,
   * so "gluten free ham sandwich" is about the sandwich. Sausages are, so a
   * "gluten free sausage sandwich" may have ordinary bread.
   */
  fillings?: readonly string[];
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
  "basa",
  "hake",
  "halibut",
  "monkfish",
  "plaice",
  "sole",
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
      "agar",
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

/**
 * "shawarma kit", "korma paste": sold to cook with, without the meat or cream.
 * Not a soup or a curry, which are meals. "korma curry paste" is a paste.
 */
const COOKING_AIDS = [
  "cooking",
  "flavour",
  "kit",
  "mix",
  "paste",
  "sauce",
  "seasoning",
  "spice",
];

/** "bolognese sauce", "bolognese cooking paste". */
const SAUCE_JARS = ["cooking", "flavour", "mix", "paste", "sauce", "seasoning"];

/** "chicken chipolatas": not pork, and the meat group knows chicken by itself. */
const OTHER_MEATS = [
  "beef",
  "chicken",
  "duck",
  "lamb",
  "poultry",
  "turkey",
  "veal",
  "venison",
];

/** Sausages and cured meats, known only by name. Pork unless they say otherwise. */
const PORK_BY_NAME: readonly (string | UntaggedWord)[] = [
  "andouille",
  "blt",
  "bockwurst",
  "bologna",
  "baloney",
  "boudin",
  "brawn",
  "cabanossi",
  "capicola",
  "carnitas",
  "cheong",
  { word: "chipolata", notAfter: OTHER_MEATS },
  "chitterling",
  "coppa",
  "currywurst",
  "faggot",
  { word: "frankfurter", notAfter: OTHER_MEATS },
  "guanciale",
  "haslet",
  { word: "kabanos", notAfter: OTHER_MEATS },
  { word: "kielbasa", notAfter: OTHER_MEATS },
  "knackwurst",
  "lardon",
  "linguica",
  "longaniza",
  "morcilla",
  "pepperami",
  "polony",
  "porchetta",
  "rillette",
  "saucisson",
  { word: "saveloy", notAfter: OTHER_MEATS },
  "sobrasada",
  "soppressata",
  "spam",
  "speck",
  "streaky",
  "trotter",
  "wiener",
  "wurst",
  { word: "cumberland", onlyBefore: ["ring", "swirl", "whirl"] },
  { word: "lincolnshire", onlyBefore: ["ring", "swirl", "whirl"] },
  { word: "croque", onlyBefore: ["madame", "monsieur"] },
  {
    word: "banger",
    notAfter: [...VEGETABLE_FILLINGS, ...OTHER_MEATS, "absolute"],
  },
  {
    word: "crackling",
    notAfter: OTHER_MEATS,
    notBefore: ["candy", "chocolate", "fireside", "log"],
  },
  { word: "hog", onlyBefore: ["casing", "pudding", "roast", "skin"] },
  { word: "toad", onlyBefore: ["in"] },
];

/** What a sausage can be made of instead of pork. "Cheese" or "leek" doesn't settle it. */
const NOT_PORK = [
  ...OTHER_MEATS,
  // Anchovy and oyster are seasonings: "anchovy & garlic sausages".
  ...NAME_TOKENS.seafood.filter(
    (fish) => !["anchovies", "anchovy", "caviar", "oyster"].includes(fish),
  ),
  "angus",
  "goat",
  "merguez",
  "mutton",
  "ostrich",
  "ox",
  "reindeer",
  "sheep",
  "steak",
  "wagyu",
  "chickpea",
  "falafel",
  "glamorgan",
  "jackfruit",
  "lentil",
  "plant",
  "seitan",
  "soy",
  "soya",
  "tempeh",
  "tofu",
  "vegetable",
  // Brands that only make food without meat.
  "beyond",
  "cauldron",
  "mccartney",
  "quorn",
  "vbites",
  // German, for "Rindfleisch Hotdog".
  "fisch",
  "geflugel",
  "hahnchen",
  "huhn",
  "huhnchen",
  "kalb",
  "kalbfleisch",
  "lachs",
  "lamm",
  "lammfleisch",
  "pute",
  "puten",
  "rind",
  "rinder",
  "rindfleisch",
  "soja",
  "truthahn",
];

/** Also flavours, so they must be right beside the sausage: not "soy & ginger". */
const ONLY_BESIDE = ["chickpea", "lentil", "soja", "soy", "soya", "vegetable"];

/**
 * May come between the meat and the sausage: "chicken garlic sausages".
 *
 * ⚠ Leave out anything that makes another food with a meat's name, such as goat
 * cheese, beef tomato, crab apple, oyster mushroom, duck egg or steak seasoning.
 */
const AFTER_THE_MEAT = [
  "basil",
  "breakfast",
  "cracked",
  "garlic",
  "herb",
  "leek",
  "mint",
  "onion",
  "paprika",
  "pepper",
  "rosemary",
  "sage",
  "sweetcorn",
  "thyme",
];

/** "chicken flavour sausages" and "merguez spiced sausages" are made of something else. */
const ONLY_TASTES_OF = [
  "flavour",
  "flavoured",
  "inspired",
  "seasoned",
  "spiced",
  "style",
];

/** Every spelling in the UK catalogue. */
const BLANKETS = ["blanket", "blacket", "blancket", "duvet"];

/** "pigs in a blanket", "piggies under blankets", "piggy blankets". */
const PIGS_IN_BLANKETS: readonly UntaggedWord[] = ["pig", "piggy"].map(
  (word) => ({
    word,
    onlyBefore: ["and", "in", "under", ...BLANKETS],
    // Not "Peppa Pig in tomato sauce".
    closesWith: BLANKETS,
  }),
);

/** Animal gut or collagen, usually pork. Pastry casings are something else. */
const SAUSAGE_CASINGS: readonly UntaggedWord[] = [
  {
    word: "casing",
    alongside: [
      "sausage",
      "natural",
      "collagen",
      "hog",
      "pig",
      "pork",
      "sheep",
      "lamb",
      "beef",
      "ox",
      "goat",
      // "Halal casings" come from an animal too.
      "halal",
      "kosher",
    ],
    // After "sausage", that word already decides: "lamb sausage casings".
    notAfter: ["sausage", "pastry", "pie", "shortcrust", "tart", "tartlet"],
  },
];

/** Usually pork in the UK and Germany, but often made of something else. */
const PORK_UNLESS_SAID: readonly UntaggedWord[] = [
  {
    word: "sausage",
    notAfter: ["for"],
    notBefore: ["flavour", "seasoning"],
    unlessMadeOf: NOT_PORK,
  },
  ...SAUSAGE_CASINGS.map((casing) => ({ ...casing, unlessMadeOf: NOT_PORK })),
  { word: "sausagemeat", unlessMadeOf: NOT_PORK },
  ...[
    { word: "dog", onlyAfter: ["corn", "hot"] },
    { word: "corndog" },
    { word: "hotdog" },
  ].map((dog) => ({
    ...dog,
    notAfter: ["for", "fur"],
    // Bread and sauces, sold without the sausage.
    notBefore: [
      "brotchen",
      "bun",
      "flavour",
      "gherkin",
      "gurke",
      "relish",
      "roll",
      "sauce",
      "seasoning",
      "sosse",
    ],
    unlessMadeOf: NOT_PORK,
  })),
  ...PIGS_IN_BLANKETS,
];

/** Goes into a sausage or names its kind: "chicken and sweetcorn breakfast sausages". */
const SAUSAGE_EXTRAS = [
  "breakfast",
  "butter",
  "cheddar",
  "cheese",
  "chipolata",
  "chorizo",
  "coctail",
  "corn",
  "cracked",
  "dog",
  "farm",
  "fennel",
  "frankfurter",
  "honey",
  "hot",
  "hotdog",
  "jalapeno",
  "kitchen",
  "link",
  "lorne",
  "lyoner",
  "menu",
  "mozzarella",
  "mustard",
  "parsley",
  "pesto",
  "sausage",
  "seasoning",
  "slice",
  "square",
  "sweetcorn",
  "thyme",
  "vienna",
  "wine",
];

/** Often sold with a claim of their own. */
const SOLD_VEGAN = [
  "butter",
  "cheddar",
  "cheese",
  "honey",
  "mozzarella",
  "pesto",
];

/** Meals that may hold the meat and a plain sausage: "chicken & onion sausage pizza". */
const MIXED_DISHES = [
  "bake",
  "casserole",
  "cassoulet",
  "curry",
  "hash",
  "jambalaya",
  "pasta",
  "penne",
  "pie",
  "pizza",
  "ragu",
  "rice",
  "risotto",
  "sandwich",
  "soup",
  "stew",
  "stuffing",
  "tortellini",
  "traybake",
  "wrap",
];

/** In a meal, these may be beside the sausage: "lentil sausage casserole". */
const MEAL_VEGETABLES = ["chickpea", "lentil", "vegetable"];

/** Kinds of sausage, which may each be a food of their own. */
const SAUSAGE_KINDS = [
  "chipolata",
  "corn",
  "dog",
  "frankfurter",
  "hot",
  "hotdog",
  "link",
  "lorne",
  "lyoner",
  "rasher",
  "sausage",
  "slice",
  "square",
  "vienna",
];

const PLANT_MILKS = ["almond", "coconut", "oat", "soy", "soya"];

/** One word by the time it is read: see `tidied`. */
const PLANT_MILK =
  /^(?:almond|cashew|coconut|hazelnut|hemp|oat|pea|plant|rice|soya?)milk$/u;

/** Dairy unless made with a plant milk: "oat milk latte". */
const MILK_DRINKS = [
  "cappuccino",
  "cortado",
  "frappe",
  "frappuccino",
  "kefir",
  "lassi",
  "latte",
  "macchiato",
  "milkshake",
  "mocha",
  "white",
];

/** "breaded fish fillets, gluten free": the coating is named before the food. */
const COATINGS = ["battered", "breaded", "tempura"];

const UNTAGGED_AXES: Readonly<Record<string, UntaggedAxis>> = {
  meat: {
    words: [
      ...GELATINE_SWEETS,
      ...PORK_BY_NAME,
      { word: "broth", onlyAfter: ["bone"] },
      { word: "stock", onlyAfter: ["bone"] },
      {
        word: "dog",
        onlyAfter: ["hot"],
        notAfter: FILLINGS_WITHOUT_MEAT,
        notBefore: BURGER_EXTRAS,
      },
      { word: "pudding", onlyAfter: ["black", "white"] },
      { word: "pie", onlyAfter: ["cottage", "shepherd"] },
      { word: "blanket", onlyAfter: ["in"], opensWith: "pig" },
      ...PIGS_IN_BLANKETS,
      ...SAUSAGE_CASINGS,
      { word: "egg", onlyAfter: ["scotch"] },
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
      {
        word: "bolognese",
        // A jacket potato is served with it, not made into it.
        notAfter: FILLINGS_WITHOUT_MEAT.filter(
          (filling) => filling !== "potato",
        ),
        // Not `COOKING_AIDS`: a bolognese soup or kit is a meal.
        notBefore: SAUCE_JARS,
        countsInMeal: true,
      },
      "bratwurst",
      "bresaola",
      "boeuf",
      "cheeseburger",
      { word: "collagen", notAfter: [...NAME_TOKENS.seafood, "marine"] },
      // "bovine and marine collagen": the word before "collagen" is only half of it.
      { word: "bovine", onlyBefore: ["and", "fish", "marine"] },
      { word: "porcine", onlyBefore: ["and", "fish", "marine"] },
      "doner",
      "drumstick",
      "goose",
      "haggis",
      "jambon",
      "jamon",
      { word: "hamburger", notBefore: BURGER_EXTRAS },
      {
        word: "hotdog",
        notAfter: FILLINGS_WITHOUT_MEAT,
        notBefore: BURGER_EXTRAS,
      },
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
      "scratching",
      { word: "suet", notAfter: ["veg", "vegetable"] },
      "tenderloin",
      "tripe",
      "angus",
      "bison",
      "boerewors",
      "boerewurst",
      "bourguignon",
      "bovril",
      "chateaubriand",
      "donner",
      "dripping",
      "entrecote",
      "fowl",
      "giblet",
      "goulash",
      "kangaroo",
      "keema",
      "kheema",
      "merguez",
      "offal",
      "onglet",
      "ostrich",
      "partridge",
      "porterhouse",
      "poussin",
      "seekh",
      "shish",
      "silverside",
      "sweetbread",
      "tallow",
      "tomahawk",
      "topside",
      "wagyu",
      "cassoulet",
      { word: "carpaccio", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "cutlet", notAfter: FILLINGS_WITHOUT_MEAT },
      {
        word: "chop",
        notAfter: FILLINGS_WITHOUT_MEAT,
        notBefore: ["brown", "shop", "suey"],
      },
      { word: "goujon", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "gyro", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "moussaka", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "schnitzel", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "stroganoff", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "terrine", notAfter: FILLINGS_WITHOUT_MEAT },
      { word: "thigh", notAfter: FILLINGS_WITHOUT_MEAT },
      {
        word: "shawarma",
        notAfter: FILLINGS_WITHOUT_MEAT,
        notBefore: [...COOKING_AIDS, "style"],
        countsInMeal: true,
      },
      {
        word: "escalope",
        notAfter: [
          ...FILLINGS_WITHOUT_MEAT,
          "broccoli",
          "cheese",
          "emmental",
          "mozzarella",
          "pesto",
          "seed",
        ],
      },
      { word: "loin", notAfter: [...FILLINGS_WITHOUT_MEAT, "cos"] },
      { word: "barbacoa", notBefore: COOKING_AIDS, countsInMeal: true },
      { word: "birria", notBefore: COOKING_AIDS, countsInMeal: true },
      {
        word: "souvlaki",
        notBefore: [...COOKING_AIDS, "pita"],
        countsInMeal: true,
      },
      { word: "boar", notAfter: ["hungry"] },
      { word: "coq", onlyBefore: ["a", "au"] },
      { word: "grouse", notAfter: ["famous"] },
      { word: "hotpot", onlyAfter: ["lancashire"] },
      { word: "pigeon", notBefore: ["pea"] },
      { word: "rabbit", notAfter: ["caramel", "chocolate", "peter", "white"] },
      { word: "whopper", notAfter: ["chocolate"] },
      {
        word: "carne",
        onlyAfter: ["con"],
        notBefore: COOKING_AIDS,
        countsInMeal: true,
      },
      { word: "carne", notAfter: ["con", "non", "sin"] },
      { word: "foie", onlyBefore: ["gras"] },
      { word: "quail", notBefore: ["egg"] },
      {
        word: "josh",
        onlyAfter: ["rogan"],
        notBefore: COOKING_AIDS,
        countsInMeal: true,
      },
      { word: "mac", onlyAfter: ["big"] },
      {
        word: "pounder",
        onlyAfter: ["quarter"],
        notAfter: FILLINGS_WITHOUT_MEAT,
      },
      { word: "bone", onlyAfter: ["t"] },
      { word: "dog", onlyAfter: ["corn"] },
      { word: "mignon", onlyAfter: ["filet", "fillet"] },
    ],
    claims: MEAT_FREE,
    // Every shape a meat substitute is sold in: "vegan chicken nuggets".
    forms: [
      "casing",
      "banger",
      "carne",
      "chipolata",
      "cutlet",
      "donner",
      "escalope",
      "goujon",
      "goulash",
      "gyro",
      "keema",
      "lardon",
      "loin",
      "merguez",
      "moussaka",
      "pounder",
      "schnitzel",
      "shawarma",
      "shish",
      "souvlaki",
      "streaky",
      "stroganoff",
      "thigh",
      "wurst",
      "biltong",
      "bolognese",
      "bratwurst",
      "burger",
      "cheeseburger",
      "doner",
      "dog",
      "drumstick",
      "frankfurter",
      "hamburger",
      "hotdog",
      "jerky",
      "kebab",
      "kiev",
      "kofta",
      "meatball",
      "meatloaf",
      "mince",
      "nugget",
      "pate",
      "ragu",
      "rasher",
      "rib",
      "sausage",
      "steak",
      "wing",
    ],
    dishes: [
      "banger",
      "chipolata",
      "bolognese",
      "burger",
      "kebab",
      "kofta",
      "meatball",
      "nugget",
      "pie",
      "sausage",
      "sushi",
    ],
    fillings: ["battered", "breaded", "lentil", "orzo", "spaghetti"],
  },
  pork: {
    words: [
      ...GELATINE_SWEETS,
      ...PORK_BY_NAME,
      ...PORK_UNLESS_SAID,
      { word: "pudding", onlyAfter: ["black", "white"] },
      { word: "blanket", onlyAfter: ["in"], opensWith: "pig" },
      { word: "egg", onlyAfter: ["scotch"] },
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
    forms: ["banger", "chipolata", "frankfurter", "lardon", "sausage"],
    dishes: ["banger", "chipolata", "sausage"],
  },
  seafood: {
    words: [
      "sole",
      { word: "collagen", onlyAfter: ["marine"] },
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
      "bloater",
      "bonito",
      "branzino",
      "caesar",
      "carp",
      "coley",
      "crabstick",
      "futomaki",
      "gravadlax",
      "gravlax",
      "grouper",
      "hamachi",
      "ikura",
      "katsuobushi",
      "lox",
      "mahi",
      "marlin",
      "mullet",
      "nigiri",
      "pangasius",
      "perch",
      "pollack",
      "rockfish",
      "rollmop",
      "seabream",
      "skate",
      "skink",
      "sturgeon",
      "temaki",
      "tobiko",
      "unagi",
      "whiting",
      "yellowtail",
      "abalone",
      "bouillabaisse",
      "crevette",
      "gamba",
      "moules",
      "winkle",
      {
        word: "bisque",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
      },
      {
        word: "chowder",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
      },
      {
        word: "paella",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
        notBefore: ["rice", "seasoning", "spice"],
      },
      {
        word: "maki",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
      },
      {
        word: "poke",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
        onlyBefore: ["bowl"],
      },
      { word: "char", onlyAfter: ["arctic"] },
      { word: "dory", onlyAfter: ["john"] },
      { word: "stick", onlyAfter: ["ocean"] },
    ],
    claims: [...PLANT_BASED, "vegetarian", "vegetarisch", "veggie"],
    forms: [],
    dishes: ["sushi"],
    fillings: ["hosomaki"],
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
      "crabstick",
      "abalone",
      "bouillabaisse",
      "crevette",
      "gamba",
      "moules",
      "winkle",
      {
        word: "bisque",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
      },
      {
        word: "chowder",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
      },
      {
        word: "paella",
        notAfter: [
          ...VEGETABLE_FILLINGS,
          "avocado",
          "corn",
          "cucumber",
          "sweetcorn",
          "tomato",
        ],
        notBefore: ["rice", "seasoning", "spice"],
      },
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
      "affogato",
      "babybel",
      "banoffee",
      "bearnaise",
      "bechamel",
      "boursin",
      "caerphilly",
      "caesar",
      "calzone",
      "cheestring",
      "clotted",
      "comte",
      "croque",
      "dairylea",
      "dauphinoise",
      "dolcelatte",
      "filous",
      "fondue",
      "fontina",
      "ganache",
      "gratin",
      "havarti",
      "jarlsberg",
      "padano",
      "parmigiano",
      "philadelphia",
      "raclette",
      "rarebit",
      "semifreddo",
      "sundae",
      "taleggio",
      { word: "cortado", notAfter: PLANT_MILKS },
      { word: "frappe", notAfter: PLANT_MILKS },
      { word: "frappuccino", notAfter: PLANT_MILKS },
      { word: "macchiato", notAfter: PLANT_MILKS },
      { word: "mocha", notAfter: PLANT_MILKS },
      "lassi",
      { word: "curd", notAfter: ["bean", "soy", "soya", "soybean", "tofu"] },
      { word: "white", onlyAfter: ["flat"] },
      { word: "jack", onlyAfter: ["monterey"] },
      {
        word: "masala",
        onlyAfter: ["tikka"],
        notBefore: COOKING_AIDS,
        countsInMeal: true,
      },
      { word: "korma", notBefore: COOKING_AIDS, countsInMeal: true },
      { word: "margherita", notBefore: ["sauce"] },
      { word: "dulce", onlyBefore: ["de"] },
      { word: "gloucester", onlyAfter: ["double", "single"] },
      { word: "mess", onlyAfter: ["eton"] },
      { word: "pudding", onlyAfter: ["rice"] },
    ],
    claims: [...PLANT_BASED, "dairyfree", "milchfrei"],
    forms: ["cheese", "cheesecake", "cream", "yoghurt", "yogurt"],
    dishes: [
      "korma",
      "tikka masala",
      "cheesecake",
      "ice cream",
      "lasagne",
      "lasagna",
      "pizza",
      "salad cream",
    ],
    fillings: [
      "chickpea",
      "lentil",
      "almond",
      "arrabiata",
      "artichoke",
      "bean",
      "biscuit",
      "brownie",
      "cookie",
      "dough",
      "giardiniera",
      "jackfruit",
      "peanut",
      "pecan",
      "rainbow",
      "salad",
      "sourdough",
      "swirl",
      "takeaway",
    ],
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
      "advocaat",
      "bakewell",
      "battenberg",
      "bearnaise",
      "blondie",
      "caesar",
      "challah",
      "choux",
      "coleslaw",
      "crepe",
      "eggnog",
      "financier",
      "macaroon",
      "madeleine",
      "shakshuka",
      "souffle",
      "tartare",
      { word: "toad", onlyBefore: ["in"] },
      { word: "eggy", notBefore: ["style"] },
      { word: "curd", onlyAfter: ["lemon", "lime", "orange"] },
      { word: "island", onlyAfter: ["thousand"] },
      { word: "mess", onlyAfter: ["eton"] },
      { word: "roll", onlyAfter: ["swiss"] },
      { word: "toast", onlyAfter: ["french"] },
    ],
    claims: [...PLANT_BASED, "eggfree", "eifrei"],
    forms: ["aioli", "cake"],
    dishes: [
      "brownie",
      "cake",
      "cupcake",
      "mayo",
      "mayonnaise",
      "muffin",
      "sponge",
    ],
    fillings: [
      "biscuit",
      "chipotle",
      "cookie",
      "dijon",
      "dough",
      "mustard",
      "sriracha",
      "syrup",
    ],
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
      "creamcracker",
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
      "arancini",
      "babka",
      "bakewell",
      "barm",
      "bechamel",
      "biscotti",
      "blondie",
      "blt",
      "bruschetta",
      "bucatini",
      "bulgar",
      "cantuccini",
      "challah",
      "choux",
      "churro",
      "cobbler",
      "crepe",
      "croque",
      "crostini",
      "durum",
      "financier",
      "granary",
      "gyro",
      "hobnob",
      "hoisin",
      "kamut",
      "katsu",
      "knodel",
      "mac",
      "madeleine",
      { word: "mein", onlyAfter: ["chow", "lo"] },
      "orecchiette",
      "oreo",
      "panko",
      "paratha",
      "pikelet",
      "pilsner",
      "porter",
      "rarebit",
      "roux",
      "ryvita",
      "scampi",
      "shortcrust",
      "shreddie",
      "souffle",
      "spatzle",
      "stout",
      "stromboli",
      "tabbouleh",
      "teriyaki",
      "triticale",
      "weetabix",
      "wholemeal",
      "ziti",
      { word: "bran", notAfter: ["corn", "oat", "rice"] },
      { word: "cob", notAfter: ["baby", "corn", "sweetcorn", "the"] },
      { word: "fettuccine", notAfter: ["bean", "corn", "konjac", "soy"] },
      { word: "fettucine", notAfter: ["bean", "corn", "konjac", "soy"] },
      { word: "margherita", notBefore: ["sauce"] },
      { word: "multigrain", notBefore: ["rice"] },
      { word: "roti", notBefore: ["de", "et"] },
      { word: "toad", onlyBefore: ["in"] },
      { word: "vent", onlyAfter: ["au"] },
      {
        word: "danish",
        notBefore: [
          "back",
          "bacon",
          "blue",
          "brie",
          "butter",
          "camembert",
          "cheese",
          "feta",
          "ham",
          "mackerel",
          "salami",
          "sizzling",
          "smoked",
          "style",
          "unsmoked",
          "white",
        ],
      },
      {
        word: "fajita",
        notAfter: ["naked"],
        notBefore: ["cooking", "mix", "sauce", "seasoning", "spice", "spiced"],
      },
      { word: "pain", onlyBefore: ["au"] },
      { word: "nut", onlyAfter: ["ginger"] },
      { word: "tea", onlyAfter: ["rich"] },
      { word: "croute", onlyAfter: ["en"] },
      { word: "cone", onlyAfter: ["cream", "sugar", "waffle"] },
    ],
    claims: ["glutenfree", "glutenfrei", "gf"],
    // "gluten free burger bun", "gluten free bread flour".
    forms: [
      "cob",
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
      "goujon",
      "fusilli",
      "loaf",
      "noodle",
      "pasta",
      "penne",
      "roll",
      "sponge",
      "waffle",
    ],
    dishes: [
      "arancini",
      "crepe",
      "danish",
      "fajita",
      "gyro",
      "katsu",
      "scampi",
      "biscuit",
      "bun",
      "burger",
      "cake",
      "calzone",
      "cannelloni",
      "cookie",
      "cracker",
      "crispbread",
      "croquette",
      "enchilada",
      "flatbread",
      "fusilli",
      "goujon",
      "kiev",
      "lasagne",
      "macaroni",
      "noodle",
      "nugget",
      "pancake",
      "panini",
      "pasta",
      "pastry",
      "pasty",
      "penne",
      "pie",
      "pizza",
      "quesadilla",
      "quiche",
      "roll",
      "samosa",
      "sandwich",
      "shortbread",
      "spaghetti",
      "sub",
      "tart",
      "tartlet",
      "toastie",
      "wrap",
    ],
    fillings: [
      "bacon",
      "beef",
      "brie",
      "brioche",
      "butter",
      "buttermilk",
      "cauliflower",
      "cheddar",
      "cheese",
      "chestnut",
      "chicken",
      "cod",
      "corn",
      "egg",
      "fajita",
      "feta",
      "fish",
      "galaxy",
      "ham",
      "lamb",
      "lentil",
      "maize",
      "mince",
      "mozzarella",
      "pepperoni",
      "pork",
      "prawn",
      "quinoa",
      "ranger",
      "rice",
      "salad",
      "salmon",
      "steak",
      "trillionaire",
      "tuna",
      "turkey",
      "wine",
    ],
  },
};

/** Each group's words by singular and by plural, so a name isn't read against all of them. */
const UNTAGGED_WORDS: Readonly<
  Record<string, ReadonlyMap<string, readonly UntaggedWord[]>>
> = Object.fromEntries(
  Object.entries(UNTAGGED_AXES).map(([key, { words }]) => {
    const byForm = new Map<string, UntaggedWord[]>();
    for (const listed of words) {
      const entry = typeof listed === "string" ? { word: listed } : listed;
      for (const form of new Set([singularise(entry.word), `${entry.word}s`])) {
        byForm.set(form, [...(byForm.get(form) ?? []), entry]);
      }
    }
    return [key, byForm];
  }),
);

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
const wordSet = (list: string): ReadonlySet<string> =>
  new Set(list.trim().split(/\s+/u).map(singularise));

const LOOKS = wordSet(`
  all artisan asian baby back baked bbq best big black blue braised brown buffalo butterfly
  cajun caramelised caterpillar chargrilled chip chunk chunky classic clotted cocktail
  cold condensed cooked cornish creamy crisp crispy cross crunchy crusty cumberland curried
  crushed cut dark deep deluxe double dried english extra farmhouse fiery fillet firm
  flavour flavoured fresh fried frozen fruity giant golden grain grated green grilled ground
  hand handmade hoisin homemade hot ice iced incredible irish italia italian jaffa jumbo juicy
  karahi katsu korean large light lincolnshire little long luxury mac macaroni marble
  margherita mature medium merguez mexican mild mini minced mixed multi multigrain
  multiseed natural new organic original peppered peri plain popcorn pound pounder premium puff
  pulled quarter quick ready red reduced ripple roast roasted rolled rustic salted savoury
  scotch scottish sea seed seeded shawarma short shortcrust shredded single skinny sliced
  slow small smash smoked smokey smokin smoky smooth snack soft sour southern spiced spicy
  spring sticky stonebaked streaky stretched strong style super sweet swiss tandoori tasty tex
  thai thick thin tiger tikka toasted topped traditional triple ultimate victoria vintage
  warm whipped white whole wholegrain wholemeal`);

const FLAVOURS = wordSet(`
  apple apricot aubergine banana basil beetroot berry blackberry blackcurrant blueberry
  butternut caramel carrot cherry chili chilli chive chocolate choc cinnamon coconut coffee
  courgette cranberry cumin fruit garlic ginger grape herb kale lavender leek lemon lime
  madagascan mango maple mint mushroom olive onion orange paprika passion peach pear pepper
  pineapple pistachio plum potato puree pumpkin raisin raspberry rhubarb rosemary sage salt
  spinach squash strawberry sultana tomato turmeric vanilla vegetable veg yuzu`);

const isDescription = (text: string): boolean =>
  LOOKS.has(singularise(text)) || FLAVOURS.has(singularise(text));

/** Sold with a claim of their own: "vegan cookies and vanilla ice cream" is two foods. */
const SOLD_ALONE = [
  "biscuit",
  "brownie",
  "chocolate",
  "choc",
  "cookie",
  "dough",
  "peanut",
];

/** Looks in "chocolate chip cookie", but a food in "gluten free chip sandwich". */
const SNACKS = ["chip", "crisp", "mac", "macaroni", "popcorn", "snack"];
const HOLDS_SNACKS = [
  "bun",
  "burger",
  "panini",
  "roll",
  "sandwich",
  "sub",
  "toastie",
  "wrap",
];

/** What a food is cut or shaped into, before a claim that ends the name: "ham slices, vegan". */
const SHAPES = [
  "dressing",
  "marinade",
  "sauce",
  "bar",
  "base",
  "bite",
  "dipper",
  "loaf",
  "mix",
  "pie",
  "piece",
  "ring",
  "roll",
  "sheet",
  "slice",
  "strip",
  "swirl",
];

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
  unlessMadeOf?: readonly string[];
}

/** Every name is compared with hundreds of listed words, so each is worked out once. */
const LISTED_WORDS = new Map<string, { plural: string; singular: string }>();

function listedWord(word: string) {
  let listed = LISTED_WORDS.get(word);
  if (listed === undefined) {
    listed = { plural: `${word}s`, singular: singularise(word) };
    LISTED_WORDS.set(word, listed);
  }
  return listed;
}

/** `word` must come from a list in the code, never from a name: it is kept. */
const isWord = (text: string, word: string, singular = singularise(text)) => {
  const listed = listedWord(word);
  return text === listed.plural || singular === listed.singular;
};

const isOneOf = (
  text: string | undefined,
  list: readonly string[],
): boolean => {
  if (text === undefined || list.length === 0) return false;
  const singular = singularise(text);
  return list.some((entry) => isWord(text, entry, singular));
};

/** Amounts say nothing, and would come between "meat free" and "8 sausages". */
const tidied = (name: string): string =>
  name
    // "Bol'amaze" is a brand's meat-free dish.
    .replace(
      /\bspag(?:hetti)?\s*bo[gl]\b(?!['’\s]*amaze)/giu,
      "spaghetti bolognese",
    )
    // Every spelling found in the UK catalogue.
    .replace(
      /\b(?:bologn(?:ai|a|au)se|bolon(?:gne|ge|ai)se|booo?gnese)\b/giu,
      "bolognese",
    )
    .replace(/\s*&\s*|\s+'?n'?\s+/giu, " and ")
    .replace(/(?<=\p{L})\s*[+/]\s*(?=\p{L})/gu, " and ")
    // Neither is a claim: "kosher-style hot dog", "kosher salt sausages".
    .replace(/\b(?:halal|kosher)[\s-]+(?=(?:salt|style)\b)/giu, "")
    // One food each. Salad cream is sold gluten free, so "cream" can't be a filling.
    .replace(/\bcream\s+cracker/giu, "creamcracker")
    .replace(/\bbutter\s+and\s+(?=jelly\b)/giu, "butter ")
    // One word, so the "milk" in "oat milk latte" isn't read as dairy.
    .replace(
      /\b(almond|cashew|coconut|hazelnut|hemp|oat|pea|plant|rice|soya?)[\s-]+milk\b/giu,
      "$1milk",
    )
    .replace(
      /(?<![\p{L}\p{N}])\d[\d.,/]*\s?(?:g|kg|ml|cl|l|oz|lb|pk|pack|x)?(?![\p{L}\p{N}])/giu,
      " ",
    )
    .replace(/\b(mac|macaroni)\s*and\s*(?=cheese\b)/giu, "$1 ");

/** The word before `index`, stepping over a possessive: "shepherd's pie". */
function indexBefore(words: readonly NameWord[], index: number): number {
  return words[index - 1]?.text === "s" ? index - 2 : index - 1;
}

/** What a jar of sauce is flavoured with. Not potato or other sides. */
const SAUCE_FLAVOURS = [
  "basil",
  "cherry",
  "chilli",
  "garlic",
  "herb",
  "onion",
  "oregano",
  "pepper",
  "red",
  "roast",
  "roasted",
  "rich",
  "smoked",
  "smooth",
  "spicy",
  "tomato",
];

/** Sides that turn a sauce into a meal, wherever they come in the name. */
const SIDES = [
  "bread",
  "chip",
  "fries",
  "gnocchi",
  "jacket",
  "lasagne",
  "mac",
  "macaroni",
  "mash",
  "mashed",
  "pasta",
  "penne",
  "potato",
  "rice",
  "spaghetti",
  "tagliatelle",
  "veg",
  "vegetable",
  "wedge",
];

/**
 * Is this sauce part of a meal, which usually has the meat? "Jacket potato &
 * bolognese sauce", "bolognese sauce, spaghetti". A jar may have a brand before
 * it, but after it only flavours: a word nobody thought of counts as a meal.
 */
function isPartOfMeal(
  words: readonly NameWord[],
  index: number,
  jars: readonly string[],
): boolean {
  const isFlavour = (at: number) => isOneOf(words[at]?.text, SAUCE_FLAVOURS);
  const isServedWith = words.slice(0, index).some(({ text }, at) => {
    if (["in", "on", "with"].includes(text)) return true;
    // "spaghetti bolognese sauce" is the jar's own name.
    if (isOneOf(text, SIDES)) {
      return !(
        at === index - 1 &&
        words[index].isCompound &&
        isOneOf(text, ["pasta", "spaghetti"])
      );
    }
    // "tomato & basil bolognese sauce", "M&S bolognese sauce".
    const isPair = isFlavour(at - 1) && isFlavour(at + 1);
    return text === "and" && !isPair && words[at - 1]?.text.length !== 1;
  });

  const isJarWord = (at: number) =>
    isFlavour(at) ||
    (at === index + 1 &&
      ["curry", "pasta"].includes(words[at].text) &&
      isOneOf(words[at + 1]?.text, jars)) ||
    isOneOf(words[at].text, [...jars, "and", "jar", "with"]) ||
    // "smooth hidden veg".
    words[at].text === "hidden" ||
    (words[at - 1].text === "hidden" &&
      isOneOf(words[at].text, ["veg", "vegetable", "veggie"]));
  return (
    isServedWith ||
    words.slice(index + 1).some((_, offset) => !isJarWord(index + 1 + offset))
  );
}

function foodAt(
  words: readonly NameWord[],
  index: number,
  axis: NameAxis,
): Food | null {
  const { text } = words[index];
  const singular = singularise(text);
  const previous = indexBefore(words, index);
  const before = words[previous]?.text;
  const after = words[index + 1]?.text;
  // "korma curry paste", "bolognese pasta sauce": the last word says what it is.
  const kind =
    ["curry", "pasta"].includes(after ?? "") &&
    isOneOf(words[index + 2]?.text, COOKING_AIDS)
      ? words[index + 2].text
      : after;

  const known = axis.tokens.find((token) => isWord(text, token, singular));
  if (known !== undefined) {
    const qualifier = axis.tokenQualifiers?.[known];
    if (
      !isOneOf(before, qualifier?.before ?? []) &&
      !isOneOf(after, qualifier?.after ?? [])
    ) {
      return { start: index, end: index + 1, text };
    }
  }

  /** Where a food such as "pigs in a blanket" ends, or `null` if it isn't one. */
  const closingEnd = (closers: readonly string[]) => {
    const last = words.findIndex(
      ({ text: word }, at) =>
        at > index &&
        (isOneOf(word, closers) ||
          // Long names are cut short: "hot maple pigs in bl".
          (at === words.length - 1 &&
            word.length > 1 &&
            "blanket".startsWith(word))),
    );
    return last === -1 ? null : last + 1;
  };

  const listed = UNTAGGED_WORDS[axis.key];
  const entry = [
    ...(listed.get(singular) ?? []),
    ...(listed.get(text) ?? []),
  ].find(
    ({
      word,
      onlyAfter,
      onlyBefore,
      notAfter,
      notBefore,
      countsInMeal,
      closesWith,
      alongside,
    }) =>
      isWord(text, word, singular) &&
      (onlyAfter === undefined || isOneOf(before, onlyAfter)) &&
      (onlyBefore === undefined || isOneOf(after, onlyBefore)) &&
      (closesWith === undefined || closingEnd(closesWith) !== null) &&
      (alongside === undefined ||
        words.some((other) => isOneOf(other.text, alongside))) &&
      // Before the whole food: the "tofu" in "tofu hot dogs".
      !isOneOf(
        onlyAfter === undefined ? before : words[previous - 1]?.text,
        notAfter ?? [],
      ) &&
      (!isOneOf(countsInMeal === true ? kind : after, notBefore ?? []) ||
        (countsInMeal === true &&
          // "souvlaki pita" and "shawarma style" aren't sauces.
          !["pita", "style"].includes(after ?? "") &&
          isPartOfMeal(words, index, notBefore ?? []))),
  );
  if (entry === undefined) return null;
  const start = entry.onlyAfter === undefined ? index : previous;
  const isOpened =
    entry.opensWith !== undefined &&
    isOneOf(words[start - 1]?.text, [entry.opensWith]);
  const end =
    (entry.closesWith === undefined ? null : closingEnd(entry.closesWith)) ??
    (entry.onlyBefore === undefined ? index + 1 : index + 2);
  return {
    start: isOpened ? start - 1 : start,
    end,
    text,
    unlessMadeOf: entry.unlessMadeOf,
  };
}

const ALL_CLAIMS: ReadonlySet<string> = new Set(
  Object.values(UNTAGGED_AXES).flatMap(({ claims }) => claims),
);

/** "vegan", "vegans", "vegane", "vegana". */
const claimWord = (text: string): string | undefined =>
  [text, singularise(text), text.replace(/(?:a|e[mnrs]?)$/u, "")].find((word) =>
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
      ? {
          start,
          // "Free from gluten free bread": a range called "Free From".
          end: index + (words[index + 1]?.text === "free" ? 2 : 1),
          says: [`${group(index)}free`],
        }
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

/** Is this food one of `list`? An entry of two words needs both: "ice cream". */
function isDish(
  words: readonly NameWord[],
  food: Food,
  list: readonly string[],
): boolean {
  return list.some((entry) => {
    const [last, before] = entry.split(" ").reverse();
    return (
      isWord(food.text, last) &&
      (before === undefined || isOneOf(words[food.end - 2]?.text, [before]))
    );
  });
}

const isFood = (words: readonly NameWord[], index: number): boolean =>
  Object.values(NAME_AXES).some(
    (axis) =>
      UNTAGGED_AXES[axis.key] !== undefined &&
      foodAt(words, index, axis) !== null,
  );

/**
 * The claim that shares its food with the claim at `start`: "vegan & gluten free
 * brownies", "wheat free, gluten free, dairy free pudding". `null` when the
 * earlier claims may be about something else: in "burger vegan and gluten free
 * cheese" it is the burger that is vegan.
 */
function claimSharing(
  words: readonly NameWord[],
  start: number,
  claims: readonly Claim[],
): Claim | null {
  const previousTo = (at: number) =>
    claims.find(
      ({ end }) =>
        end === at || (end === at - 1 && words[at - 1].text === "and"),
    );
  if (!claims.some((claim) => claim.start === start)) return null;
  const previous = previousTo(start);
  if (previous === undefined) return null;

  let first = start;
  let hasPunctuation = false;
  for (
    let claim: Claim | undefined = previous;
    claim !== undefined;
    claim = previousTo(first)
  ) {
    hasPunctuation ||= words
      .slice(claim.end, first + 1)
      .some(({ isCompound }) => !isCompound);
    first = claim.start;
  }
  if (first === 0) return previous;
  if (hasPunctuation) return null;

  // "mini vegan & gluten free brownies": nothing before "mini" to be vegan.
  let last = first - 1;
  while (
    last >= 0 &&
    LOOKS.has(singularise(words[last].text)) &&
    !isFood(words, last)
  ) {
    last -= 1;
  }
  const isAboutTheWordBefore =
    last >= 0 &&
    words[first].isCompound &&
    (isFood(words, last) ||
      isDescription(words[last].text) ||
      isOneOf(words[last].text, SHAPES));
  return isAboutTheWordBefore ? null : previous;
}

/**
 * Is there a claim before the food, with only words about that food between?
 * "Gluten free white bread", "gluten free cheese and onion sandwich".
 */
function isClaimedBefore(
  words: readonly NameWord[],
  food: Food,
  axis: NameAxis,
  claims: readonly Claim[],
): boolean {
  const {
    claims: accepted,
    forms,
    dishes = [],
    fillings = [],
  } = UNTAGGED_AXES[axis.key];
  const isForm = isOneOf(food.text, forms) || food.unlessMadeOf !== undefined;
  const isNamedByFilling = isDish(words, food, dishes);
  const isPart = (text: string) =>
    FLAVOURS.has(singularise(text)) || isOneOf(text, fillings);

  let isJoined = false;
  let hasPassedFood = false;
  let index = food.start;
  while (index > 0) {
    const shared = claimSharing(words, index, claims);
    if (shared !== null) index = shared.end;
    else if (
      !words[index].isCompound ||
      // Two claims about the word before them: "burger vegan gluten free cheese".
      (claims.some(({ start }) => start === index) &&
        claims.some(({ end }) => end === index))
    ) {
      return false;
    }

    const claim = claims.find(({ end }) => end === index);
    if (claim?.says.some((said) => accepted.includes(said))) return true;

    const { text } = words[index - 1];
    if (claim !== undefined) {
      index = claim.start;
    } else if (
      (isJoined && isOneOf(text, SOLD_ALONE)) ||
      ((isJoined || isOneOf(food.text, HOLDS_SNACKS)) && isOneOf(text, SNACKS))
    ) {
      return false;
    } else if (
      isDescription(text) ||
      (isNamedByFilling && isOneOf(text, fillings))
    ) {
      index -= 1;
    } else if (
      // "cheese and onion sandwich", not "cheese and sandwich", and not
      // "vegan bacon and onion sausages": the bacon may be all that is vegan.
      text === "and" &&
      isNamedByFilling &&
      !hasPassedFood &&
      index < food.start &&
      words.slice(index, food.start).some(({ text: part }) => isPart(part))
    ) {
      isJoined = true;
      index -= 1;
    } else if (isForm && !isJoined && foodAt(words, index - 1, axis) !== null) {
      hasPassedFood = true;
      index -= 1;
    } else if (text === "no" && hasPassedFood) {
      // "vegan no beef burger".
      index -= 1;
    } else {
      return false;
    }
  }
  return false;
}

/**
 * Does a claim after the food end its part of the name? "Penne (gluten free)",
 * "ham slices, vegan". In "chicken, vegan mayo" the claim is about the mayo.
 */
function isClaimedAfter(
  words: readonly NameWord[],
  food: Food,
  axis: NameAxis,
  claims: readonly Claim[],
): boolean {
  const { claims: accepted, forms, fillings = [] } = UNTAGGED_AXES[axis.key];
  const claimFrom = (start: number) =>
    claims.find((entry) => entry.start === start);
  const mayStandBetween = (text: string) =>
    LOOKS.has(singularise(text)) ||
    isOneOf(text, SHAPES) ||
    isOneOf(text, forms) ||
    // "sausage casings (halal)".
    (isOneOf(food.text, ["sausage"]) && isOneOf(text, ["casing"])) ||
    (isOneOf(food.text, COATINGS) &&
      (isOneOf(text, fillings) || isOneOf(text, ["goujon"])));

  let index = food.end;
  while (
    claimFrom(index) === undefined &&
    words[index]?.isCompound === true &&
    mayStandBetween(words[index].text)
  ) {
    index += 1;
  }

  // "chicken style vegan burger" says twice that it isn't chicken.
  const isImitation =
    words[food.end]?.text === "style" && index === food.end + 1;
  const said: string[] = [];
  let claim = claimFrom(index);
  while (claim !== undefined) {
    said.push(...claim.says);
    index = claim.end;
    claim =
      claimFrom(index) ??
      (words[index]?.text === "and" ? claimFrom(index + 1) : undefined);
  }
  // A bar is one thing: "peanut butter fudge plant based protein bar".
  if (words[index]?.text === "protein" && words[index + 1]?.text === "bar") {
    index += 2;
  }
  return (
    (isImitation || words[index]?.isCompound !== true) &&
    said.some((name) => accepted.includes(name))
  );
}

/** Is it a milky drink made with a plant milk? "Oat milk latte", "latte with oat milk". */
function isPlantMilkDrink(words: readonly NameWord[], food: Food): boolean {
  if (!isOneOf(food.text, MILK_DRINKS)) return false;
  const isPlantMilk = (index: number) =>
    PLANT_MILK.test(words[index]?.text ?? "");

  let index = food.start;
  while (
    index > 0 &&
    words[index].isCompound &&
    isDescription(words[index - 1].text)
  ) {
    index -= 1;
  }
  if (words[index].isCompound && isPlantMilk(index - 1)) return true;
  return isPlantMilk(
    words[food.end]?.text === "with" ? food.end + 1 : food.end,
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
      (["no", "ohne", "without"].includes(words[food.start - 1].text) ||
        (food.unlessMadeOf !== undefined &&
          words[food.start - 1].text === "non"))) ||
    (["meat", "pork"].includes(axis.key) &&
      next?.isCompound === true &&
      isOneOf(next.text, STAND_INS))
  );
}

/**
 * Does the name say what this food is made of? "Chicken & apple sausages",
 * "hot dogs (turkey)". The meat must describe the sausage: "turkey, sausage and
 * stuffing sandwich" and "chicken and sausage pasta" also hold a plain sausage.
 */
function isMadeOf(
  words: readonly NameWord[],
  food: Food,
  claims: readonly Claim[],
): boolean {
  const { unlessMadeOf: sources } = food;
  if (sources === undefined) return false;
  const isSource = (index: number) =>
    isOneOf(words[index]?.text, sources) &&
    !isOneOf(words[index + 1]?.text, ONLY_TASTES_OF);
  // "beef collagen sausage casings", but not "beef collagen sausages".
  const isCasing = [food.text, words[food.end]?.text].some((word) =>
    isOneOf(word, ["casing"]),
  );
  const isCollagen = (text: string) => isCasing && text === "collagen";
  // "goats cheese sausages" and "beef tomato and basil sausages" name no meat.
  const describesFood = (index: number) => {
    const between = words.slice(index + 1, food.start).map(({ text }) => text);
    if (isOneOf(words[index].text, ONLY_BESIDE) && between.length > 0) {
      return false;
    }
    const joinedAt = between.indexOf("and");
    return between.slice(0, joinedAt === -1 ? undefined : joinedAt).every(
      (text) =>
        LOOKS.has(singularise(text)) ||
        isCollagen(text) ||
        isOneOf(text, [...sources, ...SAUSAGE_KINDS, ...AFTER_THE_MEAT]) ||
        // "Plant Menu" and "Plant Kitchen" are brands.
        (words[index].text === "plant" && ["kitchen", "menu"].includes(text)),
    );
  };
  const isExtra = (text: string) =>
    isOneOf(text, SAUSAGE_EXTRAS) ||
    FLAVOURS.has(singularise(text)) ||
    isCollagen(text);

  const isInMeal = words
    .slice(food.end)
    .some(({ text }) => isOneOf(text, MIXED_DISHES));
  const isHotDog = isOneOf(food.text, ["corndog", "dog", "hotdog"]);
  let hasExtra = false;
  // "vegan cheese and tomato sausage pizza": the cheese may be all that is vegan.
  let mayOwnClaim = false;
  for (let index = food.start; index > 0; index -= 1) {
    if (!words[index].isCompound) break;
    // "veggie square sausage", "vegetarian chorizo and red pepper sausages".
    if (
      !mayOwnClaim &&
      claims.some(
        ({ end, says }) =>
          end === index &&
          says.some((said) => UNTAGGED_AXES.pork.claims.includes(said)),
      )
    ) {
      return true;
    }
    const { text } = words[index - 1];
    const before = words[index - 2]?.text;
    // "meat and vegetable sausages" are still meat.
    if (isSource(index - 1) && !(text.startsWith("veg") && before === "and")) {
      return (
        describesFood(index - 1) &&
        !(isInMeal && (hasExtra || isOneOf(text, MEAL_VEGETABLES)))
      );
    }
    // "chicken mac & cheese hot dog", "beef chilli hot dog".
    if (
      isOneOf(text, SIDES) ||
      (isHotDog && isOneOf(text, ["chili", "chilli"]))
    ) {
      break;
    }
    // "no pork sausages", "non-meaty sausages".
    if (
      isOneOf(text, ["meat", "meaty", "pork", "porky"]) &&
      isOneOf(before, ["no", "non"])
    ) {
      return true;
    }
    if (
      text === "and"
        ? !hasExtra
        : !isExtra(text) && !LOOKS.has(singularise(text))
    ) {
      break;
    }
    // "chicken and hot dog sausages" may be two foods, so a kind is not enough.
    mayOwnClaim ||= isOneOf(text, SOLD_VEGAN);
    hasExtra ||=
      // In a meal even a look counts: chicken tikka is a topping.
      (isExtra(text) || isInMeal) &&
      !isOneOf(text, SAUSAGE_KINDS) &&
      // Garlic sausage is a food of its own.
      text !== "garlic";
  }

  let index = food.end;
  while (
    // "sausage casings, natural lamb": all of it is about the casing.
    (isCasing || words[index]?.isCompound === true) &&
    index < words.length &&
    !isSource(index) &&
    (isDescription(words[index].text) ||
      isOneOf(words[index].text, SHAPES) ||
      isOneOf(words[index].text, [...SAUSAGE_KINDS, "casing"]))
  ) {
    index += 1;
  }
  if (["aus", "vom"].includes(words[index]?.text)) index += 1;
  const rest = words.slice(index);
  return (
    isSource(index) &&
    rest.every(
      ({ text }, offset) =>
        isSource(index + offset) ||
        ["and", "based"].includes(text) ||
        LOOKS.has(singularise(text)),
    )
  );
}

/**
 * "sausage skins", "skins for making 30 beef sausages", "casings suitable for hot
 * dogs". Not pastry casings.
 */
const SAUSAGE_CASING = new RegExp(
  [
    String.raw`(?<!\b(?:pastry|pie|shortcrust|tart|tartlet)\s+)\b(?:`,
    String.raw`(?:sausages?[\s-]+(?:making[\s-]+)?)?(?:casing|skin)s?`,
    // "casings (sheep) for", "casings 22mm for". ⚠ The unit needs a letter: if it
    // could be a lone space, a run of numbers would take exponential time.
    String.raw`(?<about>(?:\s*\([^)]*\)|\s+\d+(?:\s?\p{L}+)?)*)`,
    String.raw`(?:[\s,-]+(?:good|great|ideal|made|perfect|suitable))?`,
    String.raw`[\s,-]+(?:for|to)\b(?<sausage>.*?)`,
    String.raw`\b(?:sausages?|hot[\s-]?dogs?)\b(?:[\s-]+making\b)?`,
    String.raw`|sausages?[\s-]+(?:making[\s-]+)?(?:casing|skin)s?\b)`,
  ].join(""),
  "giu",
);

/**
 * Splits "lamb skins for 20 beef sausages" into "lamb sausage casings" and
 * "beef". What stands between "for" and "sausages" describes the sausages, so it
 * can't say what the casing is made of.
 */
function casingApart(name: string): string[] {
  const sausages: string[] = [];
  const casings = name.replace(SAUSAGE_CASING, (...match: unknown[]) => {
    const { about = "", sausage = "" } = match.at(-1) as Partial<
      Record<"about" | "sausage", string>
    >;
    sausages.push(sausage);
    return `sausage casings${about}`;
  });
  return [casings, ...sausages];
}

/** Twice the longest name in the UK catalogue (148 characters). */
const LONGEST_NAME = 300;

/**
 * The first word in `name` that belongs to one of `axes`, or `null`. A name too
 * long to read counts as a match, since nobody knows what is in it.
 */
export function matchUntaggedName(
  name: string,
  axes: readonly NameAxis[],
): string | null {
  const readable = name.replace(/\s+/gu, " ").trim();
  if (
    readable.length > LONGEST_NAME &&
    axes.some(({ key }) => UNTAGGED_AXES[key] !== undefined)
  ) {
    return readable.slice(0, LONGEST_NAME);
  }

  for (const part of casingApart(readable)) {
    const matched = matchPart(part, axes);
    if (matched !== null) return matched;
  }
  return null;
}

function matchPart(name: string, axes: readonly NameAxis[]): string | null {
  const words = nameWords(tidied(name));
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
        !isMadeOf(words, food, claims) &&
        !isPlantMilkDrink(words, food) &&
        !isClaimedBefore(words, food, axis, claims) &&
        !isClaimedAfter(words, food, axis, claims)
      ) {
        return food.text;
      }
    }
  }
  return null;
}

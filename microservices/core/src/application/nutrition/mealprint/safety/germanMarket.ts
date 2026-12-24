/**
 * The German nutrition market's dietary-pattern rules (PER-246).
 *
 * Two separate jobs:
 *
 *   1. **Catalogue rows** are judged on Open Food Facts tags alone, which are
 *      the same in every language. Those tables come first.
 *   2. **A person's own foods, recipes and meals** have no tags, so their name
 *      is all there is. German joins words, so {@link matchGermanAxisNames}
 *      looks for a stem INSIDE each word ("Hähnchenbrustfilet"), where the
 *      English rules compare whole words. Where German is switched on, the
 *      English market uses it for these too, after its own rules: people name
 *      their foods in their own language wherever they shop.
 *
 * Names are never used for allergens, in either market. In Germany an allergen
 * list also has to be one OFF could actually build: see
 * {@link INGREDIENTS_UNREAD_TAG} and {@link INGREDIENTS_READ_TAGS}.
 */

import {
  NAME_AXES,
  normaliseFoodText,
  singularise,
  type AllergenKey,
  type DietaryPattern,
  type NameAxis,
} from "../preferences/vocabulary";

/** The OFF verdict each pattern needs; `null` = judged on allergen tags. */
export const GERMAN_PATTERN_ANALYSIS_TAG: Readonly<
  Record<DietaryPattern, string | null>
> = {
  vegan: "en:vegan",
  vegetarian: "en:vegetarian",
  pescatarian: "en:vegetarian",
  halal: "en:vegetarian",
  kosher: "en:vegetarian",
  dairy_free: null,
  gluten_free: null,
};

/** Patterns the verdict above answers completely. Halal still needs alcohol. */
export const GERMAN_VERDICT_SETTLES_PATTERN: ReadonlySet<DietaryPattern> =
  new Set(["vegan", "vegetarian", "pescatarian", "kosher"]);

/**
 * Meat, fish and shellfish, and dishes named after them. OFF's verdict is
 * sometimes wrong: in the 22 Dec 2026 dump a tuna sandwich, a cod roe spread
 * and a beef broth are all tagged vegetarian. A root is listed if a product
 * like that sits under it, or if the UK's category check rejects it.
 *
 * `en:seafood` also holds seaweed and agar, so those are excluded too: some
 * shellfish products carry no narrower tag.
 */
const MEAT_AND_SEAFOOD_CATEGORIES = [
  "en:meats",
  "en:meats-and-their-products",
  "en:prepared-meats",
  "en:poultries",
  "en:fishes",
  "en:fishes-and-their-products",
  "en:seafood",
  "en:crustaceans",
  "en:mollusc",
  "en:molluscs",
  "en:fish-eggs",
  "en:foies-gras",
  "en:meat-broths",
  "en:beef-broth",
  "en:meals-with-meat",
  "en:meals-with-fish",
  "en:pizzas-with-meat",
  "en:meat-lasagnas",
  "en:pasta-stuffed-with-meat",
  "en:meat-and-vegetable-soups",
  "en:sandwiches-with-meat-and-vegetables",
  "en:fish-sandwiches",
  "en:poultry-sandwiches",
  "en:salads-with-meat",
  "en:salads-with-fish",
  "en:lards",
  "en:gelatin",
] as const;

export const DAIRY_CATEGORIES = [
  "en:dairies",
  "en:cheeses",
  "en:milks",
  "en:yogurts",
  "en:butters",
  "en:ghee",
  "en:milk-chocolates",
] as const;

const EGG_CATEGORIES = [
  "en:eggs",
  "en:chicken-eggs",
  "en:eggs-and-their-products",
  "en:egg-preparations",
  "en:egg-salads",
  "en:egg-pastas",
  "en:egg-noodles",
  "en:omelettes",
  "en:spanish-omelettes",
] as const;

/**
 * OFF's sign that it did not recognise every ingredient. An allergen list built
 * from ingredients it could not read proves nothing: "haltbare fettarme Milch"
 * is in the dump with an EMPTY allergen list and this tag. Measured 22 Dec 2026,
 * it is on nearly 90% of the German dairy products that have no milk tag.
 */
export const INGREDIENTS_UNREAD_TAG = "en:vegan-status-unknown";

/**
 * The same sign from OFF's palm-oil check. It matters beside a vegan LABEL,
 * which replaces the tag above: "Naan bread" is vegan with no gluten listed.
 */
export const INGREDIENTS_PARTLY_READ_TAG = "en:palm-oil-content-unknown";

/**
 * Proof that OFF had ingredients and recognised them. An allow-list, so a
 * missing or unfamiliar tag fails closed. Share of vegan breads, pastas,
 * biscuits and cakes that list gluten, in the 22 Dec 2026 dump: 86-92% with
 * these tags, 30% with {@link INGREDIENTS_PARTLY_READ_TAG}, 2% with none.
 */
export const INGREDIENTS_READ_TAGS: ReadonlySet<string> = new Set([
  "en:palm-oil-free",
  "en:palm-oil",
  "en:may-contain-palm-oil",
]);

const GLUTEN_CATEGORIES = [
  "en:breads",
  "en:pastas",
  "en:noodles",
  "en:biscuits",
  "en:cakes",
  "en:pastries",
  "en:pizzas",
  "en:mueslis",
  "en:breaded-products",
  "en:wheat-flours",
  "en:bulgur",
  "en:seitan",
  "en:beers",
] as const;

/**
 * Categories that contradict a missing allergen tag. Every allergen has an
 * entry, so none can skip the check unnoticed. In the 22 Dec 2026 dump, where
 * the ingredients were read, most of these carry the allergen's tag on at least
 * 85% of their products. OFF repeats ancestors on the row, so roots are enough.
 *
 * Deliberately blunt: gluten-free bread is filed under `en:breads`, and nothing
 * on the row proves the claim, so it is excluded too.
 */
export const GERMAN_ALLERGEN_CONFLICT_CATEGORIES: Readonly<
  Record<AllergenKey, readonly string[]>
> = {
  milk: DAIRY_CATEGORIES,
  eggs: [
    ...EGG_CATEGORIES,
    "en:mayonnaises",
    "en:remoulade-sauces",
    "en:hollandaise-sauce",
  ],
  fish: [
    "en:fishes",
    "en:fishes-and-their-products",
    "en:fish-eggs",
    "en:fish-sandwiches",
    "en:meals-with-fish",
    "en:salads-with-fish",
    "en:nuoc-mam-sauce",
    "en:fish-oils",
  ],
  crustaceans: [
    "en:crustaceans",
    "en:shrimps",
    "en:prawns",
    "en:prawn-crackers",
  ],
  molluscs: ["en:mollusc", "en:molluscs", "en:mussels", "en:oyster-sauces"],
  gluten: GLUTEN_CATEGORIES,
  peanuts: [
    "en:peanuts",
    "en:peanut-butters",
    "en:peanut-sauces",
    "en:peanut-bars",
    "en:peanut-oils",
    "en:chocolate-covered-peanuts",
    "en:mixed-nuts",
    "en:roasted-nuts",
  ],
  nuts: [
    "en:nuts",
    "en:almonds",
    "en:hazelnuts",
    "en:walnuts",
    "en:cashew-nuts",
    "en:pistachios",
    "en:marzipan",
    "en:hazelnut-spreads",
    "en:almond-butters",
    "en:cashew-butters",
    "en:nut-based-drinks",
    "en:nut-flours",
    "en:chocolates-with-hazelnuts",
    "en:chocolates-with-almonds",
    "en:nougats",
  ],
  soybeans: [
    "en:soy-beans",
    "en:plain-tofu",
    "en:smoked-tofu",
    "en:tofu",
    "en:tempeh",
    "en:soy-based-drinks",
    "en:soy-milk-yogurts",
    "en:soy-desserts",
    "en:soy-sauces",
    "en:textured-soy-protein",
    "en:meat-analogues-from-soy-or-wheat-proteins",
  ],
  sesame: ["en:sesame", "en:tahini", "en:sesame-oils", "en:hummus", "en:halva"],
  celery: ["en:celery", "en:mixtures-of-vegetables-for-broth"],
  mustard: [
    "en:mustards",
    "en:mustard-sauces",
    "en:sauces-with-mustard",
    "en:remoulade-sauces",
  ],
  lupin: ["en:lupin-beans", "en:pickled-lupin-beans"],
  sulphites: ["en:wines", "en:wine-vinegars", "en:dried-apricots"],
};

/**
 * Parent of all fish and shellfish, so on its own it doesn't say which. A row
 * with nothing more exact is excluded for all three; salmon, which also carries
 * `en:fishes`, stays available to someone avoiding only shellfish.
 */
export const SEAFOOD_CATEGORY = "en:seafood";
export const SEAFOOD_ALLERGENS = ["fish", "crustaceans", "molluscs"] as const;

/**
 * Categories that explain an allergen's category away, and only together with a
 * vegan verdict and ingredients OFF read: soya yoghurt is filed under `en:yogurts` as well as
 * `en:non-dairy-yogurts`. A verdict alone is not enough, because the dump has
 * them on feta, butter and skyr. No allergen outside this list has an excuse.
 *
 * Measured 22 Dec 2026. `en:vegan-products` and `en:plant-based-foods` are left
 * out because real dairy carries them, and `en:egg-free-mayonnaises` because a
 * product containing egg does.
 */
export const GERMAN_SUBSTITUTE_CATEGORIES: Readonly<
  Partial<Record<AllergenKey, readonly string[]>>
> = {
  milk: [
    "en:dairy-substitutes",
    "en:milk-substitutes",
    "en:cheese-substitutes",
    "en:non-dairy-yogurts",
    "en:non-dairy-desserts",
    "en:plant-based-creams",
    "en:plant-milk-chocolates",
  ],
  eggs: ["en:plant-based-mayonnaises"],
};

/**
 * Category roots that contradict a verdict, matched as whole tags.
 * `en:animal-fats` is for vegans alone: butter is filed under it. Mayonnaise is
 * not here because most of it with a vegan verdict is vegan mayonnaise.
 */
export const GERMAN_PATTERN_CONFLICT_CATEGORIES: Readonly<
  Record<DietaryPattern, readonly string[]>
> = {
  vegan: [
    ...MEAT_AND_SEAFOOD_CATEGORIES,
    ...DAIRY_CATEGORIES,
    ...EGG_CATEGORIES,
    "en:animal-fats",
    "en:honeys",
    "en:bee-products",
  ],
  vegetarian: MEAT_AND_SEAFOOD_CATEGORIES,
  pescatarian: MEAT_AND_SEAFOOD_CATEGORIES,
  halal: MEAT_AND_SEAFOOD_CATEGORIES,
  kosher: MEAT_AND_SEAFOOD_CATEGORIES,
  dairy_free: DAIRY_CATEGORIES,
  gluten_free: GLUTEN_CATEGORIES,
};

/**
 * German stems for one {@link NameAxis}. All text is in
 * {@link normaliseFoodText} form: lower case, no umlauts, "ss" for "ß".
 */
interface GermanNameAxis {
  /** Long enough to be safe anywhere in a word: "wurst" in "Currywurst". */
  anywhere: readonly string[];
  /** Only at the start of a word: "rind" in "Rinderhack", not "Tamarinde". */
  wordStart: readonly string[];
  /** Only as a whole word: "ei", which is inside "Brei" and "Reis". */
  wholeWord: readonly string[];
  /** Removed from the word before matching: "Kokosmilch" is not dairy. */
  except: readonly string[];
  /** Claims that clear the word directly beside them: "Vegane Bratwurst". */
  clearedBy: readonly string[];
}

// Not "pflanzlich": it mostly means "vegetable", as in "Thunfisch in
// pflanzlichem Öl". The cost is that "Pflanzliche Bolognese" is excluded.
const PLANT_BASED = ["vegan", "plantbased", "aufpflanzenbasis"] as const;
const MEAT_FREE = [
  ...PLANT_BASED,
  "vegetarisch",
  "veggie",
  "fleischlos",
  "fleischersatz",
] as const;

const PORK: Omit<GermanNameAxis, "clearedBy"> = {
  anywhere: [
    "schwein",
    "schinken",
    "speck",
    "wurst",
    "salami",
    "kassler",
    "kasseler",
    "gelatine",
    "schmalz",
    "cabanossi",
    "leberkase",
    "lyoner",
    "mortadella",
  ],
  wordStart: ["mett", "eisbein", "prosciutto"],
  wholeWord: [],
  except: ["wurstsalatgurke", "wurstgewurz", "butterschmalz"],
};

const SHELLFISH: GermanNameAxis = {
  anywhere: ["garnele", "krabbe", "muschel", "tintenfisch", "languste"],
  wordStart: ["hummer", "austern", "scampi"],
  wholeWord: ["auster"],
  except: ["austernpilz", "austernseitling", "muschelnudel"],
  clearedBy: [...PLANT_BASED, "vegetarisch"],
};

export const GERMAN_NAME_AXES: Readonly<Record<string, GermanNameAxis>> = {
  meat: {
    anywhere: [
      ...PORK.anywhere,
      "fleisch",
      "hahnchen",
      "huhn",
      "geflugel",
      "truthahn",
      "frikadelle",
      "bulette",
      "gulasch",
      "schnitzel",
      "bolognese",
      "cevapcici",
      "doner",
    ],
    wordStart: [
      ...PORK.wordStart,
      "rind",
      "pute",
      "lamm",
      "kalb",
      "enten",
      "ganse",
      "leber",
      "hackb",
      "hirsch",
      "wildschwein",
    ],
    wholeWord: ["hack", "ente", "gans", "reh", "rehe"],
    except: [...PORK.except, "fruchtfleisch", "fleischtomate"],
    clearedBy: MEAT_FREE,
  },
  pork: { ...PORK, clearedBy: [...MEAT_FREE, "halal"] },
  seafood: {
    anywhere: [
      ...SHELLFISH.anywhere,
      "fisch",
      "lachs",
      "forelle",
      "hering",
      "makrele",
      "kabeljau",
      "sardelle",
      "sardine",
      "matjes",
      "rotbarsch",
      "kaviar",
    ],
    wordStart: [
      ...SHELLFISH.wordStart,
      "dorsch",
      "scholle",
      "zander",
      "surimi",
    ],
    wholeWord: ["aal", "aale", ...SHELLFISH.wholeWord],
    except: SHELLFISH.except,
    clearedBy: SHELLFISH.clearedBy,
  },
  shellfish: SHELLFISH,
  dairy: {
    anywhere: [
      "milch",
      "kase",
      "joghurt",
      "jogurt",
      "sahne",
      "butter",
      "quark",
      "molke",
      "schmand",
      "kefir",
      "mozzarella",
      "parmesan",
      "gouda",
      "emmentaler",
      "camembert",
      "feta",
    ],
    wordStart: ["skyr", "rahm", "topfen"],
    wholeWord: [],
    except: [
      "kokosmilch",
      "kokosnussmilch",
      "hafermilch",
      "mandelmilch",
      "sojamilch",
      "reismilch",
      "cashewmilch",
      "haselnussmilch",
      "milchsauer",
      "milchsaure",
      "sojajoghurt",
      "sahnesteif",
      "erdnussbutter",
      "peanutbutter",
      "nussbutter",
      "mandelbutter",
      "kakaobutter",
      "sheabutter",
      "butternut",
    ],
    // ⚠ Not "laktosefrei": lactose-free milk is still milk.
    clearedBy: [...PLANT_BASED, "milchfrei"],
  },
  egg: {
    anywhere: ["ruhrei", "spiegelei", "omelett", "mayonnaise", "eigelb"],
    wordStart: ["eier", "eihaltig", "eiweiss", "baiser", "remoulade"],
    wholeWord: ["ei", "mayo", "mayos"],
    // "Eiweiß" is also the everyday word for protein: "Eiweißpulver".
    except: ["eiweissriegel", "eiweisspulver", "eiweissshake", "eiweissbrot"],
    clearedBy: PLANT_BASED,
  },
  honey: {
    anywhere: ["honig"],
    wordStart: [],
    wholeWord: [],
    except: ["honigmelone"],
    clearedBy: ["vegan"],
  },
  gluten: {
    anywhere: [
      "weizen",
      "dinkel",
      "roggen",
      "gerste",
      "brot",
      "nudel",
      "mehl",
      "teig",
      "kuchen",
      "keks",
      "spatzle",
      "griess",
      "brezel",
      "zwieback",
      "maultasche",
      "paniert",
      "strudel",
      "semmel",
      "grunkern",
    ],
    wordStart: ["glutenhaltig", "hafer", "toast", "seitan", "malz"],
    wholeWord: [],
    except: [
      "buchweizenmehl",
      "buchweizen",
      "reisnudel",
      "glasnudel",
      "maisnudel",
      "linsennudel",
      "reismehl",
      "mandelmehl",
      "maismehl",
      "kokosmehl",
      "kartoffelmehl",
      "kichererbsenmehl",
      "sojamehl",
      "brotaufstrich",
    ],
    clearedBy: ["glutenfrei"],
  },
  alcohol: {
    anywhere: ["rotwein", "weisswein", "gluhwein", "schnaps", "likor"],
    wordStart: ["alkoholhaltig", "bier", "wein", "sekt"],
    wholeWord: [
      "weizenbier",
      "weizenbiere",
      "weissbier",
      "weissbiere",
      "radler",
    ],
    except: [
      "weintraube",
      "weinessig",
      "weissweinessig",
      "rotweinessig",
      "weinblatt",
      "weinstein",
      "bierschinken",
    ],
    clearedBy: ["alkoholfrei"],
  },
};

/**
 * English words the German stems catch by accident: "brot" is in "broth". Only
 * for English-market names, where the English rules have already judged the
 * word. Whole words only, so "Brothefe" and "Peanut Butterkeks" still count.
 */
interface EnglishLookalike {
  word: string;
  /** Exempt only when one of these is the word directly before it. */
  after?: readonly string[];
  /** Exempt only when one of these is the word directly after it. */
  before?: readonly string[];
}

/**
 * What a plant butter is made of: the English rules' own list, so the two always
 * agree. Without `?? []` a missing list would exempt every "butter".
 */
const PLANT_BUTTERS = NAME_AXES.dairy.tokenQualifiers?.butter?.before ?? [];

/** "Speckled lentils" hold no "Speck". */
const SPECKLED: EnglishLookalike = {
  word: "speckled",
  before: ["bean", "egg", "lentil"],
};

/** Each is a word the English rules block for every diet without meat or fish. */
const BUTTERFLIED_MEATS = [
  "beef",
  "chicken",
  "duck",
  "lamb",
  "pork",
  "prawn",
  "salmon",
  "turkey",
];

/**
 * Singular: a plural counts as the same word.
 *
 * ⚠ Before adding one, ask whether the German word is the ONLY thing blocking
 * such a food for some diet that shouldn't have it. "Scotch broth" is barley and
 * "Butterfly cakes" are buttercream, and the English rules know neither, so both
 * stay blocked. "Butterfish" and "omakase" are fish the English rules miss.
 */
const ENGLISH_LOOKALIKES: Readonly<
  Record<string, readonly EnglishLookalike[]>
> = {
  meat: [
    SPECKLED,
    // A bare "Rind" is beef.
    {
      word: "rind",
      after: [
        "cheese",
        "citrus",
        "grapefruit",
        "lemon",
        "lime",
        "melon",
        "orange",
        "watermelon",
      ],
    },
  ],
  pork: [SPECKLED],
  dairy: [
    { word: "butter", after: PLANT_BUTTERS },
    ...PLANT_BUTTERS.map((plant) => ({ word: `${plant}butter` })),
    { word: "butterbean" },
    { word: "butterflied", before: BUTTERFLIED_MEATS },
    { word: "butterfly", before: BUTTERFLIED_MEATS },
    { word: "butterhead" },
  ],
  gluten: [
    // Not "Scotch broth" or "broth mix".
    {
      word: "broth",
      after: [
        "beef",
        "bone",
        "chicken",
        "fish",
        "lamb",
        "mushroom",
        "pork",
        "turkey",
        "vegetable",
      ],
    },
    { word: "brother" },
    // Not "toasting teacakes".
    { word: "toasting", before: ["joint", "marshmallow"] },
  ],
};

interface SharedWords {
  claims: readonly string[];
  words: readonly string[];
}

/**
 * Words both languages use, and the English claims that excuse one directly
 * after them: "Gluten Free Toast", "Vegetarian bolognese". A word that is only
 * German is never excused that way, because the claim is then about something
 * else: "Hähnchen mit Vegan-Mayo".
 *
 * A claim is listed only if it rules out the WHOLE group, which is stricter than
 * the English rules. Left out on purpose:
 *   - "lactose free" and "Lactofree": still dairy;
 *   - "milk free": "cow's milk free feta" is sheep's milk;
 *   - "non-dairy": may still hold milk protein;
 *   - "wheat free": rye, barley and spelt hold gluten;
 *   - "free from": doesn't say from what;
 *   - "fish free": says nothing about shellfish;
 *   - "substitute", "analogue": may be a substitute for something else.
 * When in doubt, leave a claim or a word out.
 */
export const SHARED_WORDS: Readonly<Record<string, SharedWords>> = {
  meat: {
    claims: ["vegan", "vegetarian", "plantbased", "meatfree"],
    words: ["bolognese", "mortadella", "prosciutto", "salami"],
  },
  pork: {
    claims: ["vegan", "vegetarian", "plantbased", "porkfree", "halal"],
    words: ["mortadella", "prosciutto", "salami"],
  },
  seafood: {
    claims: ["vegan", "vegetarian", "plantbased", "seafoodfree"],
    words: ["sardine", "scampi", "surimi"],
  },
  shellfish: {
    claims: ["vegan", "vegetarian", "plantbased", "shellfishfree"],
    words: ["scampi"],
  },
  dairy: {
    claims: ["vegan", "plantbased", "dairyfree"],
    words: [
      "butter",
      "camembert",
      "feta",
      "gouda",
      "kefir",
      "mozzarella",
      "parmesan",
      "quark",
      "skyr",
    ],
  },
  egg: {
    claims: ["vegan", "plantbased", "eggfree"],
    words: ["mayo", "mayonnaise", "omelette"],
  },
  gluten: {
    claims: ["glutenfree"],
    words: ["strudel", "toast", "toasted", "toastie", "toasty"],
  },
};

/** "ohne Gelatine", "kein Käse": the word right before negates this one. */
const NEGATING_WORDS: ReadonlySet<string> = new Set([
  "ohne",
  "kein",
  "keine",
  "keinen",
]);

/** "nicht vegan" is not a claim to be vegan. */
export const DENYING_WORDS: ReadonlySet<string> = new Set([
  ...NEGATING_WORDS,
  "nicht",
  "non",
  "not",
]);

/** Adjective endings: "vegane", "freier", "haltiges". */
const INFLECTION = "(?:e[mnrs]?)?";
/** "-frei" in any form. Shared, so both spellings of a compound agree. */
const FREE_FROM = `frei${INFLECTION}`;
const INFLECTED_END = new RegExp(`${INFLECTION}$`, "u");
const FREE_FROM_END = new RegExp(`${FREE_FROM}$`, "u");
const HYPHENATED_CLAIM = new RegExp(
  `(\\p{L})-(${FREE_FROM}|haltig${INFLECTION})(?![\\p{L}\\p{N}-])`,
  "giu",
);
/** What can join a noun to "frei": "schweinefrei", "hühnerfrei". */
const COMPOUND_JOIN = /^(?:e|en|er|n|s)?$/u;

/** Units that can be glued to a number: "500g", "2x", "3er". */
const UNITS: readonly string[] = [
  "g",
  "gr",
  "kg",
  "mg",
  "ml",
  "cl",
  "dl",
  "l",
  "cm",
  "x",
  "er",
  "st",
  "stk",
  "stuck",
];

export interface NameWord {
  text: string;
  /** `text`, plus what is left of it without a unit glued to its front. */
  readings: readonly string[];
  /** Only white space between this word and the previous one. */
  followsDirectly: boolean;
  /** Joined to the previous word by a space or one hyphen: "Peanut-Butter". */
  isCompound: boolean;
}

/** The words of a name. Amounts ("200g", "100%") are left out, but
 * not a word glued to one: "2Hähnchenbrustfilets". */
export function nameWords(name: string): NameWord[] {
  const joined = name
    .normalize("NFC")
    // "Gelatine-frei" is one word. The "frei" in "Hähnchen frei von
    // Antibiotika" and "Ei-Freilandhaltung" says nothing about the word before.
    .replace(HYPHENATED_CLAIM, "$1$2")
    .replace(/auf\s+pflanzenbasis/giu, "aufpflanzenbasis")
    .replace(/plant[\s-]based/giu, "plantbased");

  const words: NameWord[] = [];
  let end = 0;
  let wordEnd = 0;
  let onlySpace = true;
  let afterNumber = false;
  for (const match of joined.matchAll(
    /\p{N}+(?:[.,]\p{N}+)*%?|\p{L}[\p{L}\p{M}]*/gu,
  )) {
    // Read from the raw text: normalising would drop "·" as if it were an accent.
    const gap = joined.slice(end, match.index);
    onlySpace &&= /^\s*$/u.test(gap);
    end = match.index + match[0].length;
    if (/^\p{N}/u.test(match[0])) {
      afterNumber = true;
      continue;
    }

    const text = normaliseFoodText(match[0]);
    const mayHoldUnit = afterNumber && /^\s*$/u.test(gap);
    afterNumber = false;
    if (mayHoldUnit && gap === "" && UNITS.includes(text)) continue;
    words.push({
      text,
      // "500gHack" is hack, but "2Gans" is not "ans", so keep both readings.
      readings: [
        text,
        ...(mayHoldUnit
          ? UNITS.filter((unit) => text.startsWith(unit)).map((unit) =>
              text.slice(unit.length),
            )
          : []),
      ],
      followsDirectly: onlySpace && words.length > 0,
      isCompound:
        words.length > 0 &&
        /^(?:\s+|[-\u2010\u2011])$/u.test(joined.slice(wordEnd, match.index)),
    });
    wordEnd = end;
    onlySpace = true;
  }
  return words;
}

/**
 * The first German word in `name` that belongs to one of `axes`, or `null`.
 *
 * One rule decides what a claim like "vegan" covers: the word directly beside
 * it, and nothing else. No list of joining words is involved, so a word or
 * separator nobody thought of excludes the food instead of clearing it.
 *
 *   - before the word: "Vegane Bratwurst mit Käse" clears the sausage only;
 *   - after the word, when it ends the name: "Schnitzel vegan". In "Hähnchen
 *     vegane Soße" the claim is about the sauce.
 *
 * Deliberately blunt: "Schnitzel (vegan)" counts as a match, because the cost
 * is one of the person's own foods not being suggested, not meat offered to a
 * vegan.
 */
export function matchGermanAxisNames(
  name: string,
  axes: readonly NameAxis[],
  { isEnglishMarket = false }: { isEnglishMarket?: boolean } = {},
): string | null {
  const words = nameWords(name);
  for (const { key } of axes) {
    const axis = GERMAN_NAME_AXES[key];
    const hit = words.find(
      (word, index) =>
        matchingReadings(word, axis).length > 0 &&
        !(isEnglishMarket && isEnglishAndFine(words, index, key)) &&
        !isFreeFrom(words, index, axis) &&
        !isNegated(words, index) &&
        !isCleared(words, index, axis),
    );
    if (hit !== undefined) return hit.text;
  }
  return null;
}

/** An English word that isn't what the German stem means, or is claimed not to be. */
function isEnglishAndFine(
  words: readonly NameWord[],
  index: number,
  axisKey: string,
): boolean {
  const isMistaken = ENGLISH_LOOKALIKES[axisKey]?.some((entry) =>
    isLookalike(words, index, entry),
  );
  if (isMistaken) return true;

  const shared = SHARED_WORDS[axisKey];
  return (
    shared !== undefined &&
    shared.words.some((word) => isSameWord(words[index].text, word)) &&
    hasEnglishClaimBefore(words, index, shared.claims)
  );
}

/** Is this word directly after one of `claims`, as one word or two? */
function hasEnglishClaimBefore(
  words: readonly NameWord[],
  index: number,
  claims: readonly string[],
): boolean {
  return [1, 2].some((length) => {
    const start = index - length;
    if (start < 0) return false;
    const claim = words.slice(start, index);
    return (
      claims.includes(claim.map((word) => word.text).join("")) &&
      words.slice(start + 1, index + 1).every((word) => word.isCompound) &&
      !(start > 0 && DENYING_WORDS.has(words[start - 1].text))
    );
  });
}

/** Plurals count, as in the English rules: "Almond butters". */
const isSameWord = (text: string, word: string): boolean =>
  singularise(text) === singularise(word);

function isLookalike(
  words: readonly NameWord[],
  index: number,
  { word, after, before }: EnglishLookalike,
): boolean {
  const next = words[index + 1];
  return (
    isSameWord(words[index].text, word) &&
    (after === undefined ||
      (words[index].isCompound &&
        after.some((entry) => isSameWord(words[index - 1].text, entry)))) &&
    (before === undefined ||
      (next !== undefined &&
        next.isCompound &&
        before.some((entry) => isSameWord(next.text, entry))))
  );
}

/** "ohne Speck". Not "kein gelatinefreies": two negatives make no claim. */
function isNegated(words: readonly NameWord[], index: number): boolean {
  const word = words[index];
  return (
    word.followsDirectly &&
    NEGATING_WORDS.has(words[index - 1].text) &&
    !FREE_FROM_END.test(word.text)
  );
}

/**
 * "Gelatinefreie": the word says it has none of the ingredient. It counts only
 * when everything before "frei" is one listed stem. Anything else there, known
 * or not, leaves the match standing: "Käsesahnefrei" may still hold cheese, and
 * "Milchzuckerfrei" is only lactose-free. "Nicht gelatinefrei" is no claim.
 */
function isFreeFrom(
  words: readonly NameWord[],
  index: number,
  axis: GermanNameAxis,
): boolean {
  if (index > 0 && DENYING_WORDS.has(words[index - 1].text)) return false;
  const matches = matchingReadings(words[index], axis);
  return (
    matches.length > 0 &&
    matches.every(
      (reading) =>
        FREE_FROM_END.test(reading) &&
        spellings(reading.replace(FREE_FROM_END, "")).some((ingredient) =>
          isListedStem(ingredient, axis),
        ),
    )
  );
}

/** Exactly one stem, plus at most a joining ending. */
function isListedStem(word: string, axis: GermanNameAxis): boolean {
  return [...axis.anywhere, ...axis.wordStart, ...axis.wholeWord].some(
    (stem) =>
      word.startsWith(stem) && COMPOUND_JOIN.test(word.slice(stem.length)),
  );
}

function isCleared(
  words: readonly NameWord[],
  index: number,
  axis: GermanNameAxis,
): boolean {
  const word = words[index];
  const markers = axis.clearedBy;
  // "Veganschnitzel", "Fleischersatz": a compound vouches for itself.
  if (
    matchingReadings(word, axis).some((reading) =>
      markers.some((marker) => reading.startsWith(marker)),
    )
  ) {
    return true;
  }

  if (word.followsDirectly && isClaim(words, index - 1, markers)) return true;

  const after = words.slice(index + 1);
  return (
    after.length > 0 &&
    after.every(
      (next, offset) =>
        next.followsDirectly && isClaim(words, index + 1 + offset, markers),
    )
  );
}

/** The bare claim, inflected or not. "Veganmayo" is a food, not a claim. */
function isClaim(
  words: readonly NameWord[],
  index: number,
  markers: readonly string[],
): boolean {
  const bare = words[index].text.replace(INFLECTED_END, "");
  return (
    markers.some((marker) => marker === bare || marker === words[index].text) &&
    !(index > 0 && DENYING_WORDS.has(words[index - 1].text))
  );
}

/**
 * The readings of `word` that belong to `axis`. Taking a unit off mustn't cut
 * into an exception: "2 Glasnudelsalat" is not "g" + "lasnudelsalat", nor
 * "500gReismehl" "gr" + "eismehl". The whole word is always read.
 */
function matchingReadings(word: NameWord, axis: GermanNameAxis): string[] {
  return word.readings.filter((reading) => {
    const cut = word.text.length - reading.length;
    const cutsException = axis.except.some((entry) => {
      const start = word.text.indexOf(entry);
      return start !== -1 && start < cut && cut < start + entry.length;
    });
    return (
      !cutsException &&
      spellings(reading).some((spelling) => matchesStem(spelling, axis))
    );
  });
}

/**
 * The word as written, plus with "ae", "oe" and "ue" read as umlauts, so that
 * "Haehnchen" is chicken. The "ue" in "sauer", "neue" and "Quelle" is
 * not an umlaut. Only ever adds a match.
 */
function spellings(word: string): string[] {
  return [word, word.replace(/([ao]|(?<![aeq])u)e/gu, "$1")];
}

function withoutExceptions(word: string, axis: GermanNameAxis): string {
  return axis.except.reduce(
    (text, exception) => text.replaceAll(exception, " "),
    word,
  );
}

function matchesStem(word: string, axis: GermanNameAxis): boolean {
  const rest = withoutExceptions(word, axis);
  return (
    axis.anywhere.some((stem) => rest.includes(stem)) ||
    axis.wordStart.some((stem) => rest.startsWith(stem)) ||
    axis.wholeWord.includes(rest)
  );
}

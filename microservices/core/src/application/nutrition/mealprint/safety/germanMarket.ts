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
 *      English rules compare whole words.
 *
 * Names are never used for allergens, in either market. In Germany an allergen
 * list also has to be one OFF could actually build: see
 * {@link INGREDIENTS_UNREAD_TAG}.
 */

import {
  normaliseFoodText,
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

const MEAT_AND_FISH_CATEGORIES = [
  "en:meats",
  "en:meats-and-their-products",
  "en:prepared-meats",
  "en:poultries",
  "en:fishes",
  "en:fishes-and-their-products",
] as const;

const DAIRY_CATEGORIES = [
  "en:dairies",
  "en:cheeses",
  "en:milks",
  "en:yogurts",
] as const;

/**
 * OFF's sign that it did not recognise every ingredient. An allergen list built
 * from ingredients it could not read proves nothing: "haltbare fettarme Milch"
 * is in the dump with an EMPTY allergen list and this tag. Measured 22 Dec 2026,
 * it is on nearly 90% of the German dairy products that have no milk tag.
 */
export const INGREDIENTS_UNREAD_TAG = "en:vegan-status-unknown";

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
  eggs: ["en:eggs", "en:chicken-eggs", "en:mayonnaises"],
  fish: ["en:fishes", "en:fishes-and-their-products"],
  crustaceans: ["en:crustaceans", "en:shrimps", "en:prawns"],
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
 * The only allergens a vegan verdict can rule out. Peanut butter is vegan and
 * still peanuts, so every other allergen keeps its category check.
 */
export const ANIMAL_ALLERGENS: ReadonlySet<AllergenKey> = new Set([
  "milk",
  "eggs",
  "fish",
  "crustaceans",
  "molluscs",
]);

/** Category roots that contradict a verdict, matched as whole tags. */
export const GERMAN_PATTERN_CONFLICT_CATEGORIES: Readonly<
  Record<DietaryPattern, readonly string[]>
> = {
  vegan: [
    ...MEAT_AND_FISH_CATEGORIES,
    ...DAIRY_CATEGORIES,
    "en:eggs",
    "en:honeys",
  ],
  vegetarian: MEAT_AND_FISH_CATEGORIES,
  pescatarian: MEAT_AND_FISH_CATEGORIES,
  halal: MEAT_AND_FISH_CATEGORIES,
  kosher: MEAT_AND_FISH_CATEGORIES,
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
  /** These clear the axis for their own part of the name (see `nameParts`). */
  clearedBy: readonly string[];
}

// Not "pflanzlich": it mostly means "vegetable", as in "Thunfisch in
// pflanzlichem Öl". The cost is that "Pflanzliche Bolognese" is excluded.
const PLANT_BASED = ["vegan", "plantbased", "aufpflanzenbasis"] as const;
const MEAT_FREE = [
  ...PLANT_BASED,
  "vegetar",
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
  clearedBy: [...PLANT_BASED, "vegetar"],
};

const GERMAN_NAME_AXES: Readonly<Record<string, GermanNameAxis>> = {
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
    wholeWord: ["hack", "ente", "gans", "reh"],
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
    wholeWord: ["aal", ...SHELLFISH.wholeWord],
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
    wordStart: ["eier", "eiweiss", "baiser", "remoulade"],
    wholeWord: ["ei", "mayo"],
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
    wordStart: ["hafer", "toast", "seitan", "malz"],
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
    wordStart: ["bier", "wein", "sekt"],
    wholeWord: ["weizenbier", "weissbier", "radler"],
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

/** "ohne Gelatine", "kein Käse": the word right before negates this one. */
const NEGATING_WORDS: ReadonlySet<string> = new Set([
  "ohne",
  "kein",
  "keine",
  "keinen",
]);

/** "nicht vegan" is not a claim to be vegan. */
const DENYING_WORDS: ReadonlySet<string> = new Set([
  ...NEGATING_WORDS,
  "nicht",
  "non",
  "not",
]);

/**
 * Words that start a new part of a name: "Hähnchen | mit veganer Soße",
 * "Vegan | bzw. Rind". Abbreviations are listed without their dot. This list
 * can't be complete, so {@link isClearedAt} doesn't lean on it alone.
 */
const JOINING_WORDS: ReadonlySet<string> = new Set([
  "mit",
  "m",
  "und",
  "u",
  "in",
  "im",
  "an",
  "am",
  "auf",
  "aus",
  "fur",
  "zu",
  "zum",
  "zur",
  "von",
  "vom",
  "bei",
  "beim",
  "nach",
  "oder",
  "od",
  "o",
  "bzw",
  "beziehungsweise",
  "respektive",
  "resp",
  "sowie",
  "wahlweise",
  "alternativ",
  "alternative",
  "entweder",
  "statt",
  "anstatt",
  "anstelle",
  "plus",
  "samt",
  "nebst",
  "neben",
  "inkl",
  "inklusive",
  "dazu",
  "auch",
  "vs",
  "versus",
  "with",
  "and",
  "or",
  "of",
  "for",
  "either",
  "instead",
  "alternatively",
]);

/** "vegan möglich", "vegan optional": available that way, not made that way. */
const OPTIONAL_WORDS: ReadonlySet<string> = new Set([
  "moglich",
  "optional",
  "option",
  "erhaltlich",
]);

/**
 * Split a name where a new component starts, so that a claim about one part
 * can't vouch for another: "Hähnchen mit veganer Mayo" is still chicken.
 *
 * A claim standing alone after a comma, bracket or dash belongs to the part
 * before: "Schnitzel (vegan)". One that is an alternative doesn't: "Burger
 * Rind/vegan" and "Burger Rind, vegan oder Käse" may still be beef.
 */
function nameParts(name: string, markers: readonly string[]): string[][] {
  // Separators first: normalising strips "·" as if it were an accent.
  const separated = name.replace(/[;:/\\|+&•·]|(?<=\S)[–—](?=\S)/gu, " oder ");
  const text = normaliseFoodText(separated)
    // Hyphenated only. "Gelatine-frei" is one word; the "frei" in "Hähnchen
    // frei von Antibiotika" and "Eier frei laufender Hühner" says nothing
    // about the word before it. Nor does "Ei-Freilandhaltung", so "frei" or an
    // inflection of it has to end the word.
    .replace(/([a-z0-9])-frei(?=(?:e[mnrs]?)?\b)/gu, "$1frei")
    .replace(/auf pflanzenbasis/gu, "aufpflanzenbasis")
    .replace(/plant[ -]based/gu, "plantbased");
  const parts: string[][] = [];
  for (const chunk of text.split(/[,()[\]]|\s[-–—]\s/u)) {
    let part: string[] = [];
    const chunkParts = [part];
    for (const word of chunk.split(/[^a-z0-9]+/u)) {
      if (word === "") continue;
      if (JOINING_WORDS.has(word)) {
        part = [];
        chunkParts.push(part);
      } else {
        part.push(word);
      }
    }
    const [first, ...others] = chunkParts;
    const onlyAClaim =
      others.length === 0 &&
      first.length > 0 &&
      first.every(
        (word) =>
          DENYING_WORDS.has(word) ||
          markers.some((marker) => word.startsWith(marker)),
      );
    if (onlyAClaim && parts.length > 0) parts[parts.length - 1].push(...first);
    else parts.push(first);
    parts.push(...others);
  }
  return parts;
}

/**
 * Does a claim in `part` cover the food word at `index`?
 *
 * Before it, anywhere: "Vegane Mini Bratwurst". After it, only directly:
 * "Schnitzel vegan", or with nothing between but amounts and more words for the
 * same food ("Hähnchen Schnitzel 200g vegan"). Any other word in between may
 * mean the claim is about something else, so it doesn't count.
 */
function isClearedAt(
  part: readonly string[],
  index: number,
  axis: GermanNameAxis,
): boolean {
  const isClaim = (i: number) =>
    axis.clearedBy.some((marker) => part[i].includes(marker)) &&
    !(i > 0 && DENYING_WORDS.has(part[i - 1])) &&
    !OPTIONAL_WORDS.has(part[i + 1]);

  for (let i = 0; i <= index; i++) if (isClaim(i)) return true;
  for (let i = index + 1; i < part.length; i++) {
    if (isClaim(i)) return true;
    if (!/^\d/u.test(part[i]) && !matchesStem(part[i], axis)) return false;
  }
  return false;
}

/**
 * The first German word in `name` that belongs to one of `axes`, or `null`.
 *
 * Deliberately blunt: when a word could go either way it counts as a match,
 * because the cost is one of the person's own foods not being suggested, not
 * meat offered to a vegan.
 */
export function matchGermanAxisNames(
  name: string,
  axes: readonly NameAxis[],
): string | null {
  for (const { key } of axes) {
    const axis = GERMAN_NAME_AXES[key];
    for (const part of nameParts(name, axis.clearedBy)) {
      const hit = part.find(
        (word, index) =>
          !(index > 0 && NEGATING_WORDS.has(part[index - 1])) &&
          !word.endsWith("frei") &&
          matchesStem(word, axis) &&
          !isClearedAt(part, index, axis),
      );
      if (hit !== undefined) return hit;
    }
  }
  return null;
}

function matchesStem(word: string, axis: GermanNameAxis): boolean {
  const rest = axis.except.reduce(
    (text, exception) => text.replaceAll(exception, " "),
    word,
  );
  return (
    axis.anywhere.some((stem) => rest.includes(stem)) ||
    axis.wordStart.some((stem) => rest.startsWith(stem)) ||
    axis.wholeWord.includes(rest)
  );
}

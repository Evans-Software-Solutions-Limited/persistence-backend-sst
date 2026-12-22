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

/**
 * Categories that contradict a missing allergen tag, unless OFF calls the
 * product vegan (soya yoghurt sits under `en:yogurts` too). Only allergens with
 * a category of their own can be cross-checked this way.
 */
export const GERMAN_ALLERGEN_CONFLICT_CATEGORIES: Readonly<
  Partial<Record<AllergenKey, readonly string[]>>
> = {
  milk: DAIRY_CATEGORIES,
  fish: ["en:fishes", "en:fishes-and-their-products"],
  eggs: ["en:eggs"],
  peanuts: ["en:peanuts", "en:peanut-butters"],
};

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
  gluten_free: [],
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
  /** Anywhere in the name, these clear the axis: "Veganer Aufschnitt". */
  clearedBy: readonly string[];
}

const PLANT_BASED = ["vegan", "pflanzlich", "plantbased"] as const;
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
  const words = normaliseFoodText(name)
    .split(/[^a-z0-9]+/u)
    .filter((word) => word.length > 0);
  const compactName = words.join("");

  for (const { key } of axes) {
    const axis = GERMAN_NAME_AXES[key];
    if (axis.clearedBy.some((marker) => compactName.includes(marker))) continue;

    for (const [index, word] of words.entries()) {
      if (index > 0 && NEGATING_WORDS.has(words[index - 1])) continue;
      // "eifrei", "fleischfrei"; and "gelatine-frei", which splits in two.
      if (word.endsWith("frei") || words[index + 1] === "frei") continue;

      const rest = axis.except.reduce(
        (text, exception) => text.replace(exception, " "),
        word,
      );
      const matches =
        axis.anywhere.some((stem) => rest.includes(stem)) ||
        axis.wordStart.some((stem) => rest.startsWith(stem)) ||
        axis.wholeWord.includes(rest);
      if (matches) return word;
    }
  }
  return null;
}

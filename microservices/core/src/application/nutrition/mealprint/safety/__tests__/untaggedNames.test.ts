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

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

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
  ["Black pudding", ["gluten_free", ...PORK], "Vegan rice pudding", []],
  ["Feta salad", DAIRY, "Vegan feta salad", []],
  ["Red Leicester", DAIRY, "Vegan red Leicester", []],
  ["Water kefir", [], "Vegan kefir", []],
  ["Garlic mayo", ["vegan"], "Vegan garlic mayo", []],
  ["Halibut", FISH, "Vegan halibut", []],
  [
    "Scampi",
    ["gluten_free", "kosher", ...FISH],
    "Vegan gluten free scampi",
    [],
  ],
];

/** Foods whose name alone says what they are, and every diet they break. */
const KNOWN_BY_NAME: [string, DietaryPattern[]][] = [
  ["Merguez", MEAT],
  ["Haggis", MEAT],
  ["Boerewors", MEAT],
  ["Wagyu", MEAT],
  ["Rabbit", MEAT],
  ["Keema", MEAT],
  ["Shawarma", MEAT],
  ["Lamb shish", MEAT],
  ["Moussaka", MEAT],
  ["Chilli con carne", MEAT],
  ["Rogan josh", MEAT],
  ["Lancashire hotpot", MEAT],
  ["T-bone", MEAT],
  ["Dripping", MEAT],
  ["Loin", MEAT],
  ["Chipolatas", PORK],
  ["Cumberland ring", PORK],
  ["Cumberland swirl", PORK],
  ["Lincolnshire ring", PORK],
  ["Bratwurst", PORK],
  ["Chorizo", PORK],
  ["Salami", PORK],
  ["Pepperoni", PORK],
  ["Pancetta", PORK],
  ["Prosciutto", PORK],
  ["Saveloy", PORK],
  ["Kielbasa", PORK],
  ["Kabanos", PORK],
  ["Andouille", PORK],
  ["Guanciale", PORK],
  ["Lardons", PORK],
  ["Speck", PORK],
  ["Streaky", PORK],
  ["Porchetta", PORK],
  ["Pepperami", PORK],
  ["Bangers", PORK],
  ["Spam", PORK],
  ["Frankfurter", PORK],
  ["Black pudding", ["gluten_free", ...PORK]],
  ["BLT", ["gluten_free", ...PORK]],
  ["Goujons", ["gluten_free", ...MEAT]],
  ["Quarter pounder burger", ["gluten_free", ...MEAT]],
  ["Nigiri", FISH],
  ["Gravadlax", FISH],
  ["Rollmops", FISH],
  ["Coley", FISH],
  ["Unagi", FISH],
  ["Sole fillets", FISH],
  ["Moules", ["kosher", ...FISH]],
  ["Crevettes", ["kosher", ...FISH]],
  ["Paella", ["kosher", ...FISH]],
  ["Bisque", ["kosher", ...FISH]],
  ["Crabsticks", ["kosher", ...FISH]],
  ["Parmigiano", DAIRY],
  ["Taleggio", DAIRY],
  ["Flat white", DAIRY],
  ["Mocha", DAIRY],
  ["Lassi", DAIRY],
  ["Korma", DAIRY],
  ["Potato gratin", DAIRY],
  ["Banoffee", DAIRY],
  ["Clotted", DAIRY],
  ["Rice pudding", DAIRY],
  ["Double Gloucester", DAIRY],
  ["Gyoza", GLUTEN],
  ["Tempura", GLUTEN],
  ["Seitan", GLUTEN],
  ["Mac", GLUTEN],
  ["Hoisin", GLUTEN],
  ["Katsu", GLUTEN],
  ["Shortcrust", GLUTEN],
  ["Wholemeal", GLUTEN],
  ["Multigrain", GLUTEN],
  ["Roti", GLUTEN],
  ["Panko", GLUTEN],
  ["Chow mein", GLUTEN],
  ["Weetabix", GLUTEN],
  ["Crostini", GLUTEN],
  ["Apple danish", GLUTEN],
  ["Rich tea", GLUTEN],
  ["Crusty cob", GLUTEN],
  ["Coleslaw", ["vegan"]],
  ["Tartare sauce", ["vegan"]],
  ["Macaroons", ["vegan"]],
  ["Shakshuka", ["vegan"]],
  ["Crepes", ["gluten_free", "vegan"]],
  ["Swiss roll", ["gluten_free", "vegan"]],
  ["Cherry bakewell", ["gluten_free", "vegan"]],
  ["Blondie", ["gluten_free", "vegan"]],
  ["Margherita", ["dairy_free", "gluten_free", "vegan"]],
  ["Lemon curd", DAIRY],
  ["Caesar", ["dairy_free", ...FISH]],
  ["Toad in the hole", ["gluten_free", ...PORK]],
];

describe("foods known only by name", () => {
  it.each(KNOWN_BY_NAME)("%s on its own breaks %j", (name, diets) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual([...diets].sort());
  });

  it.each(KNOWN_BY_NAME)("%s labelled for everyone breaks nothing", (name) => {
    offerGerman(false);
    expect(brokenDiets(`Vegan gluten free ${name}`)).toEqual([]);
  });

  it.each<[string, DietaryPattern]>([
    ["Vegan chorizo", "halal"],
    ["Vegan chicken shawarma", "vegan"],
    ["Halal chipolatas", "halal"],
    ["Chicken chipolatas", "halal"],
    ["Halal chicken frankfurters", "halal"],
    ["Plant based bacon lardons", "halal"],
    ["Vegan mushroom and leek bangers", "vegetarian"],
    ["Vegan mushroom and leek bangers", "halal"],
    ["Plant based lentil korma", "vegan"],
    ["Teriyaki sauce gluten free", "gluten_free"],
    ["Gluten free sourdough cob", "gluten_free"],
    ["Bean bangers", "vegetarian"],
    ["Cumberland sauce", "vegetarian"],
    ["Chilli sin carne", "vegetarian"],
    ["Rogan josh sauce", "vegetarian"],
    ["Pigeon peas", "vegan"],
    ["Quail eggs", "vegetarian"],
    ["White Rabbit vegan pizza", "vegan"],
    ["Mushroom stroganoff", "vegetarian"],
    ["Cod loin", "pescatarian"],
    ["Plaice goujons", "pescatarian"],
    ["Corn chowder", "vegetarian"],
    ["Vegetable paella", "vegetarian"],
    ["Oat milk flat white", "vegan"],
    ["Bean curd", "vegan"],
    ["Corn on the cob", "gluten_free"],
    ["Danish blue", "gluten_free"],
    ["Oat bran", "gluten_free"],
  ])("%s is allowed for %s", (name, diet) => {
    offerGerman(false);
    expect(judge(name, diet).allowed).toBe(true);
  });
});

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

describe("a claim covers a whole dish named after its filling", () => {
  it.each<[string, DietaryPattern]>([
    ["Gluten Free Cheese & Onion Sandwich", "gluten_free"],
    ["Gluten free ham and cheese panini", "gluten_free"],
    ["Gluten free steak & red wine pie", "gluten_free"],
    ["Gluten free chicken fajita pizza", "gluten_free"],
    ["Gluten free breaded chicken goujons", "gluten_free"],
    ["Gluten free cream crackers", "gluten_free"],
    ["Free From Gluten Free Egg Salad Sandwich", "gluten_free"],
    ["Wheat free, gluten free, dairy free Christmas pudding", "gluten_free"],
    ["Breaded chicken goujons gluten free", "gluten_free"],
    ["Tortilla chips, gluten free and wheat free", "gluten_free"],
    ["Vegan strawberry & yuzu ice cream", "vegan"],
    ["Vegan salted caramel & biscuit ice cream", "vegan"],
    ["Vegan salad cream", "dairy_free"],
    ["Vegana sourdough pizza", "vegan"],
    ["Squash, spinach and feta pie vegan", "vegan"],
    ["Peanut butter fudge plant-based protein bar", "vegan"],
    ["Meat free sage & onion sausages", "vegetarian"],
    ["Meat free no beef mince", "vegetarian"],
    ["Bacon rashers meat free", "vegetarian"],
    ["Chicken style vegan burger", "vegetarian"],
    // Meat substitutes, in every shape.
    ["Vegan chicken nuggets", "vegan"],
    ["Vegan chicken kiev", "vegan"],
    ["Vegan beef bolognese", "vegan"],
    ["Vegan beef ragu", "vegan"],
    ["Vegan chicken drumsticks", "vegan"],
    ["Vegan beef hot dogs", "vegan"],
    ["Vegan pigs in blankets", "vegan"],
    ["No pigs in blankets", "halal"],
    ["Vegan scotch eggs", "vegan"],
    ["Tofu hot dogs", "vegetarian"],
    ["Vegetable hot dogs", "vegetarian"],
    ["Vegetable suet", "vegan"],
    // Plant milks.
    ["Oat milk latte", "vegan"],
    ["Almond milk latte", "dairy_free"],
    ["Soya milk cappuccino", "vegan"],
    ["Coconut milk kefir", "dairy_free"],
    ["Oat milk vanilla latte", "vegan"],
    ["Latte with oat milk", "vegan"],
    ["Peanut butter and jelly", "vegetarian"],
  ])("%s is allowed for %s", (name, diet) => {
    offerGerman(false);
    expect(judge(name, diet).allowed).toBe(true);
  });

  it.each<[string, DietaryPattern]>([
    // The filling may be all that the claim is about.
    ["Gluten free sausage sandwich", "gluten_free"],
    ["Gluten free stuffing sandwich", "gluten_free"],
    ["Gluten free mayo chicken sandwich", "gluten_free"],
    ["Gluten free salad cream sandwich", "gluten_free"],
    ["Gluten free chip sandwich", "gluten_free"],
    ["Gluten free crisps and cheese sandwich", "gluten_free"],
    ["Gluten free pasta and cheese sandwich", "gluten_free"],
    ["Vegan cheese and ham sandwich", "vegetarian"],
    ["Vegan cheese burger", "vegetarian"],
    ["Vegan ham pizza", "vegan"],
    ["Vegan bacon and onion sausages", "vegetarian"],
    ["Vegan cookies and vanilla ice cream", "vegan"],
    // Two foods.
    ["Gluten free chicken and garlic bread", "gluten_free"],
    ["Gluten free ham and toasted sandwich", "gluten_free"],
    ["Vegan mushrooms and smoked sausages", "vegetarian"],
    ["Vegan ham and cheese", "vegan"],
    ["Gluten free cheese sandwich with toast", "gluten_free"],
    ["Bread and butter gluten free", "gluten_free"],
    ["Chicken mayo (vegan)", "vegetarian"],
    ["Chicken pieces, vegan mayo", "vegetarian"],
    ["Burger vegan, gluten free cheese", "vegan"],
    ["Chicken Thai style vegan noodles", "vegetarian"],
    ["Yogurt and vegan protein bar", "vegan"],
    ["Free from dairy free bread", "gluten_free"],
    ["Goat milk latte", "dairy_free"],
    ["Oat milk and cow's milk latte", "dairy_free"],
    ["Oat milk white chocolate latte", "vegan"],
    ["Oat milk latte with cream", "vegan"],
    ["Ice cream and jelly", "vegetarian"],
    ["Pigs in blankets", "vegetarian"],
    ["Scotch egg", "vegetarian"],
    ["Scotch egg", "halal"],
  ])("%s stays blocked for %s", (name, diet) => {
    offerGerman(false);
    expect(judge(name, diet).allowed).toBe(false);
  });
});

describe("several claims about one food", () => {
  it.each([
    "Vegan & gluten free brownies",
    "Vegan and gluten free brownies",
    "Gluten free & vegan pizza",
    "Vegan, gluten free brownies",
    "Vegan/gluten free brownies",
    "Gluten free / vegan pizza",
    "Vegan + gluten free brownies",
    "Vegan, dairy free & gluten free brownies",
    "Vegan, dairy free, gluten free brownies",
    "Vegan dairy free gluten free brownies",
    "Tesco vegan & gluten free brownies",
    "Tesco vegan gluten free brownies",
    "Mini vegan gluten free brownies",
    "Mini vegan & gluten free brownies",
    "Rice, vegan & gluten free brownies",
    "Brownies vegan & gluten free",
    "Brownies (vegan/gluten free)",
  ])("%s breaks nothing", (name) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual([]);
  });

  it.each<[string, DietaryPattern]>([
    ["Egg and gluten free toast", "vegan"],
    ["Egg & gluten free toast", "vegan"],
    ["Egg/gluten free toast", "vegan"],
    ["Cheese + gluten free crackers", "vegan"],
    ["Burger vegan and gluten free cheese", "dairy_free"],
    ["Burger vegan/gluten free cheese", "dairy_free"],
    ["Burger vegan gluten free cheese", "dairy_free"],
    ["Burger vegan dairy free cheese", "vegetarian"],
    ["Mini burger vegan gluten free cheese", "dairy_free"],
    ["Burger vegan, gluten free cheese", "dairy_free"],
    ["Tesco burger, vegan, gluten free cheese", "dairy_free"],
    ["Chocolate vegan and gluten free cheese", "dairy_free"],
    ["Not vegan and gluten free brownies", "vegan"],
    ["Vegan and brownies", "vegan"],
    ["Dairy free & wheat free bread", "gluten_free"],
    ["Vegan & gluten free mayo chicken", "vegetarian"],
  ])("%s stays blocked for %s", (name, diet) => {
    offerGerman(false);
    expect(judge(name, diet).allowed).toBe(false);
  });
});

describe("words that need the one beside them", () => {
  it.each<[string, DietaryPattern[]]>([
    ["Bolognese sauce", []],
    ["Dolmio bolognese sauce", []],
    ["Bolognese", MEAT],
    ["Beef bolognese sauce", MEAT],
    ["Bolognese sauce with beef", MEAT],
    ["Rice with bolognese sauce", MEAT],
    ["Rice in a rich bolognese sauce", MEAT],
    ["Bolognese soup", MEAT],
    ["Spaghetti bolognese soup", ["gluten_free", ...MEAT]],
    ["Bolognese kit", MEAT],
    ["Bolognese sauce with rice", MEAT],
    ["Bolognese sauce & rice", MEAT],
    ["Bolognese sauce (with rice)", MEAT],
    ["Bolognese sauce rice bake", MEAT],
    ["Rice & bolognese sauce", MEAT],
    ["Bolognese sauce with garlic and rice", MEAT],
    ["Jacket potato & bolognese sauce", MEAT],
    ["Chips and bolognese sauce", MEAT],
    ["Mashed potato and bolognese sauce", MEAT],
    ["Roast vegetables and bolognese sauce", MEAT],
    ["Garlic and bolognese sauce", MEAT],
    ["Jacket potato, bolognese sauce", MEAT],
    ["Jacket potato bolognese", MEAT],
    ["Lentil bolognese", []],
    ["Tomato and basil rice bolognese sauce", MEAT],
    ["Bolognese sauce with chips", MEAT],
    ["Bolognese sauce with jacket potato", MEAT],
    ["Bolognese sauce with roast vegetables", MEAT],
    ["Bolognese sauce, rice", MEAT],
    ["Bolognese sauce (rice)", MEAT],
    ["Bolognese sauce with quinoa", MEAT],
    ["Spaghetti, bolognese sauce", ["gluten_free", ...MEAT]],
    ["Bolognese sauce, spaghetti", ["gluten_free", ...MEAT]],
    ["Bolognese sauce smooth hidden veg", []],
    ["Bolognese sauce with smoked garlic", []],
    ["Bolognese sauce with onion & garlic", []],
    ["Bolognese cooking sauce", []],
    ["Dolmio bolognese sauce", []],
    ["Bolognese pasta sauce", ["gluten_free"]],
    ["Bolognese pasta sauce with rice", ["gluten_free", ...MEAT]],
    ["Bolognese pasta", ["gluten_free", ...MEAT]],
    ["Bolognese pasta bake", ["gluten_free", ...MEAT]],
    ["M&S bolognese sauce", []],
    ["Tomato & basil bolognese sauce", []],
    ["Marine collagen", FISH],
    ["Fish collagen", FISH],
    ["Collagen", MEAT],
    ["Bovine collagen", MEAT],
    ["Beef and fish collagen", MEAT],
    ["Bovine & marine collagen", MEAT],
    ["Marine and bovine collagen", MEAT],
    ["Porcine/marine collagen", MEAT],
    ["Agar jelly", []],
    ["Agar agar jelly", []],
    ["Jelly", PORK],
    ["Agar and gelatine jelly", PORK],
  ])("%s breaks %j", (name, diets) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual([...diets].sort());
  });
});

describe("sausages and hot dogs, for halal and kosher", () => {
  const brokenByPork = (name: string) =>
    (["halal", "kosher"] as const).filter((diet) => !judge(name, diet).allowed);

  // Foods that only start with a meat's name.
  describe("sausage casings, and other casings and skins", () => {
    const DIETS = [
      "vegetarian",
      "vegan",
      "pescatarian",
      "halal",
      "kosher",
    ] as const;
    type Diet = (typeof DIETS)[number];
    const EVERY_DIET: readonly Diet[] = DIETS;
    const NO_MEAT: readonly Diet[] = ["vegetarian", "vegan", "pescatarian"];
    const NONE: readonly Diet[] = [];

    // "$" is read as each of "casing", "casings", "skin" and "skins".
    it.each<[string, readonly Diet[]]>([
      ["Sausage $", EVERY_DIET],
      ["Natural sausage $", EVERY_DIET],
      ["Natural casings", EVERY_DIET],
      ["Casings, natural", EVERY_DIET],
      ["Collagen casings", EVERY_DIET],
      ["Collagen sausage $", EVERY_DIET],
      ["Hog casings", EVERY_DIET],
      ["Natural hog casings", EVERY_DIET],
      ["Hog skins", EVERY_DIET],
      ["Hog sausage $", EVERY_DIET],
      ["Pig casings", EVERY_DIET],
      ["Pork casings", EVERY_DIET],
      ["Pork sausage $", EVERY_DIET],
      ["Natural $ for sausages", EVERY_DIET],
      ["$ for sausages", EVERY_DIET],
      ["Goats cheese sausage $", EVERY_DIET],
      ["Beef flavour sausage $", EVERY_DIET],
      ["Beef collagen sausages", EVERY_DIET],
      ["Sheeps cheese sausages", EVERY_DIET],
      ["Casings, natural beef", NO_MEAT],
      ["Skinless sausages", EVERY_DIET],
      ["Skinless pork sausages", EVERY_DIET],
      ["$ for homemade sausages", EVERY_DIET],
      ["Vegan $ for pork sausages", EVERY_DIET],
      ["Lamb $ for pork sausages", EVERY_DIET],
      // The meat after "for" is the sausage's, not the skin's.
      ["Natural $ for beef sausages", EVERY_DIET],
      ["Natural $ for 20 beef sausages", EVERY_DIET],
      ["Natural $ for beef, lamb or chicken sausages", EVERY_DIET],
      ["Natural $ for making your own beef sausages", EVERY_DIET],
      ["Collagen $ for making your own chicken sausages", EVERY_DIET],
      ["$ for making 30 chicken sausages", EVERY_DIET],
      ["$ for 20 vegan sausages", EVERY_DIET],
      ["$ for making your own vegan sausages", EVERY_DIET],
      ["$ suitable for beef sausages", EVERY_DIET],
      ["$ to make beef sausages", EVERY_DIET],
      ["$ for hot dogs", EVERY_DIET],
      ["Sausage-making $", EVERY_DIET],
      ["Beef flavour $ for sausages", EVERY_DIET],
      ["Lamb chops and $ for sausages", EVERY_DIET],
      ["Vegan $ for sausages, natural $ for beef sausages", EVERY_DIET],
      ["Lamb $ for chorizo sausages", EVERY_DIET],
      ["Sausages with natural casings", EVERY_DIET],
      ["Natural $ (sheep) for beef sausages", NO_MEAT],
      ["Sheep $ 22mm for sausages", NO_MEAT],
      ["$ for sausage making, lamb", NO_MEAT],
      ["$ for vegan sausages, lamb", NO_MEAT],
      ["Pastry $ for sausage rolls", NO_MEAT],
      ["Ox casings", NO_MEAT],
      ["Natural ox casings", NO_MEAT],
      ["Ox sausage $", NO_MEAT],
      ["Beef casings", NO_MEAT],
      ["Beef collagen casings", NO_MEAT],
      ["Beef collagen sausage $", NO_MEAT],
      ["Natural beef casings", NO_MEAT],
      ["Lamb casings", NO_MEAT],
      ["Lamb sausage $", NO_MEAT],
      ["Lamb $ for sausages", NO_MEAT],
      ["Lamb $ for beef sausages", NO_MEAT],
      ["Lamb $ for making your own beef sausages", NO_MEAT],
      ["Halal $ for making 30 chicken sausages", NO_MEAT],
      ["Sheep casings", NO_MEAT],
      ["Natural sheep casings", NO_MEAT],
      ["Sheep sausage $", NO_MEAT],
      ["Goat casings", NO_MEAT],
      ["Sausage $ (lamb)", NO_MEAT],
      ["Natural casings (sheep)", NO_MEAT],
      ["Sheep sausages", NO_MEAT],
      ["Ox sausages", NO_MEAT],
      ["Halal casings", NO_MEAT],
      ["Halal natural casings", NO_MEAT],
      ["Halal sausage $", NO_MEAT],
      ["Halal collagen casings", NO_MEAT],
      ["Halal beef collagen sausage $", NO_MEAT],
      ["Sausage $ (halal)", NO_MEAT],
      ["Natural casings, halal", NO_MEAT],
      ["Collagen casings (kosher)", NO_MEAT],
      ["Pastry casings for beef pies", NO_MEAT],
      ["Chicken skin", NO_MEAT],
      ["Skinless chicken sausages", NO_MEAT],
      ["Skinless chicken breast", NO_MEAT],
      ["Kosher casings", NO_MEAT],
      ["Chicken skins, vegan", NO_MEAT],
      ["Vegan casings", NONE],
      ["Vegan sausage $", NONE],
      ["Vegetarian sausage skins", NONE],
      ["Vegan natural casings", NONE],
      ["Sausage $, vegan", NONE],
      ["Natural casings (vegan)", NONE],
      ["Vegan $ for sausages", NONE],
      ["$ for sausages (vegan)", NONE],
      ["Vegan collagen casings", NONE],
      ["Pastry casings", NONE],
      ["Shortcrust pastry casings", NONE],
      ["Natural pastry casings", NONE],
      ["Pie casings", NONE],
      ["Tartlet casings", NONE],
      ["Butter tart casings", ["vegan"]],
      ["Casings", NONE],
      ["Vegan $ for sausage making", NONE],
      ["$ for making 30 sausages (vegan)", NONE],
      ["Potato skins for bl", NONE],
      ["Potato skins for bla", NONE],
      ["Loaded potato skins with vegan sausage", NONE],
      ["Potato skins", NONE],
      ["Potato skins for dipping", NONE],
      ["Skinless vegan sausages", NONE],
      ["Sausage skins, vegetarian", NONE],
      ["Collagen casings (vegan)", NONE],
      ["Vegan $ for homemade sausages", NONE],
    ])("%s breaks %j", (row, broken) => {
      offerGerman(false);
      const forms = row.includes("$")
        ? ["casing", "casings", "skin", "skins"]
        : [""];
      for (const form of forms) {
        const name = row.replaceAll("$", form);
        expect({
          name,
          broken: DIETS.filter((diet) => !judge(name, diet).allowed),
        }).toEqual({ name, broken });
      }
    });

    // Names built from parts. Before the casing or after the whole phrase, a word
    // describes the casing. Between "for" and "sausages" it describes the sausage.
    const WORDS: Readonly<
      Record<string, { asCasing: readonly Diet[]; asSausage: readonly Diet[] }>
    > = {
      "": { asCasing: EVERY_DIET, asSausage: NONE },
      ...Object.fromEntries(
        ["vegan", "vegetarian", "meat free", "plant based"].map((word) => [
          word,
          { asCasing: NONE, asSausage: NONE },
        ]),
      ),
      ...Object.fromEntries(
        ["halal", "kosher"].map((word) => [
          word,
          { asCasing: NO_MEAT, asSausage: NONE },
        ]),
      ),
      ...Object.fromEntries(
        ["beef", "lamb", "chicken", "natural lamb"].map((word) => [
          word,
          { asCasing: NO_MEAT, asSausage: NO_MEAT },
        ]),
      ),
      // Not meats that the meat-free diets know by name alone.
      ...Object.fromEntries(
        ["ox", "sheep"].map((word) => [
          word,
          { asCasing: NO_MEAT, asSausage: NONE },
        ]),
      ),
      pork: { asCasing: EVERY_DIET, asSausage: EVERY_DIET },
      natural: { asCasing: EVERY_DIET, asSausage: NONE },
      collagen: { asCasing: EVERY_DIET, asSausage: NO_MEAT },
    };
    const MIDDLES = [
      "",
      "homemade",
      "20",
      "making 30",
      "making your very own big breakfast",
      "small, medium or large",
    ];
    const joined = (...parts: string[]) =>
      parts.filter((part) => part !== "").join(" ");

    it.each(["casing", "casings", "skin", "skins"])(
      "every name built with %s follows the rule",
      (form) => {
        offerGerman(false);
        const wrong: unknown[] = [];
        const check = (name: string, expected: readonly Diet[]) => {
          const broken = DIETS.filter((diet) => !judge(name, diet).allowed);
          if (broken.join() !== expected.join()) {
            wrong.push({ name, broken, expected });
          }
        };
        for (const [outside, { asCasing }] of Object.entries(WORDS)) {
          check(joined(outside, "sausage", form), asCasing);
          check(joined("sausage", form, outside && `(${outside})`), asCasing);
          for (const [inside, { asSausage }] of Object.entries(WORDS)) {
            const expected = DIETS.filter(
              (diet) => asCasing.includes(diet) || asSausage.includes(diet),
            );
            for (const middle of MIDDLES) {
              const phrase = joined(form, "for", middle, inside, "sausages");
              check(joined(outside, phrase), expected);
              check(joined(phrase, outside && `(${outside})`), expected);
              check(phrase + (outside && `, ${outside}`), expected);
            }
          }
        }
        expect(wrong).toEqual([]);
      },
    );
  });

  it.each([
    "Goats cheese sausages",
    "Goat's cheese sausages",
    "Goat’s cheese sausages",
    "Goat cheese & red onion sausages",
    "Goats cheese and caramelised onion sausages",
    "Goats white cheese sausages",
    "Goat milk sausages",
    "Beef tomato and basil sausages",
    "Beef dripping sausages",
    "Crab apple sausages",
    "Duck fat sausages",
    "Duck egg sausages",
    "Chicken seasoning sausages",
    "Steak seasoning sausages",
    "Oyster mushroom sausages",
    "Lamb's lettuce sausages",
    "Fish sauce sausages",
    "Soy & ginger sausages",
    "Merguez spiced sausages",
    "Anchovy & garlic sausages",
    "Halloumi sausages",
    "Hot dog goats cheese",
    "Sausages (goats cheese)",
  ])("%s names no meat, so it may be pork", (name) => {
    offerGerman(false);
    expect(brokenByPork(name)).toEqual(["halal", "kosher"]);
  });

  it.each([
    "Goat sausages",
    "Goat & mint sausages",
    "Beef & tomato sausages",
    "Beef sausages with goats cheese",
    "Chicken garlic sausages",
    "Lamb & rosemary sausages",
    "Duck sausages",
    "Soya sausages",
    "Vegetable sausages",
  ])("%s are made of something else", (name) => {
    offerGerman(false);
    expect(brokenByPork(name)).toEqual([]);
  });

  it.each([
    "Pigs in blankets (vegan)",
    "Pigs in blankets, vegetarian",
    "Pigs in Blankets - Meat Free",
    "Pigs in a blanket vegan",
    "Pigs in blankets halal",
    "Pigs in the blanket, halal",
    "Pigs in their blankets, vegan",
    "Halal pigs in puff pastry blankets",
    "Pigs under blankets (vegan)",
    "Piggy blankets vegan",
  ])("%s keeps the claim after its name", (name) => {
    offerGerman(false);
    expect(brokenByPork(name)).toEqual([]);
  });

  it.each([
    "Pigs in blankets",
    "Pigs in blankets with cranberry",
    "Pigs in blankets with vegan gravy",
    "Pigs in duvets",
    "12 pigs in blackets",
  ])("%s has no claim of its own", (name) => {
    offerGerman(false);
    expect(brokenByPork(name)).toEqual(["halal", "kosher"]);
  });

  it.each([
    "Sausage",
    "8 sausages",
    "Pork sausages",
    "Cocktail sausages",
    "Cumberland sausages",
    "Caramelised onion sausages",
    "Cheese sausages",
    "Sausage roll",
    "Jumbo sausage rolls",
    "Sausage sandwich",
    "Sausage and mash",
    "Beans and sausages",
    "Sausage meat",
    "Sausagemeat",
    "Hot dog",
    "Hot dogs",
    "Hotdogs",
    "Hot-dog",
    "Corn dogs",
    "Corndog",
    "Bangers",
    "Bangers and mash",
    "Pigs in blankets",
    "Pigs in a blanket",
    "Pigs n blankets",
    "Pigs under blankets",
    "Piggy blankets",
    // A meat that isn't what the sausage is made of.
    "Turkey, sausage and stuffing sandwich",
    "Chicken and sausage pasta",
    "Chicken and smoked sausage",
    "Chicken and hot dog sausages",
    "Chicken pasta with sausages",
    "Chicken flavour sausages",
    "Beef style sausages",
    "Sausage and chicken",
    "Sausage with beef",
    "Sausage, chicken and stuffing",
    "Sausage and vegetable soup",
    "Meat and vegetable sausages",
    "Beef sausages and hot dogs",
    "Hot dog bun with sausage",
    "Beef chilli hot dog",
    "Chicken mac & cheese hot dog",
    "Chicken potato sausage hash",
    "Chicken & red onion sausage pasta",
    "Chicken and mushroom sausage pizza",
    "Chicken tikka sausage pizza",
    "Lentil sausage casserole",
    "Vegetable sausage casserole",
    "Chicken and garlic sausage",
    "Kosher-style hot dog",
    "Halal style sausages",
    "Kosher salt sausages",
    "Vegan mayo sausage roll",
    "Vegan cheese and sausage roll",
    "Vegan cheese sausage roll",
    "Vegan cheese and tomato sausage pizza",
    "Not vegan sausages",
  ])("%s is blocked for both, German off and on", (name) => {
    for (const isOn of [false, true]) {
      offerGerman(isOn);
      expect(brokenByPork(name)).toEqual(["halal", "kosher"]);
    }
  });

  it.each([
    "Chicken sausages",
    "Turkey sausages",
    "Beef sausages",
    "Lamb sausages",
    "Fish sausages",
    "Venison sausages",
    "Vegan sausages",
    "Vegetarian sausages",
    "Veggie square sausage",
    "Meat free sausages",
    "Plant based sausage rolls",
    "Vegetable sausages",
    "Tofu sausages",
    "Quorn sausages",
    "Sausage rolls (Quorn)",
    "Vegetarian chorizo and red pepper sausages",
    "Halal sausages",
    "Kosher sausages",
    "Halal hot dogs",
    "Kosher beef hot dog",
    "Halal sausage roll",
    "Hot dogs, halal",
    "Beef hot dogs",
    "Chicken hotdogs",
    "Vegan hot dog",
    "Chicken corn dogs",
    "Beef sausage roll",
    "Chicken sausagemeat",
    "Chicken & apple sausages",
    "Chicken and sweetcorn sausages",
    "Beef and cracked black pepper sausages",
    "Spicy chicken and beef sausage",
    "Chicken chipolata sausages",
    "Chicken sausage and mash",
    "Chicken sausage pasta",
    "Chicken garlic sausage",
    "Vegetarian sausage casserole",
    "Chilli beef hot dog",
    "Sausages (chicken)",
    "Hot dog (turkey, chicken)",
    "Sausage rashers smoky chicken",
    "Sausages soya based",
    "No pork sausages",
    "Non-meaty sausages",
    "No sausage roll",
    "Non sausage roll",
    "No pigs under blankets",
    // Bread, sauces and flavours, without the sausage.
    "Hot dog buns",
    "Brioche hot dog rolls",
    "Hot dog relish",
    "Hot dog flavour crisps",
    "Seasoning for sausages",
  ])("%s passes for both, German off and on", (name) => {
    for (const isOn of [false, true]) {
      offerGerman(isOn);
      expect(brokenByPork(name)).toEqual([]);
    }
  });

  it.each([
    "Hotdog",
    "Hot Dog mit Käse",
    "Hotdog Würstchen",
    "Würstchen",
    "Wiener Würstchen",
    "Bratwurst",
    "Bratwürste",
    "Currywurst",
  ])("German: %s is blocked for both", (name) => {
    offerGerman(true);
    expect(brokenByPork(name)).toEqual(["halal", "kosher"]);
  });

  it.each([
    "Rindfleisch Hotdog",
    "Hähnchen Hotdog",
    "Geflügel Hot Dog",
    "Hotdog vom Rind",
    "Veganer Hotdog",
    "Halal Hotdog",
    "Hotdog Brötchen",
    "Hot-Dog-Brötchen",
    "Hotdog Soße",
    "Brötchen für Hotdogs",
    "Vegane Würstchen",
    "Halal Bratwurst",
  ])("German: %s passes for both", (name) => {
    offerGerman(true);
    expect(brokenByPork(name)).toEqual([]);
  });

  it("keeps venison and red wine sausages for kosher", () => {
    offerGerman(false);
    expect(judge("Venison & red wine sausages", "kosher").allowed).toBe(true);
    expect(judge("Red wine sausages", "kosher").allowed).toBe(false);
  });

  it("changes no other diet", () => {
    offerGerman(false);
    expect(brokenDiets("Sausages")).toEqual(
      ["halal", "kosher", ...MEAT].sort(),
    );
    expect(brokenDiets("Halal sausages")).toEqual([...MEAT].sort());
  });

  it("leaves a food with tags to its tags", () => {
    offerGerman(false);
    for (const diet of ["halal", "kosher"]) {
      const verdict = assessAvoidance(
        {
          id: "food",
          name: "Sausages",
          allergenTags: ["en:none"],
          categoryTags: ["en:sausages"],
          isOwn: false,
        },
        { dietaryPatterns: [diet], avoidAllergens: [], avoidFoods: [] },
      );
      expect(verdict.allowed).toBe(true);
    }
  });
});

describe.each([
  "bolognese",
  "bolognaise",
  "bolognase",
  "bolognause",
  "bolongnese",
  "bolongese",
  "bolonaise",
  "boognese",
  "booognese",
])("the spelling %s", (spelling) => {
  it.each<[string, DietaryPattern[]]>([
    ["$", MEAT],
    ["Spaghetti $", ["gluten_free", ...MEAT]],
    ["Beef $ sauce", MEAT],
    ["$ soup", MEAT],
    ["$ sauce with rice", MEAT],
    ["$ sauce, rice", MEAT],
    ["$ sauce (chips)", MEAT],
    ["Rice with $ sauce", MEAT],
    ["Jacket potato & $ sauce", MEAT],
    ["$ sauce", []],
    ["Dolmio $ sauce", []],
    ["M&S $ sauce", []],
    ["Tomato & basil $ sauce", []],
    ["$ sauce with onion & garlic", []],
    ["$ pasta sauce", ["gluten_free"]],
    ["Lentil $", []],
    ["Vegan $", []],
    ["Meat free $", []],
  ])("%s breaks %j", (shape, diets) => {
    offerGerman(false);
    expect(brokenDiets(shape.replace("$", spelling))).toEqual(
      [...diets].sort(),
    );
  });
});

describe("pigs in blankets, for diets without meat", () => {
  it.each([
    "Peppa Pig and George Pasta Shapes",
    "Peppa Pig in tomato sauce",
    "Pig in mud cake",
    "Veggie Percy Pig and Pals",
    "Percy pig and family",
    "Percy pig in bl gift bag",
    "Percy pig in black",
    "Pig in b",
    "Piggies and friends",
    "Piggy paradise",
  ])("%s has no blanket, so it is only a name", (name) => {
    offerGerman(false);
    for (const diet of [
      "vegetarian",
      "pescatarian",
      "halal",
      "kosher",
    ] as const) {
      expect(judge(name, diet).allowed).toBe(true);
    }
  });

  it.each([
    "12 pigs in blackets",
    "Pigs and blanckets",
    "Pigs in duvets",
    "Hot maple pigs in bl",
    "Pigs in a bl",
    "Pigs in the bl",
    "Pigs in bla",
    "Pigs in puff pastry blan",
    "Pigs under their blank",
    "Pigs in a blanke",
    "Percy pig and friends bl",
    "Piggy blankets",
    "Piggies in blankets",
    "Piggies in their blankets",
    "Piggies in puff pastry bl",
    "Pigs in the blankets",
    "Pigs in their blankets",
    "Pigs under their blankets",
    "Pigs in puff pastry blankets",
    "Pigs in mini blankets",
    "Pigs in festive blankets",
    "Pigs in crispy smoked streaky bacon blankets",
    "Pigs and stuffing in lots of very cosy little blankets",
  ])("%s is a real pig product, however it is spelt", (name) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual(expect.arrayContaining(MEAT));
    expect(judge(name, "halal").allowed).toBe(false);
    expect(judge(name, "kosher").allowed).toBe(false);
  });

  it.each([
    "Pigs in blankets",
    "Pigs in a blanket",
    "Pig in a blanket",
    "Pigs in the blanket",
    "Pigs under blankets",
    "Pigs and blankets",
    "Piggy blankets",
    "Pigs in a blanket halal",
    "Pigs in a blanket with vegan gravy",
  ])("%s is meat", (name) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual(expect.arrayContaining(MEAT));
  });

  it.each([
    "Pigs in a blanket vegan",
    "Pig in a blanket (vegan)",
    "Pigs under blankets, vegetarian",
    "Pigs in a blanket - Meat Free",
    "Vegan pigs in a blanket",
    "Veggie pigs under blankets",
    "Piggy blankets (vegan)",
    "No pigs in a blanket",
    "Vegan pigs in puff pastry blankets",
    "Pigs in their blankets, vegan",
    "Pigs in puff pastry blankets (meat free)",
    "Vegan piggies in their blankets",
    "Piggies in their blankets, vegan",
    "Vegan pigs in puff pastry blan",
  ])("%s is meat-free", (name) => {
    offerGerman(false);
    expect(brokenDiets(name)).not.toContain("vegetarian");
    expect(brokenDiets(name)).not.toContain("pescatarian");
  });
});

describe("spag bol", () => {
  it.each<[string, DietaryPattern[]]>([
    ["Spag bol", ["gluten_free", ...MEAT]],
    ["Spag bog", ["gluten_free", ...MEAT]],
    ["Spagbol", ["gluten_free", ...MEAT]],
    ["Spaghetti bol", ["gluten_free", ...MEAT]],
    ["Mushroom spag bol", ["gluten_free", ...MEAT]],
    ["Vegan spag bol", ["gluten_free"]],
    ["Spag bol (meat free)", ["gluten_free"]],
    ["Spaghetti Bol’amaze", ["gluten_free"]],
  ])("%s breaks %j", (name, diets) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual([...diets].sort());
  });
});

describe("a sauce to cook with, or a meal", () => {
  const DISHES: [string, DietaryPattern[]][] = [
    ["Shawarma", MEAT],
    ["Barbacoa", MEAT],
    ["Birria", MEAT],
    ["Souvlaki", MEAT],
    ["Chilli con carne", MEAT],
    ["Rogan josh", MEAT],
    ["Korma", DAIRY],
    ["Tikka masala", DAIRY],
  ];
  const MEALS = [
    "$",
    "$ soup",
    "$ curry",
    "$ curry with rice",
    "$ sauce with rice",
    "$ sauce, rice",
    "Rice with $ sauce",
    "Jacket potato & $ sauce",
  ];
  const JARS = [
    "$ sauce",
    "$ paste",
    "$ kit",
    "$ curry paste",
    "$ curry sauce",
  ];

  it.each(
    DISHES.flatMap(([dish, diets]) =>
      MEALS.map((meal) => [meal.replace("$", dish), diets] as const),
    ),
  )("%s breaks %j", (name, diets) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual([...diets].sort());
  });

  it.each(
    DISHES.flatMap(([dish]) => JARS.map((jar) => jar.replace("$", dish))),
  )("%s breaks nothing", (name) => {
    offerGerman(false);
    expect(brokenDiets(name)).toEqual([]);
  });

  it.each(["Mushroom shawarma style pieces", "Souvlaki pita"])(
    "%s has no meat",
    (name) => {
      offerGerman(false);
      expect(judge(name, "vegetarian").allowed).toBe(true);
    },
  );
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

describe("long and awkward names", () => {
  /** `unit` repeated until the name is just short enough to be read. */
  const upToLimit = (start: string, unit: string, end = "") =>
    start +
    unit.repeat(Math.floor((300 - start.length - end.length) / unit.length)) +
    end;

  const AWKWARD: readonly [string, string][] = [
    ["numbers in a casing", upToLimit("Lamb casings", " 1", " pack")],
    ["numbers and units", upToLimit("Lamb casings", " 1 a", "!")],
    ["glued units", upToLimit("Lamb casings", " 1a", "!")],
    ["double spaces", `Lamb casings${" 1  ".repeat(90)}pack`],
    ["brackets", upToLimit("Skins", " (a)", " x")],
    ["open brackets", upToLimit("Skins", " (")],
    ["skins", upToLimit("", "skins for ")],
    ["sausage making", upToLimit("", "sausage making ")],
    ["dashes", upToLimit("Skins", " -", "x")],
    ["amounts", upToLimit("", "1,.", "q")],
    ["ampersands", upToLimit("", "& ", "x")],
    ["single letters", upToLimit("", "n ")],
    ["slashes", upToLimit("", "a / ")],
    ["claims", upToLimit("", "vegan and gluten, wheat and dairy ", "free")],
    ["fillings", upToLimit("", "beef tomato and ", "sausages")],
    ["pigs", upToLimit("", "pigs in ")],
    ["sauces", upToLimit("", "tomato and bolognese sauce ")],
    ["nothing but spaces", `Skins${" ".repeat(20_000)}x`],
    ["one long word", "a".repeat(20_000)],
    ["a very long list", "beef and tomato ".repeat(2_000)],
  ];

  // Each takes a few milliseconds. The limit only has to catch a name that stalls.
  it.each(AWKWARD)("reads %s quickly", (_, name) => {
    offerGerman(true);
    const start = performance.now();
    brokenDiets(name);
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it("reads a name of 300 characters", () => {
    offerGerman(false);
    const name = `${"plain ".repeat(49)}apples`;
    expect(name).toHaveLength(300);
    expect(brokenDiets(name)).toEqual([]);
  });

  it.each(["apples", "sausages", "vegan sausages"])(
    "blocks a longer name ending in %s for every diet it reads for",
    (end) => {
      offerGerman(false);
      const everyDiet = brokenDiets(`${"plain ".repeat(60)}${end}`);
      expect(everyDiet).toEqual(
        [...MEAT, "dairy_free", "gluten_free", "halal", "kosher"].sort(),
      );
    },
  );

  it("doesn't count repeated spaces as length", () => {
    offerGerman(false);
    expect(brokenDiets(`Green${" ".repeat(500)}apples`)).toEqual([]);
  });

  it("leaves a long name with tags to its tags", () => {
    offerGerman(false);
    expect(
      assessAvoidance(
        {
          id: "long",
          name: "plain ".repeat(60),
          allergenTags: [],
          categoryTags: ["en:fruits"],
        },
        {
          locale: "en-GB",
          dietaryPatterns: ["vegetarian"],
          avoidAllergens: [],
          avoidFoods: [],
        },
      ).allowed,
    ).toBe(true);
  });
});

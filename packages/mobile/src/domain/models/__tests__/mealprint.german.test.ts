import { setCurrentLanguage } from "@persistence/i18n";

import {
  ALLERGEN_LABELS,
  AVOID_ALLERGENS,
  DIETARY_PATTERNS,
  DIETARY_PATTERN_LABELS,
  GENERIC_PARTIAL_ENFORCEMENT_COPY,
  LABEL_CHECK_COPY,
  MEDICAL_SCOPE_COPY,
  partialEnforcementCopy,
  summarisePreferences,
  type MealprintPreferences,
} from "@/domain/models/mealprint";
import {
  joinNames,
  macroMissLine,
  planItemAmount,
  preferencesLine,
  userMealNames,
} from "@/domain/services/mealprintDay.service";
import { syntheticDefaultUserMeals } from "@/domain/services/userMeals.service";
import { mealprintSteerResolver } from "@/ui/forms/mealprintForms";
import { firstMessage } from "@/shared/form";

const ENGLISH_ALLERGENS = [
  "Celery",
  "Gluten",
  "Crustaceans",
  "Eggs",
  "Fish",
  "Lupin",
  "Milk",
  "Molluscs",
  "Mustard",
  "Tree nuts",
  "Peanuts",
  "Sesame",
  "Soya",
  "Sulphites",
];
const GERMAN_ALLERGENS = [
  "Sellerie",
  "Gluten",
  "Krebstiere",
  "Eier",
  "Fisch",
  "Lupinen",
  "Milch",
  "Weichtiere",
  "Senf",
  "Schalenfrüchte (Nüsse)",
  "Erdnüsse",
  "Sesam",
  "Soja",
  "Sulfite",
];
const ENGLISH_DIETS = [
  "Vegetarian",
  "Vegan",
  "Pescatarian",
  "Halal",
  "Kosher",
  "Dairy-free",
  "Gluten-free",
];
const GERMAN_DIETS = [
  "Vegetarisch",
  "Vegan",
  "Pescetarisch",
  "Halal",
  "Koscher",
  "Ohne Milchprodukte",
  "Glutenfrei",
];

const prefs = (
  over: Partial<MealprintPreferences> = {},
): MealprintPreferences => ({
  userId: "u",
  dietaryPatterns: [],
  avoidAllergens: [],
  avoidFoods: [],
  likedFoods: [],
  mealsPerDay: 3,
  effortLevel: "quick",
  locale: "en-GB",
  updatedAt: null,
  isDefault: false,
  ...over,
});

describe("Mealprint text in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("labels all 14 allergens and 7 diets, English unchanged", () => {
    expect(AVOID_ALLERGENS.map((k) => ALLERGEN_LABELS[k])).toEqual(
      ENGLISH_ALLERGENS,
    );
    expect(DIETARY_PATTERNS.map((k) => DIETARY_PATTERN_LABELS[k])).toEqual(
      ENGLISH_DIETS,
    );
    setCurrentLanguage("de");
    expect(AVOID_ALLERGENS.map((k) => ALLERGEN_LABELS[k])).toEqual(
      GERMAN_ALLERGENS,
    );
    expect(DIETARY_PATTERNS.map((k) => DIETARY_PATTERN_LABELS[k])).toEqual(
      GERMAN_DIETS,
    );
    expect(Object.keys(ALLERGEN_LABELS)).toEqual([...AVOID_ALLERGENS]);
  });

  it("keeps the exported English constants English", () => {
    setCurrentLanguage("de");
    expect(LABEL_CHECK_COPY).toMatch(/^Mealprint filters known ingredients/);
    expect(MEDICAL_SCOPE_COPY).toMatch(/not medical advice/);
    expect(GENERIC_PARTIAL_ENFORCEMENT_COPY).toMatch(
      /^One of your dietary requirements/,
    );
  });

  it("says what halal, kosher and both exclude, in each language", () => {
    expect(partialEnforcementCopy(["halal", "kosher"])).toBe(
      "Halal and kosher certification isn't in our food data, so Mealprint can only exclude pork, alcohol and shellfish by ingredient. Check for certification yourself.",
    );
    setCurrentLanguage("de");
    expect(partialEnforcementCopy(["halal"])).toContain(
      "Schweinefleisch und Alkohol",
    );
    expect(partialEnforcementCopy(["kosher"])).toContain(
      "Krebs- und Weichtiere",
    );
    expect(partialEnforcementCopy(["halal", "kosher"])).toContain(
      "Halal- oder Koscher-Zertifizierung",
    );
    expect(partialEnforcementCopy(["vegan"])).toBeNull();
  });

  it("summarises with plurals and without lower-casing German nouns", () => {
    setCurrentLanguage("de");
    expect(
      summarisePreferences(
        prefs({
          dietaryPatterns: ["vegetarian", "dairy_free"],
          avoidAllergens: ["milk"],
          avoidFoods: ["olives", "okra"],
        }),
      ),
    ).toBe(
      "Vegetarisch und Ohne Milchprodukte · 1 Allergen gemieden · 2 Abneigungen · 3 Mahlzeiten pro Tag · schnell & einfach",
    );
    expect(
      preferencesLine(
        prefs({ avoidAllergens: ["milk", "fish"], avoidFoods: ["okra"] }),
      ),
    ).toBe("2 Allergene gemieden · 1 Abneigung");
    expect(joinNames(["A", "B", "C"])).toBe("A, B und C");
  });

  it("writes amounts and macro misses the German way, English unchanged", () => {
    const item = { servings: 1.5, servingQuantity: 1, servingUnit: "serving" };
    const grams = { servings: 1, servingQuantity: 1500, servingUnit: "g" };
    const totals = { kcal: 0, proteinG: 80, carbsG: 250, fatG: 100 };
    const target = { kcal: 0, proteinG: 100, carbsG: 200, fatG: 100 };
    expect(planItemAmount(item)).toBe("1.5 servings");
    expect(planItemAmount({ ...item, servings: 1 })).toBe("1 serving");
    expect(planItemAmount(grams)).toBe("1,500 g");
    expect(macroMissLine(totals, target)).toBe(
      "Protein 20 g under · Carbs 50 g over",
    );
    setCurrentLanguage("de");
    expect(planItemAmount(item)).toBe("1,5 Portionen");
    expect(planItemAmount({ ...item, servings: 1 })).toBe("1 Portion");
    expect(planItemAmount(grams)).toBe("1.500 g");
    expect(macroMissLine(totals, target)).toBe(
      "Eiweiß 20 g drunter · Kohlenhydrate 50 g drüber",
    );
  });

  it("shows the app's default meal names in German", () => {
    setCurrentLanguage("de");
    expect(userMealNames(syntheticDefaultUserMeals())).toBe(
      "Frühstück, Mittagessen, Snack, Abendessen",
    );
  });

  it("gives the steer form error in the language at the time of the check", async () => {
    const check = async () =>
      firstMessage(
        (
          await mealprintSteerResolver(
            { steer: "x".repeat(201) },
            undefined,
            {} as never,
          )
        ).errors,
      );
    expect(await check()).toBe("Keep it under 200 characters.");
    setCurrentLanguage("de");
    expect(await check()).toBe("Höchstens 200 Zeichen.");
  });
});

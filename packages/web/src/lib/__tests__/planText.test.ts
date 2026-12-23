import { loadLanguage, translator } from "@persistence/i18n";
import { SUBSCRIPTION_CATALOG } from "@persistence/subscription-catalog";
import { beforeAll, describe, expect, it } from "vitest";
import { planText } from "../planText";

/** PER-246: a plan must promise the same thing on the site as in the catalogue. */

beforeAll(() => loadLanguage("de"));

const numbers = (text: string) => text.match(/\d+/g) ?? [];

describe("planText", () => {
  it.each(SUBSCRIPTION_CATALOG.map((tier) => [tier.id, tier] as const))(
    "says what the catalogue says in English for %s",
    (_, tier) => {
      expect(planText(tier, translator("en"))).toEqual({
        tagline: tier.tagline,
        features: [...tier.features],
      });
    },
  );

  it.each(SUBSCRIPTION_CATALOG.map((tier) => [tier.id, tier] as const))(
    "has every line in German for %s, with the same numbers and names",
    (_, tier) => {
      const german = planText(tier, translator("de"));
      expect(german.tagline).not.toBe(tier.tagline);
      expect(german.features).toHaveLength(tier.features.length);
      german.features.forEach((line, i) => {
        const english = tier.features[i]!;
        expect(line).not.toBe(english);
        expect(line).not.toContain("plans.");
        expect(numbers(line)).toEqual(numbers(english));
        for (const name of ["Mealprint", "Loadout", "Train Together"])
          expect(line.includes(name)).toBe(english.includes(name));
      });
    },
  );
});

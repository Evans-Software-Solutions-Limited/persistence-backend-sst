import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
// The app doesn't carry the website's texts, so the test reads the file.
import site from "../../../../../../i18n/catalogues/de/marketing.json";
import { SUBSCRIPTION_CATALOG } from "@persistence/subscription-catalog";
import { planLines } from "../planText";

/** PER-246: a plan must promise the same in the app as in the catalogue. */

const TIERS = SUBSCRIPTION_CATALOG.map((tier) => [tier.id, tier] as const);

beforeAll(() => loadLanguage("de"));
afterEach(() => setCurrentLanguage("en"));

describe("planLines", () => {
  it.each(TIERS)("says what the catalogue says in English for %s", (_, tier) =>
    expect(planLines(tier)).toEqual({
      tagline: tier.tagline,
      features: [...tier.features],
    }),
  );

  it.each(TIERS)("says what the website says in German for %s", (id, tier) => {
    setCurrentLanguage("de");
    const line = (key: string) =>
      (site.plans as Record<string, Record<string, string>>)[id]![key];
    const german = planLines(tier);
    expect(german).toEqual({
      tagline: line("tagline"),
      features: tier.features.map((_, i) => line(`feature${i + 1}`)),
    });
    expect(german.tagline).not.toBe(tier.tagline);
    german.features.forEach((text, i) =>
      expect(text).not.toBe(tier.features[i]),
    );
  });
});

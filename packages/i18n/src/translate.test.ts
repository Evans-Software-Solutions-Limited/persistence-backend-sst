import { afterEach, expect, it, vi } from "vitest";
import {
  currentLanguage,
  ensurePluralRules,
  onLanguageChange,
  setCurrentLanguage,
  t,
  translator,
} from "./translate";

afterEach(() => setCurrentLanguage("en"));

it("gives text in one language, whatever is on screen", () => {
  expect(translator("de")("close")).toBe("Schließen");
  expect(translator("en")("account:signOut.action")).toBe("Sign out");
  expect(currentLanguage()).toBe("en");
});

it("fills in values as they are", () => {
  expect(t("inProgress", { label: "Save & <go>" })).toBe(
    "Save & <go> in progress",
  );
});

it("follows the language on screen, and tells whoever is listening once", () => {
  const listener = vi.fn();
  const stop = onLanguageChange(listener);
  expect(t("tabs.fuel")).toBe("Fuel");
  setCurrentLanguage("de");
  setCurrentLanguage("de");
  expect(t("tabs.fuel")).toBe("Ernährung");
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
  setCurrentLanguage("en");
  expect(listener).toHaveBeenCalledTimes(1);
});

it("adds plural rules only to an engine without them", () => {
  const bare: { PluralRules?: new () => Intl.PluralRules } = {};
  ensurePluralRules(bare);
  const rules = new bare.PluralRules!();
  expect([0, 1, 2].map((n) => rules.select(n))).toEqual([
    "other",
    "one",
    "other",
  ]);
  expect(rules.resolvedOptions().pluralCategories).toEqual(["one", "other"]);
  expect(
    (bare.PluralRules as unknown as typeof Intl.PluralRules).supportedLocalesOf(
      "de",
    ),
  ).toEqual(["de"]);

  const real = { PluralRules: Intl.PluralRules };
  ensurePluralRules(real);
  expect(real.PluralRules).toBe(Intl.PluralRules);
});

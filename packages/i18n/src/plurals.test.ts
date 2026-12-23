import { SUPPORTED_LANGUAGES } from "./languages";
import { PLURALS, ensurePluralRules, pluralProblems } from "./plurals";

it.each(SUPPORTED_LANGUAGES)("%s counts as the language does", (language) => {
  expect(pluralProblems(language, PLURALS[language])).toEqual([]);
});

it("fails a new language with no rule, or with English's", () => {
  expect(pluralProblems("pl", undefined)).toEqual([
    "pl: add its rule to PLURALS",
  ]);
  const problems = pluralProblems("pl", PLURALS.en);
  expect(problems).toContain('pl: needs the form "few"');
  expect(problems).toContain('pl: 2 is "few"');
  expect(
    pluralProblems("ja", PLURALS.en).filter((p) => p.includes("form")),
  ).toEqual(['ja: has no form "one"']);
});

it("adds plural rules only to an engine without them", () => {
  const bare: { PluralRules?: new (locale?: string) => Intl.PluralRules } = {};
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

  expect(new bare.PluralRules!("de-DE").select(1)).toBe("one");
  expect(new bare.PluralRules!("dev").select(2)).toBe("other");

  const real = { PluralRules: Intl.PluralRules };
  ensurePluralRules(real);
  expect(real.PluralRules).toBe(Intl.PluralRules);
});

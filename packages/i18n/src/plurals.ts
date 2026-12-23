import { DEFAULT_LANGUAGE, type Language, isLanguage } from "./languages";

type Form = Intl.LDMLPluralRule;
export interface PluralRule {
  /** The endings a counted text needs in this language: `sets_one` and so on. */
  readonly forms: readonly Form[];
  readonly formOf: (count: number) => Form;
}

const ONE_OR_OTHER: PluralRule = {
  forms: ["one", "other"],
  formOf: (count) => (count === 1 ? "one" : "other"),
};

/**
 * How each language counts. Many don't have two forms: Polish has four, with
 * "few" for 2 to 4 and 22 to 24. A test holds each rule to the real one.
 */
export const PLURALS: Record<Language, PluralRule> = {
  en: ONE_OR_OTHER,
  de: ONE_OR_OTHER,
};

/** Where a rule differs from the language's own, or a language has none. */
export function pluralProblems(
  language: string,
  rule: PluralRule | undefined,
): string[] {
  if (!rule) return [`${language}: add its rule to PLURALS`];
  const real = new Intl.PluralRules(language);
  const forms = real.resolvedOptions().pluralCategories;
  const counts = [...Array(201).keys(), 0.5, 1.5, 2.5, 1000, 1_000_000];
  return [
    ...forms
      .filter((form) => !rule.forms.includes(form))
      .map((form) => `${language}: needs the form "${form}"`),
    ...rule.forms
      .filter((form) => !forms.includes(form))
      .map((form) => `${language}: has no form "${form}"`),
    ...counts
      .filter((count) => rule.formOf(count) !== real.select(count))
      .map((count) => `${language}: ${count} is "${real.select(count)}"`),
  ];
}

/**
 * For JavaScript engines without `Intl.PluralRules`: i18next would always pick
 * the plural there.
 */
class OurPluralRules {
  private readonly rule: PluralRule;
  constructor(locale: string = DEFAULT_LANGUAGE) {
    const language = locale.split("-")[0];
    this.rule = PLURALS[isLanguage(language) ? language : DEFAULT_LANGUAGE];
  }
  static supportedLocalesOf(locales: string | string[]) {
    return [locales].flat();
  }
  select(count: number) {
    return this.rule.formOf(count);
  }
  resolvedOptions() {
    return { pluralCategories: [...this.rule.forms] };
  }
}
export function ensurePluralRules(intl: { PluralRules?: unknown } = Intl) {
  intl.PluralRules ??= OurPluralRules;
}

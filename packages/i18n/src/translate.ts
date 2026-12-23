import { type TFunction, createInstance } from "i18next";
import { NAMESPACES, type Namespace, catalogues } from "./catalogues";
import { DEFAULT_LANGUAGE, type Language } from "./languages";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: (typeof catalogues)["en"];
  }
}

/**
 * For JavaScript engines without `Intl.PluralRules`: i18next would always pick
 * the plural there. English and German share one rule.
 */
class OneOrOther {
  static supportedLocalesOf(locales: string | string[]) {
    return [locales].flat();
  }
  select(n: number) {
    return n === 1 ? "one" : "other";
  }
  resolvedOptions() {
    return { pluralCategories: ["one", "other"] };
  }
}
export function ensurePluralRules(intl: { PluralRules?: unknown } = Intl) {
  intl.PluralRules ??= OneOrOther;
}
ensurePluralRules();

const i18n = createInstance();
void i18n.init({
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  resources: catalogues,
  ns: [...NAMESPACES],
  defaultNS: "common",
  initAsync: false,
  // React and React Native escape text themselves.
  interpolation: { escapeValue: false },
});

/** `t("close")` is in `common`; any other namespace is named: `t("errors:x")`. */
export type Translate = TFunction<["common", ...Namespace[]]>;

const translators = new Map<Language, Translate>();
/**
 * `t` for one language. The server uses this, because each message has its own
 * reader; the apps use `t` below or their `useT` hook.
 */
export function translator(language: Language): Translate {
  let translate = translators.get(language);
  if (!translate) {
    translate = i18n.getFixedT(language) as unknown as Translate;
    translators.set(language, translate);
  }
  return translate;
}

let current: Language = DEFAULT_LANGUAGE;
const listeners = new Set<() => void>();

/** The language the app or the web is showing. Not for the server. */
export function currentLanguage(): Language {
  return current;
}

export function setCurrentLanguage(language: Language): void {
  if (language === current) return;
  current = language;
  listeners.forEach((listener) => listener());
}

export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Text in the language on screen, for code outside React. Call it when the
 * text is needed: a constant built with it keeps the language it was built in.
 */
export const t = ((key: "language.en", options: Record<string, unknown> = {}) =>
  translator(current)(key, options)) as unknown as Translate;

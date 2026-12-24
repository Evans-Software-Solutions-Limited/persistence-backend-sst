import { type TFunction, createInstance } from "i18next";
import {
  type Catalogue,
  type EnglishText,
  NAMESPACES,
  type Namespace,
} from "./areas";
import { DEFAULT_LANGUAGE, type Language } from "./languages";
import { ensurePluralRules } from "./plurals";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: EnglishText;
  }
}

ensurePluralRules();

const i18n = createInstance();
void i18n.init({
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  // Each app adds its own: see `web`, `webCoach`, `mobile` and `server`.
  resources: {},
  ns: [...NAMESPACES],
  defaultNS: "common",
  initAsync: false,
  // React and React Native escape text themselves.
  interpolation: { escapeValue: false },
});

/** `t("close")` is in `common`; any other namespace is named: `t("errors:x")`. */
export type Translate = TFunction<["common", ...Namespace[]]>;

type Text = Readonly<Partial<Record<Namespace, Catalogue>>>;

export function addText(language: Language, text: Text): void {
  for (const [area, catalogue] of Object.entries(text))
    i18n.addResourceBundle(language, area, catalogue);
}

const unread = new Map<Language, () => Text>();
/** Text that is on the device: read the first time the language is used. */
export function readWhenUsed(language: Language, read: () => Text): void {
  unread.set(language, read);
}

const downloads = new Map<Language, Set<() => Promise<Text>>>();
/** Text to fetch: `loadLanguage` does that, before the language is shown. */
export function downloadWhenLoaded(
  language: Language,
  download: () => Promise<Text>,
): void {
  downloads.set(language, (downloads.get(language) ?? new Set()).add(download));
}

/**
 * Fetches what this page still needs in a language, parts added while it waits
 * included. Rejects when something couldn't be fetched; calling it again tries
 * only that part.
 */
export async function loadLanguage(language: Language): Promise<void> {
  for (;;) {
    const waiting = downloads.get(language);
    if (!waiting?.size) return;
    await Promise.all(
      [...waiting].map(async (download) => {
        addText(language, await download());
        waiting.delete(download);
      }),
    );
  }
}

const translators = new Map<Language, Translate>();
/**
 * `t` for one language. The server uses this, because each message has its own
 * reader; the apps use `t` below or their `useT` hook.
 */
export function translator(language: Language): Translate {
  const read = unread.get(language);
  if (read) {
    unread.delete(language);
    addText(language, read());
  }
  let translate = translators.get(language);
  if (!translate) {
    translate = i18n.getFixedT(language) as unknown as Translate;
    translators.set(language, translate);
  }
  return translate;
}

/**
 * One entry as the catalogue holds it, or nothing when it has none. For keys
 * that come from outside, such as an error code; everything else uses `t`.
 */
export function storedText(
  language: Language,
  area: Namespace,
  key: string,
): string | Catalogue | undefined {
  translator(language); // Reads the language's text if nothing has yet.
  const entries = i18n.getResourceBundle(language, area) as
    | Catalogue
    | undefined;
  return entries && Object.hasOwn(entries, key) ? entries[key] : undefined;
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

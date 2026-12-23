import {
  type Language,
  currentLanguage,
  isLanguage,
  languageOnOpen,
  offeredLanguages,
  setCurrentLanguage,
} from "@persistence/i18n";

/**
 * The language of the web on this browser (PER-246). A signed-in coach's
 * account holds the choice; this keeps the last one used, for the first paint
 * and for visitors who aren't signed in.
 */
const STORAGE_KEY = "persistence.language";

/** Only English in production until German is released; see `release.ts`. */
export function languagesOffered(): readonly Language[] {
  return offeredLanguages(
    import.meta.env.VITE_SHOW_UNRELEASED_LANGUAGES !== "1",
  );
}

function show(language: Language): void {
  setCurrentLanguage(language);
  document.documentElement.lang = language;
}

/** Before the first paint: the last language used here, or the browser's. */
export function restoreLanguage(): void {
  const offered = languagesOffered();
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the browser's own language is used instead.
  }
  show(
    languageOnOpen(
      isLanguage(stored) ? stored : null,
      navigator.languages,
      offered,
    ).use,
  );
}

/** Switches the whole page now, and remembers it for the next visit. */
export function showLanguage(language: Language): void {
  if (!languagesOffered().includes(language)) return;
  show(language);
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // As above: the switch still holds until the page closes.
  }
}

/**
 * Follows the signed-in account. Returns the language to save to it when it
 * has none yet, or null. `saved` is undefined when the server didn't say,
 * which is not the same as none: nothing changes.
 */
export function followAccountLanguage(
  saved: string | null | undefined,
): Language | null {
  const offered = languagesOffered();
  if (saved === undefined || offered.length < 2) return null;
  const { use: next, save } = languageOnOpen(
    saved,
    navigator.languages,
    offered,
  );
  if (next !== currentLanguage()) showLanguage(next);
  return save ? next : null;
}

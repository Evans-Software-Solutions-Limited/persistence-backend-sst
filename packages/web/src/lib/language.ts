import {
  DEFAULT_LANGUAGE,
  type Language,
  currentLanguage,
  isLanguage,
  languageOnOpen,
  loadLanguage,
  offeredLanguages,
  setCurrentLanguage,
} from "@persistence/i18n";
import "@persistence/i18n/web";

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

/** A page never waits longer than this for its text. */
const LONGEST_WAIT_MS = 5000;

/** Fetches a language's text. False when it couldn't be, or took too long. */
function fetched(language: Language): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), LONGEST_WAIT_MS);
    loadLanguage(language)
      .then(
        () => resolve(true),
        () => resolve(false),
      )
      .finally(() => clearTimeout(timer));
  });
}

/**
 * Before the first paint: the last language used here, or the browser's.
 * Wait for it, so nobody sees English first. It never rejects: a language that
 * can't be fetched leaves the page in English.
 */
export async function restoreLanguage(): Promise<void> {
  const offered = languagesOffered();
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the browser's own language is used instead.
  }
  const { use: language } = languageOnOpen(
    isLanguage(stored) ? stored : null,
    navigator.languages,
    offered,
  );
  show((await fetched(language)) ? language : DEFAULT_LANGUAGE);
}

/**
 * Fetches what the coach workspace adds in the language on screen. Without it
 * the whole page goes to English, not half of it.
 */
export async function loadCoachLanguage(): Promise<void> {
  if (!(await fetched(currentLanguage()))) show(DEFAULT_LANGUAGE);
}

let asked = 0;
let coming: Language | null = null;
/**
 * The language being fetched to replace the one on screen, or null. Compare
 * with this as well as `currentLanguage()` before deciding there is nothing to
 * change: otherwise it arrives later and takes over the page.
 */
export function languageOnItsWay(): Language | null {
  return coming;
}

/**
 * Switches the whole page once the language's text is here, and remembers it
 * for the next visit. False, with nothing changed, when it couldn't be
 * fetched. When another language is asked for meanwhile, that one wins.
 */
export async function showLanguage(language: Language): Promise<boolean> {
  if (!languagesOffered().includes(language)) return false;
  const turn = ++asked;
  coming = language;
  const ready = await fetched(language);
  if (turn === asked) coming = null;
  if (!ready) return false;
  if (turn !== asked) return true;
  show(language);
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // As above: the switch still holds until the page closes.
  }
  return true;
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
  if (next !== (coming ?? currentLanguage())) void showLanguage(next);
  return save ? next : null;
}

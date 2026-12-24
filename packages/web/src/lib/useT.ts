import {
  type Language,
  type Translate,
  currentLanguage,
  onLanguageChange,
  translator,
} from "@persistence/i18n";
import { useSyncExternalStore } from "react";

/** The language on screen. Re-renders when it changes. */
export function useLanguage(): Language {
  return useSyncExternalStore(onLanguageChange, currentLanguage);
}

/**
 * Text in the language on screen (PER-246): `t("close")` from `common`, or
 * `t("webCoach:menu.billing")`. Outside React, use `t` from
 * `@persistence/i18n` when the text is needed.
 */
export function useT(): Translate {
  return translator(useLanguage());
}

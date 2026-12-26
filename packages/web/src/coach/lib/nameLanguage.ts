import type { QueryClient } from "@tanstack/react-query";
import { currentLanguage, onLanguageChange } from "@persistence/i18n";

/**
 * An API path whose answer has exercise names, asking for them in the language
 * on screen (PER-246). Unchanged in English, which is what the server sends
 * when no language is asked for.
 */
export function withLang(path: string): string {
  const language = currentLanguage();
  if (language === "en") return path;
  return `${path}${path.includes("?") ? "&" : "?"}lang=${language}`;
}

/** The reads whose answers show exercise names, by the start of their key. */
export const NAMED_READS = [
  ["coach", "library-workouts"],
  ["coach", "library-workout"],
  ["coach", "exercises"],
  ["coach", "exercise"],
  ["coach", "training-week"],
  ["coach", "client-workouts"],
  ["coach", "client-workout"],
  ["coach", "client-session"],
  ["coach", "coach-changes"],
  ["coach", "client-detail"],
  ["coach", "training-review"],
  ["coach", "notifications", "feed"],
  ["coach", "you", "practice"],
  ["coach", "you", "week"],
] as const;

/**
 * Reads those answers again when the language changes: the ones on screen at
 * once, the rest when they are next shown. What is on screen stays until the
 * new answer is here, and one still on its way in the old language is dropped.
 */
export function refreshNamesOnLanguageChange(
  queryClient: QueryClient,
): () => void {
  return onLanguageChange(() => {
    for (const queryKey of NAMED_READS)
      void queryClient
        .cancelQueries({ queryKey })
        .then(() => queryClient.invalidateQueries({ queryKey }));
  });
}

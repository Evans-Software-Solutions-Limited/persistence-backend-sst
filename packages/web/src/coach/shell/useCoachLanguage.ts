import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { type Language, currentLanguage, t } from "@persistence/i18n";
import { followAccountLanguage, showLanguage } from "@/lib/language";
import type { CoachProfile } from "../api/types";
import { coachKeys } from "../hooks/coachQueries";
import { useYouApi } from "../you/api";

/**
 * The signed-in coach's language: shows the account's, saves the browser's to
 * an account that has none yet, and makes the menu's choices (PER-246).
 *
 * Once a language is picked in the menu, the browser's never changes the page
 * or the cached profile again in this visit. Saves reach the server one at a
 * time, so the last choice is the one it keeps. When a choice can't be saved,
 * the page and the cache go back to what the account holds.
 */
export function useCoachLanguage(profile: CoachProfile | undefined): {
  choose: (language: Language) => Promise<void>;
  error: string | null;
} {
  const api = useYouApi();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  /** What the account holds, as far as is known here; null for none. */
  const account = useRef<Language | null>(null);
  const saves = useRef<Promise<unknown>>(Promise.resolve());
  const browserSaved = useRef(false);
  const picked = useRef(false);
  /** The choice being made, and what the page showed before it. */
  const choosing = useRef<{ language: Language; before: Language } | null>(
    null,
  );

  const save = useCallback(
    (language: Language, wanted: () => boolean = () => true) => {
      const saving = saves.current.then(async () => {
        if (!wanted()) return;
        await api.updateProfile({ language });
        account.current = language;
      });
      saves.current = saving.catch(() => {});
      return saving;
    },
    [api],
  );
  const cache = useCallback(
    (language: Language) =>
      queryClient.setQueryData<CoachProfile>(coachKeys.profile, (old) =>
        old ? { ...old, language } : old,
      ),
    [queryClient],
  );

  const saved = profile?.language;
  useEffect(() => {
    if (saved) account.current = saved;
    // A choice being made settles the page itself, and after one the browser's
    // language no longer counts.
    if (choosing.current || (picked.current && !saved)) return;
    const language = followAccountLanguage(saved);
    if (!language || browserSaved.current) return;
    browserSaved.current = true;
    save(language)
      .then(() => {
        if (!picked.current) cache(language);
      })
      // Still unset, so the next visit tries again.
      .catch(() => {});
  }, [cache, save, saved]);

  const choose = useCallback(
    async (language: Language) => {
      const showing = currentLanguage();
      if (language === (choosing.current?.language ?? showing)) return;
      const mine = { language, before: choosing.current?.before ?? showing };
      const latest = () => choosing.current === mine;
      choosing.current = mine;
      picked.current = true;
      setError(null);

      const shown = await showLanguage(language);
      const done = await save(language, () => shown && latest()).then(
        () => shown,
        () => false,
      );
      if (!latest()) return;
      if (!done) await showLanguage(account.current ?? mine.before);
      // A read that began before the save would bring the old language back.
      await queryClient.cancelQueries({ queryKey: coachKeys.profile });
      if (!latest()) return;
      choosing.current = null;
      if (account.current) cache(account.current);
      if (!done) setError(t("webCoach:menu.saveFailed"));
    },
    [cache, queryClient, save],
  );

  return { choose, error };
}

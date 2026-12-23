import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { followAccountLanguage } from "@/lib/language";
import type { CoachProfile } from "../api/types";
import { coachKeys } from "../hooks/coachQueries";
import { useYouApi } from "../you/api";

/**
 * Shows the signed-in coach's language, and saves the browser's to an account
 * that has none yet (PER-246).
 */
export function useCoachLanguage(profile: CoachProfile | undefined): void {
  const api = useYouApi();
  const queryClient = useQueryClient();
  const saved = profile?.language;
  useEffect(() => {
    const language = followAccountLanguage(saved);
    if (!language) return;
    api
      .updateProfile({ language })
      .then(() =>
        queryClient.setQueryData<CoachProfile>(coachKeys.profile, (old) =>
          // A choice made in the menu meanwhile wins.
          old && old.language === null ? { ...old, language } : old,
        ),
      )
      // Still unset, so the next visit tries again.
      .catch(() => {});
  }, [api, queryClient, saved]);
}

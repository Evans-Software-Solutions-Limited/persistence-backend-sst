import { t } from "@persistence/i18n";
import { useEffect } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { SetupSection } from "../api/types";
import { sectionTitle } from "../lib/setup";
import { useLanguage } from "@/lib/useT";

/**
 * PER-209: leaving the set-up step by a link that skips its own save (the
 * rail, the browser's Back) saves unsaved sections in the background. When
 * one of those saves fails, the set-up page is gone, so the failure is kept
 * here and the next set-up or invited-client page for that profile says so.
 */
export const saveFailureKey = (profileId: string) =>
  ["coach", "setup-save-failed", profileId] as const;

export function recordSaveFailure(
  queryClient: QueryClient,
  profileId: string,
  sections: SetupSection[],
) {
  if (sections.length === 0) return;
  const key = saveFailureKey(profileId);
  const before = queryClient.getQueryData<SetupSection[]>(key) ?? [];
  queryClient.setQueryData(key, [
    ...before,
    ...sections.filter((s) => !before.includes(s)),
  ]);
}

export function saveFailureMessage(sections: readonly SetupSection[]): string {
  const names = sections.map(sectionTitle);
  const list =
    names.length > 1
      ? t("webCoach:setup.listAnd", {
          first: names.slice(0, -1).join(", "),
          last: names[names.length - 1],
        })
      : names[0];
  return t("webCoach:setup.saveFailed", { count: names.length, list });
}

/** The message for a failed background save of this profile, if any. */
export function useSaveFailureNotice(profileId: string): string | null {
  useLanguage(); // The notice is rewritten when the language changes.
  const queryClient = useQueryClient();
  const failed = useQuery<SetupSection[]>({
    queryKey: saveFailureKey(profileId),
    queryFn: () => [],
    enabled: false,
  }).data;
  // Cleared when the coach leaves this page, so it shows for one visit. A
  // save that fails after that (this page's own background save) is
  // recorded later and shows on the next page.
  useEffect(
    () => () => {
      queryClient.setQueryData(saveFailureKey(profileId), []);
    },
    [queryClient, profileId],
  );
  return failed && failed.length > 0 ? saveFailureMessage(failed) : null;
}

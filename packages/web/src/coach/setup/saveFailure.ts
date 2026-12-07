import { useEffect } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { SetupSection } from "../api/types";
import { SECTION_TITLE } from "../lib/setup";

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
  const names = sections.map((s) => SECTION_TITLE[s]);
  const list =
    names.length > 1
      ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
      : names[0];
  return `Your changes to ${list} didn't save when you left set-up. Open ${names.length > 1 ? "them" : "it"} to make the changes again.`;
}

/** The message for a failed background save of this profile, if any. */
export function useSaveFailureNotice(profileId: string): string | null {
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

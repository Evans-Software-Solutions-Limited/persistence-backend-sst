import { useEffect } from "react";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { followAccountLanguage, pickedLanguage } from "@/application/language";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useProfilePage } from "./useProfilePage";

/**
 * Shows the signed-in account's language, and saves the phone's to an account
 * that has none yet (PER-246). Mounted once, at the root.
 */
export function useAccountLanguage(): void {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const { payload } = useProfilePage();
  const userId = session?.userId ?? null;
  const profile = payload?.profile;
  // Just after an account switch the page can still be the last person's.
  const saved = profile?.id === userId ? profile?.language : undefined;

  useEffect(() => {
    if (!userId) return;
    const language = followAccountLanguage(saved, pickedLanguage(userId));
    if (language) updateProfileCommand({ storage, userId }, { language });
  }, [saved, storage, userId]);
}

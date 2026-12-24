import { type Language, currentLanguage } from "@persistence/i18n";

import { getApiBaseUrl } from "@/adapters/api";
import { preferenceGivenUp } from "@/application/commands/profile-preference-queue";
import { processSyncQueue } from "@/application/commands/sync.command";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import {
  languagesOffered,
  rememberPick,
  showLanguage,
} from "@/application/language";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/**
 * Picks the app's language (PER-246): shows it at once, and saves it to the
 * account, offline too. Returns whether the language on screen changed.
 */
export function useLanguageChoice(
  onSent?: () => unknown,
): (next: Language) => boolean {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId;

  const save = (next: Language) => {
    // Nothing is saved while there is only one language to choose.
    if (!userId || languagesOffered().length < 2) return;
    rememberPick(userId, next);
    updateProfileCommand({ storage, userId }, { language: next });
    void processSyncQueue(storage, auth, getApiBaseUrl())
      .then(() => onSent?.())
      .catch(() => {});
  };

  return (next) => {
    if (next === currentLanguage()) {
      // Still a choice when the account isn't known to hold it: its own
      // language could arrive later and replace this one. An older server
      // doesn't say (undefined), and then nothing arrives.
      const page = userId ? storage.getCachedProfilePage(userId) : null;
      const held = page ? page.payload.profile.language : null;
      // So is one the app has stopped trying to send.
      const givenUp =
        !!userId && preferenceGivenUp(storage, userId, "language", next);
      if ((held !== undefined && held !== next) || givenUp) save(next);
      return false;
    }
    showLanguage(next);
    save(next);
    return true;
  };
}

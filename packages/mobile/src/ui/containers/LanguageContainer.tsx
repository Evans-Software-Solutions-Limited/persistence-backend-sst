import type { Language } from "@persistence/i18n";
import { useRouter } from "expo-router";
import { useState } from "react";

import { preferenceGivenUp } from "@/application/commands/profile-preference-queue";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { languagesOffered, showLanguage } from "@/application/language";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLanguage } from "@/ui/hooks/useT";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import { LanguagePresenter } from "@/ui/presenters/LanguagePresenter";
import { t } from "@persistence/i18n";

/** The Language setting (PER-246, canvas L1–L4). Works offline. */
export function LanguageContainer() {
  const router = useRouter();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const language = useLanguage();
  const online = useOnlineStatus();
  const [switched, setSwitched] = useState(false);
  const [toast, showToast] = useTogetherToast();

  const onChoose = (next: Language) => {
    const userId = session?.userId;
    const save = () => {
      // Nothing is saved while there is only one language to choose.
      if (userId && languagesOffered().length > 1)
        updateProfileCommand({ storage, userId }, { language: next });
    };
    if (next === language) {
      // Still a choice when the account isn't known to hold it: its own
      // language could arrive later and replace this one. An older server
      // doesn't say (undefined), and then nothing arrives.
      const page = userId ? storage.getCachedProfilePage(userId) : null;
      const held = page ? page.payload.profile.language : null;
      // So is one the app has stopped trying to send.
      const givenUp =
        !!userId && preferenceGivenUp(storage, userId, "language", next);
      if ((held !== undefined && held !== next) || givenUp) save();
      return;
    }
    showLanguage(next);
    save();
    setSwitched(true);
    showToast(t("account:language.switched"));
  };

  return (
    <LanguagePresenter
      languages={languagesOffered()}
      selected={language}
      onChoose={onChoose}
      switched={switched}
      offline={!online}
      toast={toast}
      onBack={() => router.back()}
    />
  );
}

import type { Language } from "@persistence/i18n";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";

import { getApiBaseUrl } from "@/adapters/api";
import { preferenceGivenUp } from "@/application/commands/profile-preference-queue";
import { processSyncQueue } from "@/application/commands/sync.command";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { languagesOffered, showLanguage } from "@/application/language";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLanguage } from "@/ui/hooks/useT";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import { ownAgreements } from "@/domain/services/translationConsent.service";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import { useTranslationAgreement } from "@/ui/hooks/useTranslationAgreement";
import { useTranslationConsents } from "@/ui/hooks/useTranslationConsents";
import { LanguagePresenter } from "@/ui/presenters/LanguagePresenter";
import { CoachTranslationRows } from "@/ui/presenters/translation/CoachTranslationRows";
import { TranslationConsentSheet } from "@/ui/presenters/translation/TranslationConsentSheet";
import { TurnOffTranslationSheet } from "@/ui/presenters/translation/TurnOffTranslationSheet";
import { t } from "@persistence/i18n";

/** The Language setting (PER-246, canvas L1–L4). Works offline. */
export function LanguageContainer() {
  const router = useRouter();
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const language = useLanguage();
  const online = useOnlineStatus();
  const [switched, setSwitched] = useState(false);
  const [toast, showToast] = useTogetherToast();

  // PER-246 (H7, H8). Nothing here while translation is switched off.
  const consents = useTranslationConsents();
  const refreshConsents = consents.refresh;
  useRefreshOnFocus(
    useCallback(() => {
      void refreshConsents({ silent: true });
    }, [refreshConsents]),
  );

  const onChoose = (next: Language) => {
    const userId = session?.userId;
    const save = () => {
      // Nothing is saved while there is only one language to choose.
      if (!userId || languagesOffered().length < 2) return;
      updateProfileCommand({ storage, userId }, { language: next });
      // Which coaches use another language depends on this one.
      void processSyncQueue(storage, auth, getApiBaseUrl())
        .then(() => refreshConsents({ silent: true, waitForInFlight: true }))
        .catch(() => {});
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

  const agreement = useTranslationAgreement("language");
  const [turningOff, setTurningOff] = useState<TranslationConsent | null>(null);
  const [askingOff, setAskingOff] = useState(false);
  const agreements = ownAgreements(consents.data);

  return (
    <>
      <LanguagePresenter
        languages={languagesOffered()}
        selected={language}
        onChoose={onChoose}
        switched={switched}
        offline={!online}
        toast={toast}
        onBack={() => router.back()}
      >
        {agreements.length > 0 ? (
          <CoachTranslationRows
            agreements={agreements}
            onTurnOn={agreement.open}
            onTurnOff={(consent) => {
              setTurningOff(consent);
              setAskingOff(true);
            }}
          />
        ) : null}
      </LanguagePresenter>
      <TranslationConsentSheet {...agreement.sheet} />
      <TurnOffTranslationSheet
        visible={askingOff}
        onClose={() => setAskingOff(false)}
        onTurnOff={() => {
          setAskingOff(false);
          if (turningOff) agreement.turnOff(turningOff);
        }}
      />
    </>
  );
}

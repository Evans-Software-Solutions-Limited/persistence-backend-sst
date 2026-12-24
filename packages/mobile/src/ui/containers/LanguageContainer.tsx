import type { Language } from "@persistence/i18n";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";

import { languagesOffered } from "@/application/language";
import { useLanguageChoice } from "@/ui/hooks/useLanguageChoice";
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

  const chooseLanguage = useLanguageChoice(
    // Which coaches use another language depends on this one.
    () => refreshConsents({ silent: true, waitForInFlight: true }),
  );
  const onChoose = (next: Language) => {
    if (!chooseLanguage(next)) return;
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

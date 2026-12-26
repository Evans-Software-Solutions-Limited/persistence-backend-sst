import { Text } from "@tamagui/core";

import type { TranslationAgreement } from "@/ui/hooks/useTranslationAgreement";
import { useT } from "@/ui/hooks/useT";
import { ConsentSheet } from "../ConsentSheet";

/**
 * A client agreeing to have what they and their coach write to each other
 * translated, health details included (PER-246, canvas H2, H3, H10 and H11;
 * wording signed off by Brad on 24 Dec 2026). New wording needs a new
 * `TRANSLATION_CONSENT_VERSION`, which asks everyone again.
 */
export function TranslationConsentSheet(p: TranslationAgreement["sheet"]) {
  const t = useT();
  return (
    <ConsentSheet
      {...p}
      eyebrow={t("account:translationConsent.sheet.eyebrow")}
      title={t("account:translationConsent.sheet.title")}
      agree={t("account:translationConsent.sheet.agree")}
      confirmLabel={t("account:translationConsent.prompt.turnOn")}
      dismissLabel={t("account:translationConsent.prompt.notNow")}
      testIDPrefix="translation"
    >
      <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
        {t("account:translationConsent.sheet.what")}
      </Text>
      <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text">
        {t("account:translationConsent.sheet.health")}
      </Text>
      <Text fontFamily="$body" fontSize={13} lineHeight={19} color="$text3">
        {t("account:translationConsent.sheet.without")}
      </Text>
    </ConsentSheet>
  );
}

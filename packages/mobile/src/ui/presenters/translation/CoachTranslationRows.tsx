import { Text, View } from "@tamagui/core";
import { t as translate } from "@persistence/i18n";

import type { TranslationConsent } from "@/domain/models/translationConsent";
import { photoDateLabel } from "@/domain/services/progressPhotos.service";
import { calledBy } from "@/domain/services/translationConsent.service";
import { TogetherSwitch } from "@/ui/presenters/TogetherSwitch";
import { useT } from "@/ui/hooks/useT";
import { localDayISO } from "@/shared/utils/date";

/** "24 Dec 2026", on this phone's day. */
const dayOf = (iso: string) => photoDateLabel(localDayISO(new Date(iso)), true);

const describe = (c: TranslationConsent) =>
  c.state === "on" && c.since
    ? translate("account:translationConsent.page.whatOn", {
        date: dayOf(c.since),
      })
    : translate("account:translationConsent.page.what");

/**
 * H7 (PER-246): on the Language page, a client's switch for translation with
 * their coach. Someone with several coaches gets one for each, by name.
 */
export function CoachTranslationRows(p: {
  agreements: readonly TranslationConsent[];
  /** Opens the agreement: the switch alone never turns it on. */
  onTurnOn(consent: TranslationConsent): void;
  onTurnOff(consent: TranslationConsent): void;
}) {
  const t = useT();
  const title = t("account:translationConsent.page.title");
  const row = t("account:translationConsent.page.row");
  return (
    <View gap={12} marginTop={18} testID="language-coach-translation">
      {p.agreements.map((c) => {
        const heading =
          p.agreements.length > 1
            ? t("account:translationConsent.page.titleNamed", {
                name: calledBy(c, t("train:trainHub.yourCoachMid")),
              })
            : title;
        return (
          <View key={c.relationshipId}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={18}
              lineHeight={22}
              letterSpacing={-0.3}
              color="$text"
              accessibilityRole="header"
            >
              {heading}
            </Text>
            <View
              flexDirection="row"
              alignItems="flex-start"
              gap={12}
              paddingVertical={12}
              minHeight={52}
            >
              <View flex={1} gap={4}>
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={14}
                  lineHeight={18}
                  color="$text"
                >
                  {row}
                </Text>
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  lineHeight={17}
                  color="$text2"
                >
                  {describe(c)}
                </Text>
              </View>
              <TogetherSwitch
                value={c.state === "on"}
                onValueChange={(on) => (on ? p.onTurnOn(c) : p.onTurnOff(c))}
                accessibilityLabel={
                  p.agreements.length > 1 ? `${heading}: ${row}` : row
                }
                testID={`language-translate-${c.relationshipId}`}
              />
            </View>
          </View>
        );
      })}
      <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
        {t("account:translationConsent.page.note")}
      </Text>
    </View>
  );
}

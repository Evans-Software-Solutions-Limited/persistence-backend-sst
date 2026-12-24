import { useRef } from "react";
import { Text, View } from "@tamagui/core";
import type { PartnerRequestSheetState } from "@/state/partner-requests";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { useSheetDismiss } from "@/ui/hooks/useSheetDismiss";
import { TogetherAthleteAvatar } from "../TogetherAthleteAvatar";
import { TogetherBtn } from "../TogetherBtn";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { GhostBtn, Lead, Notice } from "./onePhoneKit";
import { useT } from "@/ui/hooks/useT";

/** Canvas P0: someone just scanned my QR. */
export function PartnerRequestSheet(p: PartnerRequestSheetState) {
  const t = useT();
  // Keeps its words while the sheet slides away.
  const last = useRef(p.offer);
  if (p.offer) last.current = p.offer;
  const person = last.current;
  // A workout starting hides it too: that isn't "Not now".
  const dismissed = useSheetDismiss(!!p.offer, p.onNotNow);
  return (
    <BottomSheet
      visible={!!p.offer}
      onClose={dismissed}
      height="content"
      contentPadding={{ top: 4, bottom: 28 }}
      testID="partner-request-sheet"
    >
      {person && (
        <View gap={14}>
          <View flexDirection="row" alignItems="center" gap={12}>
            <TogetherAthleteAvatar
              name={person.name}
              avatarUrl={person.avatarUrl}
              size={52}
            />
            <View flex={1} gap={2}>
              {person.justNow && (
                <TogetherEyebrow>
                  {t("together:partners.ask.now")}
                </TogetherEyebrow>
              )}
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={18}
                lineHeight={23}
                color="$text"
                accessibilityRole="header"
              >
                {t("together:partners.ask.title", { name: person.name })}
              </Text>
            </View>
          </View>
          <Lead>{t("together:partners.ask.about")}</Lead>
          {p.failed && <Notice>{t("together:partners.ask.failed")}</Notice>}
          <View gap={6}>
            <TogetherBtn onPress={p.onAccept} disabled={p.busy}>
              {t("together:partners.accept")}
            </TogetherBtn>
            <GhostBtn onPress={p.onNotNow} disabled={p.busy}>
              {t("together:notNow")}
            </GhostBtn>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

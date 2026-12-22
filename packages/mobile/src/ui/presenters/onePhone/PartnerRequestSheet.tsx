import { useRef } from "react";
import { Text, View } from "@tamagui/core";
import type { PartnerRequestOffer } from "@/ui/hooks/usePartnerRequestOffer";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { useSheetDismiss } from "@/ui/hooks/useSheetDismiss";
import { TogetherAthleteAvatar } from "../TogetherAthleteAvatar";
import { TogetherBtn } from "../TogetherBtn";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { GhostBtn, Lead, Notice } from "./onePhoneKit";

/** Canvas P0: someone just scanned my QR. */
export function PartnerRequestSheet(p: {
  offer: PartnerRequestOffer | null;
  busy: boolean;
  failed: boolean;
  onAccept(): void;
  onNotNow(): void;
}) {
  // Keeps its words while the sheet slides away.
  const last = useRef(p.offer);
  if (p.offer) last.current = p.offer;
  const person = last.current;
  // Leaving the Together screens hides it too: that isn't "Not now".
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
              {person.justNow && <TogetherEyebrow>Just now</TogetherEyebrow>}
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={18}
                lineHeight={23}
                color="$text"
                accessibilityRole="header"
              >
                {`${person.name} wants to be your training partner`}
              </Text>
            </View>
          </View>
          <Lead>
            Training partners can invite you to sessions and log workouts with
            you on one phone. You choose what you share.
          </Lead>
          {p.failed && (
            <Notice>
              Could not accept. Check your connection and try again.
            </Notice>
          )}
          <View gap={6}>
            <TogetherBtn onPress={p.onAccept} disabled={p.busy}>
              Accept
            </TogetherBtn>
            <GhostBtn onPress={p.onNotNow} disabled={p.busy}>
              Not now
            </GhostBtn>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

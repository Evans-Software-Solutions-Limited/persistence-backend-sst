import { Platform } from "react-native";
import { Text, View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  TogetherAthleteAvatar,
  useTogetherToneColours,
  type TogetherAvatarTone,
} from "../TogetherAthleteAvatar";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { Footer, GhostBtn, SolidBtn } from "./onePhoneKit";
import { useT } from "@/ui/hooks/useT";

/** Canvas A10: pass the phone, one step per partner. */
export function HandOverPresenter(p: {
  name: string;
  first: string;
  avatarUrl: string | null;
  tone: TogetherAvatarTone;
  index: number;
  total: number;
  busy?: boolean;
  onReady(): void;
  onSkip(): void;
}) {
  const t = useT();
  const tones = useTogetherToneColours();
  return (
    <ScreenShell
      template="pushed"
      topInset={Platform.OS === "android"}
      testID="one-phone-hand-over"
    >
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        gap={14}
        paddingHorizontal={32}
      >
        <TogetherAthleteAvatar
          name={p.name}
          avatarUrl={p.avatarUrl}
          tone={p.tone}
          size={96}
        />
        <View marginTop={8}>
          <TogetherEyebrow>
            {t("together:onePhone.rate.step", {
              number: p.index,
              total: p.total,
            })}
          </TogetherEyebrow>
        </View>
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={34}
          lineHeight={40}
          letterSpacing={-1}
          color="$text"
          textAlign="center"
          accessibilityRole="header"
        >
          {t("together:onePhone.rate.pass", { name: p.first })}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={21}
          color="$text2"
          textAlign="center"
        >
          {t("together:onePhone.rate.about", { name: p.first })}
        </Text>
      </View>
      <Footer>
        <SolidBtn
          fill={tones.fill[p.tone]}
          rim={tones.rim[p.tone]}
          onPress={p.onReady}
          disabled={p.busy}
          testID="one-phone-hand-over-ready"
        >
          {t("together:onePhone.rate.ready", { name: p.first })}
        </SolidBtn>
        <GhostBtn
          onPress={p.onSkip}
          disabled={p.busy}
          testID="one-phone-hand-over-skip"
        >
          {t("together:onePhone.rate.skip", { name: p.first })}
        </GhostBtn>
      </Footer>
    </ScreenShell>
  );
}

/** Canvas A11: whose rating this is, and that it isn't final. */
export function RatingBadge(p: {
  name: string;
  first: string;
  avatarUrl: string | null;
  tone: TogetherAvatarTone;
}) {
  const t = useT();
  const { edge, wash } = usePalette();
  // Only partners get this badge, and a partner always has a colour.
  const accent = p.tone === "neutral" ? "primary" : p.tone;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      alignSelf="center"
      gap={8}
      paddingVertical={6}
      paddingLeft={6}
      paddingRight={12}
      marginBottom={20}
      borderRadius={999}
      borderWidth={1}
      style={{
        borderColor: edge(accent, 0.35),
        backgroundColor: wash(accent, 0.08),
      }}
    >
      <TogetherAthleteAvatar
        name={p.name}
        avatarUrl={p.avatarUrl}
        tone={p.tone}
        size={22}
      />
      <Text fontFamily="$body" fontSize={12} lineHeight={16} color="$text2">
        {t("together:onePhone.rate.canChange", { name: p.first })}
      </Text>
    </View>
  );
}

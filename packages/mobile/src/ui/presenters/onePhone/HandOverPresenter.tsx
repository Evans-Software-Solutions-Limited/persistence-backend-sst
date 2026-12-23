import { Platform } from "react-native";
import { Text, View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { tint } from "@/ui/theme/tint";
import {
  TogetherAthleteAvatar,
  togetherToneColor,
  type TogetherAvatarTone,
} from "../TogetherAthleteAvatar";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { Footer, GhostBtn, SolidBtn } from "./onePhoneKit";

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
          <TogetherEyebrow>{`Partner ${p.index} of ${p.total}`}</TogetherEyebrow>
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
          {`Pass the phone to ${p.first}`}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={21}
          color="$text2"
          textAlign="center"
        >
          {`${p.first} rates their own effort. Their sets go to ${p.first} to check and save, so nothing lands in their history until they say so.`}
        </Text>
      </View>
      <Footer>
        <SolidBtn
          hex={togetherToneColor(p.tone)}
          onPress={p.onReady}
          disabled={p.busy}
          testID="one-phone-hand-over-ready"
        >
          {`I’m ${p.first}, rate my workout`}
        </SolidBtn>
        <GhostBtn
          onPress={p.onSkip}
          disabled={p.busy}
          testID="one-phone-hand-over-skip"
        >
          {`Skip ${p.first}’s rating`}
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
        borderColor: tint(togetherToneColor(p.tone), 0.35),
        backgroundColor: tint(togetherToneColor(p.tone), 0.08),
      }}
    >
      <TogetherAthleteAvatar
        name={p.name}
        avatarUrl={p.avatarUrl}
        tone={p.tone}
        size={22}
      />
      <Text fontFamily="$body" fontSize={12} lineHeight={16} color="$text2">
        {`${p.first} can change this before saving`}
      </Text>
    </View>
  );
}

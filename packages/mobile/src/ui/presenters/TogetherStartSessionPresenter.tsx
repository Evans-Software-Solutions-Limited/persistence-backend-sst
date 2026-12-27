import { ScreenShell } from "@/ui/components/ScreenShell";
import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TogetherBtn } from "./TogetherBtn";
import { TogetherAudienceOptions } from "./TogetherAudienceOptions";
import {
  TogetherConnectionChoice,
  type OnePhoneChoice,
  type TogetherConnection,
} from "./TogetherConnectionChoice";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { TogetherPill } from "./TogetherPill";
import { onePhoneLine } from "./TogetherStartSheet";
import type { TogetherLobbyAudience } from "@/domain/ports/togetherLobby.port";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/** What an Online start means, said once where the choices used to be. */
export const togetherOnlineStartLine = () => t("together:start.onlineLine");

/** Canvas row 1c "Start a shared session": workout, how you connect and who can join, asked once. */
export function TogetherStartSessionPresenter(p: {
  workoutName: string;
  workoutMeta: string;
  onChangeWorkout(): void;
  /**
   * How you connect and Who can join. Omitted while Nearby is off
   * (TOGETHER_NEARBY_ENABLED): the session is Online, Training partners join
   * straight in and anyone else joins with the code, so there is no choice.
   */
  choices?: {
    connection: TogetherConnection;
    onConnectionChange(value: TogetherConnection): void;
    onlineAvailable: boolean;
    audience: TogetherLobbyAudience;
    onAudienceChange(value: TogetherLobbyAudience): void;
    nearbyAvailable?: boolean;
    /** Log for partners on this phone instead (PER-254). */
    onePhone?: OnePhoneChoice;
  };
  busy?: boolean;
  notice?: string;
  onStart(): void;
  onBack(): void;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const onePhone = !!p.choices?.onePhone?.selected;
  const nearby = p.choices?.nearbyAvailable !== false;
  return (
    <ScreenShell
      template="pushed"
      title={t("together:title")}
      onBack={p.onBack}
      testID="together-start-session"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          gap: 14,
        }}
      >
        <View
          accessibilityLabel={t("together:start.workoutLabel", {
            name: p.workoutName,
          })}
        >
          <View
            flexDirection="row"
            alignItems="center"
            gap={12}
            padding={14}
            borderRadius={14}
            borderWidth={1}
            borderColor="$border"
            backgroundColor="$surface"
          >
            <View flex={1} gap={2}>
              <TogetherEyebrow>{t("together:workout")}</TogetherEyebrow>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={16}
                lineHeight={18}
                color="$text"
              >
                {p.workoutName}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
              >
                {p.workoutMeta}
              </Text>
            </View>
            <TogetherPill
              onPress={p.onChangeWorkout}
              accessibilityLabel={t("together:start.changeWorkout")}
            >
              {t("together:change")}
            </TogetherPill>
          </View>
        </View>
        {p.choices ? (
          <>
            <TogetherEyebrow>{t("together:connect.title")}</TogetherEyebrow>
            <TogetherConnectionChoice
              value={p.choices.connection}
              onChange={p.choices.onConnectionChange}
              onlineAvailable={p.choices.onlineAvailable}
              nearbyAvailable={nearby}
              onePhone={p.choices.onePhone}
            />
            {onePhone ? null : nearby ? (
              <>
                <TogetherEyebrow>
                  {t("together:audience.title")}
                </TogetherEyebrow>
                <TogetherAudienceOptions
                  audience={p.choices.audience}
                  online={p.choices.connection === "online"}
                  onAudienceChange={p.choices.onAudienceChange}
                />
              </>
            ) : (
              <Text
                fontFamily="$body"
                fontSize={13}
                lineHeight={19}
                color="$text2"
              >
                {togetherOnlineStartLine()}
              </Text>
            )}
          </>
        ) : (
          <Text fontFamily="$body" fontSize={13} lineHeight={19} color="$text2">
            {togetherOnlineStartLine()}
          </Text>
        )}
        {!!p.notice && (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$warningText"
            accessibilityRole="alert"
          >
            {p.notice}
          </Text>
        )}
      </ScrollView>
      <View
        paddingHorizontal={20}
        paddingTop={12}
        paddingBottom={Math.max(insets.bottom, 30)}
        gap={10}
        backgroundColor="$bg"
      >
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          textAlign="center"
        >
          {onePhone
            ? onePhoneLine()
            : t("together:start.startsNow", { name: p.workoutName })}
        </Text>
        <TogetherBtn disabled={p.busy} onPress={p.onStart}>
          {onePhone
            ? t("together:start.partners")
            : t("together:start.together")}
        </TogetherBtn>
      </View>
    </ScreenShell>
  );
}

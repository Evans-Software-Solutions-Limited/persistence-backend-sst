import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation";
import { TogetherBtn } from "./TogetherBtn";
import { IconWifiOff, IconX, iconDefaults } from "@/ui/components/icons";
import { TogetherAudienceSegment } from "./TogetherAudienceSegment";
import {
  TogetherConnectionChoice,
  type OnePhoneChoice,
  type TogetherConnection,
} from "./TogetherConnectionChoice";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { TogetherPill } from "./TogetherPill";
import type { TogetherLobbyAudience } from "@/domain/ports/togetherLobby.port";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/** Said under the choice while One phone is picked (canvas A1). */
export const onePhoneLine = () => t("together:start.onePhoneLine");

/** Canvas row 1b: one sheet with how you connect and who can join, preset from Together settings. */
export function TogetherStartSheet(p: {
  visible: boolean;
  onClose(): void;
  connection: TogetherConnection;
  onConnectionChange(value: TogetherConnection): void;
  onlineAvailable: boolean;
  audience: TogetherLobbyAudience;
  onAudienceChange(value: TogetherLobbyAudience): void;
  /** The last Nearby start failed because the radio is off (host advertising refused). */
  wifiOff?: boolean;
  onOpenSettings?(): void;
  onRetry?(): void;
  onStart(): void;
  busy?: boolean;
  notice?: string;
  /** Opened over Pick a workout (PER-254, canvas A1), for the workout just picked. */
  picked?: {
    workoutName: string;
    nearbyAvailable: boolean;
    onePhone: OnePhoneChoice;
    onChoosePartners(): void;
  };
}) {
  const { color } = usePalette();
  const t = useT();
  const online = p.connection === "online";
  const onePhone = !!p.picked?.onePhone.selected;
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      height={p.picked ? "content" : p.wifiOff ? 66 : 59}
      contentPadding={{ top: 4, bottom: 28 }}
      testID="together-start-sheet"
    >
      <View gap={14}>
        <View flexDirection="row" alignItems="flex-start" gap={12}>
          <View flex={1} gap={4}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={22}
              lineHeight={28}
              letterSpacing={-0.5}
              color="$text"
            >
              {t("together:title")}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {p.picked
                ? t("together:start.pickedFor", {
                    workout: p.picked.workoutName,
                  })
                : t("together:start.picked")}
            </Text>
          </View>
          <TogetherPill
            onPress={p.onClose}
            accessibilityLabel={t("close")}
            icon={<IconX {...iconDefaults({ size: 16 })} />}
          />
        </View>
        <TogetherEyebrow>{t("together:connect.title")}</TogetherEyebrow>
        <TogetherConnectionChoice
          value={p.connection}
          onChange={p.onConnectionChange}
          onlineAvailable={p.onlineAvailable}
          nearbyAvailable={p.picked?.nearbyAvailable}
          onePhone={p.picked?.onePhone}
        />
        {onePhone ? (
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {onePhoneLine()}
          </Text>
        ) : (
          p.picked?.nearbyAvailable !== false && (
            <>
              <TogetherEyebrow>{t("together:audience.title")}</TogetherEyebrow>
              <TogetherAudienceSegment
                value={p.audience}
                online={online}
                onChange={p.onAudienceChange}
              />
            </>
          )
        )}
        {p.wifiOff && (
          <View gap={14}>
            <View
              flexDirection="row"
              gap={10}
              alignItems="flex-start"
              padding={12}
              borderRadius={12}
              borderWidth={1}
              borderColor="$emberLine"
              backgroundColor="$emberDim"
              accessibilityRole="alert"
            >
              <IconWifiOff
                size={16}
                color={color.$emberText}
                strokeWidth={1.75}
              />
              <Text
                flex={1}
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text2"
              >
                {t("together:radio.host")}
              </Text>
            </View>
            <View flexDirection="row" gap={8}>
              <View flex={1}>
                <TogetherBtn
                  size="md"
                  variant="quiet"
                  onPress={() => p.onOpenSettings?.()}
                >
                  {t("together:radio.settings")}
                </TogetherBtn>
              </View>
              <View flex={1}>
                <TogetherBtn
                  size="md"
                  variant="soft"
                  onPress={() => p.onRetry?.()}
                >
                  {t("tryAgain")}
                </TogetherBtn>
              </View>
            </View>
          </View>
        )}
        {!!p.notice && (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$warningText"
            accessibilityRole="alert"
          >
            {p.notice}
          </Text>
        )}
        {!p.wifiOff && (
          <TogetherBtn
            disabled={p.busy}
            onPress={onePhone ? p.picked!.onChoosePartners : p.onStart}
          >
            {onePhone
              ? t("together:start.partners")
              : t("together:start.session")}
          </TogetherBtn>
        )}
      </View>
    </BottomSheet>
  );
}

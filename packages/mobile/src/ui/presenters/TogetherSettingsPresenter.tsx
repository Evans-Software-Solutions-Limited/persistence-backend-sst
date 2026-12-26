import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/ui/components/foundation";
import { IconChevronR } from "@/ui/components/icons";
import { TogetherAudienceSegment } from "./TogetherAudienceSegment";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { TogetherSwitch } from "./TogetherSwitch";
import type { TogetherLobbyAudience } from "@/domain/ports/togetherLobby.port";
import type { TogetherSharingDefaults } from "@/state/together-settings";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  TogetherSharingRefused,
  TogetherSharingRows,
} from "./TogetherSharingPresenter";
import type { SharingChange, TogetherSharingState } from "./togetherSharing";
import { useT } from "@/ui/hooks/useT";

/**
 * Canvas row 4 "Together settings": what every new session starts with, and
 * while a session is live (phone 4), a card above the defaults for that
 * session only.
 */
export function TogetherSettingsPresenter(p: {
  /** The session running now; its switches write to it, not to the defaults. */
  live?: {
    title: string;
    state: TogetherSharingState;
    onChange(change: SharingChange): void;
  } | null;
  /**
   * The default Who can join. Both are omitted while Nearby is off
   * (TOGETHER_NEARBY_ENABLED): every session is Online with Training partners
   * joining straight in, so there is no choice to preset.
   */
  audience?: TogetherLobbyAudience;
  onAudience?(value: TogetherLobbyAudience): void;
  sharing: TogetherSharingDefaults;
  onSharing(key: keyof TogetherSharingDefaults, value: boolean): void;
  /** null while the profile is loading or unavailable. */
  discoverable: boolean | null;
  onDiscoverable(value: boolean): void;
  partnersCount: number | null;
  blockedCount: number | null;
  onPartners(): void;
  onBlocked(): void;
  busy?: boolean;
  notice?: string;
  /** "On one phone" (PER-254). */
  onePhone?: ReactNode;
  onBack(): void;
}) {
  const { color, edge } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const row = (
    title: string,
    detail: string | undefined,
    trailing: ReactNode,
    first: boolean,
    onPress?: () => void,
    label?: string,
  ) => {
    const body = (
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        borderTopWidth={first ? 0 : 1}
        borderColor="$border"
      >
        <View flex={1} gap={2}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            color="$text"
          >
            {title}
          </Text>
          {!!detail && (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {detail}
            </Text>
          )}
        </View>
        {trailing}
      </View>
    );
    return onPress ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? title}
        onPress={onPress}
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
        {body}
      </Pressable>
    ) : (
      body
    );
  };
  const toggle = (
    label: string,
    value: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <TogetherSwitch
      accessibilityLabel={label}
      value={value}
      disabled={p.busy}
      onValueChange={onChange}
    />
  );
  const count = (n: number | null) => (
    <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
      {n === null ? "…" : String(n)}
    </Text>
  );
  const chevron = <IconChevronR size={16} color={color.$text3} />;
  return (
    <ScreenShell
      template="pushed"
      title={t("together:settings.short")}
      onBack={p.onBack}
      testID="together-settings"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: insets.bottom + 30,
          gap: 14,
        }}
      >
        {p.live && (
          <View gap={8} testID="together-settings-live">
            <View
              flexDirection="row"
              alignItems="center"
              justifyContent="space-between"
              gap={12}
            >
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={10.5}
                lineHeight={14}
                letterSpacing={1.7}
                color="$primaryText"
                flexShrink={1}
                numberOfLines={1}
              >
                {t("together:settings.now", {
                  session: p.live.title.toUpperCase(),
                })}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
              >
                {t("together:settings.ends")}
              </Text>
            </View>
            <View
              backgroundColor="$surface"
              borderRadius={14}
              borderWidth={1}
              paddingHorizontal={14}
              paddingVertical={4}
              style={{ borderColor: edge("primary", 0.35) }}
            >
              <TogetherSharingRows
                state={p.live.state}
                onChange={p.live.onChange}
                variant="card"
              />
            </View>
            {p.live.state.refused && (
              <TogetherSharingRefused refusal={p.live.state.refused} />
            )}
          </View>
        )}
        <View gap={8}>
          <TogetherEyebrow>{t("together:settings.every")}</TogetherEyebrow>
          {p.audience && p.onAudience && (
            <TogetherAudienceSegment
              value={p.audience}
              online={false}
              onChange={p.onAudience}
              copy={false}
              accessibilityLabel={t("together:settings.defaultAudience")}
            />
          )}
          <Card surface={0} padX={14} padY={4}>
            {row(
              t("together:sharing.numbers"),
              undefined,
              toggle(
                t("together:settings.defaultNumbers"),
                p.sharing.numbers,
                (v) => p.onSharing("numbers", v),
              ),
              true,
            )}
            {row(
              t("together:sharing.previous"),
              t("together:settings.withEveryone"),
              toggle(
                t("together:settings.defaultPrevious"),
                p.sharing.previous,
                (v) => p.onSharing("previous", v),
              ),
              false,
            )}
            {row(
              t("together:sharing.fillIn"),
              undefined,
              toggle(
                t("together:settings.defaultFillIn"),
                p.sharing.logging,
                (v) => p.onSharing("logging", v),
              ),
              false,
            )}
          </Card>
        </View>
        {p.onePhone}
        <Card surface={0} padX={14} padY={4}>
          {row(
            t("together:settings.findable"),
            p.discoverable === null
              ? t("together:settings.codeWorks")
              : `${t(p.discoverable ? "together:sharing.on" : "together:sharing.off")}. ${t("together:settings.codeWorks")}`,
            p.discoverable === null
              ? count(null)
              : toggle(
                  t("together:settings.findable"),
                  p.discoverable,
                  p.onDiscoverable,
                ),
            true,
          )}
          {row(
            t("together:partners.title"),
            undefined,
            <>
              {count(p.partnersCount)}
              {chevron}
            </>,
            false,
            p.onPartners,
          )}
          {row(
            t("together:settings.blocked"),
            undefined,
            <>
              {count(p.blockedCount)}
              {chevron}
            </>,
            false,
            p.onBlocked,
          )}
        </Card>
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
      </ScrollView>
    </ScreenShell>
  );
}

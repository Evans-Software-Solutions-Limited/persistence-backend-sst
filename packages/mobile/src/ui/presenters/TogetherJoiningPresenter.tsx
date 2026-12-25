import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/ui/components/foundation";
import { TogetherBtn } from "./TogetherBtn";
import { IconCheck, iconDefaults } from "@/ui/components/icons";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { nearbyConnectionLabel } from "./TogetherConnectionChoice";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/** Canvas row 1 "Joining": connecting, then waiting for a non-partner's host to let you in. */
type JoiningLine =
  | "waiting"
  | "connecting"
  | "sees"
  | "found"
  | "asked"
  | "checking";

export function TogetherJoiningPresenter(p: {
  hostName?: string;
  hostAvatarUrl?: string | null;
  connection: "local" | "online";
  step: "connect" | "ask";
  busy?: boolean;
  onCancel(): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const first = p.hostName?.split(/\s+/)[0];
  /** Named, or "the host" as a whole sentence of its own. */
  const said = (line: JoiningLine) =>
    first
      ? t(`together:joining.${line}`, { name: first })
      : t(`together:joining.${line}Host`);
  const asking = p.step === "ask";
  const online = p.connection === "online";
  const item = (state: "done" | "active" | "todo", text: string) => (
    <View flexDirection="row" alignItems="center" gap={6}>
      {state === "done" ? (
        <IconCheck {...iconDefaults({ size: 16 })} color={color.$successText} />
      ) : state === "active" ? (
        <LoadingSpinner
          size="xs"
          accessibilityLabel={t("together:join.searching")}
        />
      ) : (
        <View
          width={16}
          height={16}
          borderRadius={99}
          borderWidth={1.5}
          borderColor="$controlLine"
        />
      )}
      <Text
        fontFamily="$body"
        fontSize={12}
        lineHeight={17}
        color={
          state === "done"
            ? "$successText"
            : state === "active"
              ? "$primaryText"
              : "$text3"
        }
      >
        {text}
      </Text>
    </View>
  );
  return (
    <View flex={1} paddingTop={insets.top} testID="together-joining">
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        paddingHorizontal={20}
        gap={14}
      >
        <View
          width={96}
          height={96}
          borderRadius={99}
          borderWidth={2}
          borderColor="$primaryLine"
          alignItems="center"
          justifyContent="center"
        >
          <TogetherAthleteAvatar
            name={p.hostName ?? "?"}
            avatarUrl={p.hostAvatarUrl}
            size={72}
            tone="neutral"
          />
        </View>
        {(asking || !online) && (
          <TogetherEyebrow>
            {asking
              ? t("together:joining.notPartner")
              : nearbyConnectionLabel()}
          </TogetherEyebrow>
        )}
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={22}
          lineHeight={28}
          letterSpacing={-0.5}
          color="$text"
          textAlign="center"
          accessibilityLiveRegion="polite"
        >
          {asking ? said("waiting") : said("connecting")}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={19}
          color="$text2"
          textAlign="center"
          maxWidth={280}
        >
          {asking
            ? said("sees")
            : online
              ? t("together:joining.soon")
              : t("together:joining.wifi")}
        </Text>
        {/* Online: no step-by-step states (Brad, build 40). */}
        {!online && (
          <View alignSelf="stretch">
            <Card surface={0}>
              <View gap={8}>
                {item("done", said("found"))}
                {item("active", asking ? said("asked") : said("checking"))}
                {item("todo", t("together:joining.start"))}
              </View>
            </Card>
          </View>
        )}
      </View>
      <View
        paddingHorizontal={20}
        paddingTop={12}
        paddingBottom={Math.max(insets.bottom, 30)}
      >
        <TogetherBtn variant="quiet" disabled={p.busy} onPress={p.onCancel}>
          {t("cancel")}
        </TogetherBtn>
      </View>
    </View>
  );
}

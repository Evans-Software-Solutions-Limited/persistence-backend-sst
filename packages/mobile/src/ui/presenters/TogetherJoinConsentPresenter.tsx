import { ScreenShell } from "@/ui/components/ScreenShell";
import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Link2 } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/ui/components/foundation";
import { TogetherBtn } from "./TogetherBtn";
import { IconCheck, IconEyeOff } from "@/ui/components/icons";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { nearbyConnectionLabel } from "./TogetherConnectionChoice";
import { usePalette } from "@/ui/theme/ColourMode";
import type { TogetherPlanRow } from "@/domain/ports/togetherLobby.port";
import { planRowLabel, startedAgo } from "@/adapters/together/planDetails";
import { useT } from "@/ui/hooks/useT";

/** Canvas row 1 "Join this workout": one consent screen for a code, QR, row or cold start. */
export function TogetherJoinConsentPresenter(p: {
  /** Omitted when the host is not a partner and their name is unknown. */
  hostName?: string;
  workoutName: string;
  memberCount?: number;
  /** Epoch ms the host started; shown as "started 18 minutes ago". */
  startedAt?: number;
  /** The host's plan, one row per exercise (canvas "The plan"). */
  plan?: readonly TogetherPlanRow[];
  /** Clock for the relative time; tests pin it. */
  now?: number;
  faces?: readonly string[];
  /** The host’s photo, for the one face drawn without `faces`. */
  hostAvatarUrl?: string | null;
  connection: "local" | "online";
  /** Opened from a QR with the app closed. */
  cold?: boolean;
  /** Not a training partner: the host has to let you in. */
  requiresApproval?: boolean;
  busy?: boolean;
  notice?: string;
  onBack(): void;
  onJoin(): void;
}) {
  const { color, edge } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const online = p.connection === "online";
  const first = p.hostName?.split(/\s+/)[0] || undefined;
  const line = (icon: React.ReactNode, text: string, muted?: boolean) => (
    <View flexDirection="row" gap={10} alignItems="flex-start">
      <View marginTop={2}>{icon}</View>
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={13}
        lineHeight={19}
        color={muted ? "$text3" : "$text2"}
      >
        {text}
      </Text>
    </View>
  );
  return (
    <ScreenShell
      template="pushed"
      title={t("together:consent.title")}
      onBack={p.onBack}
      testID="together-join-consent"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          gap: 16,
        }}
      >
        {p.cold && (
          <View
            flexDirection="row"
            gap={10}
            alignItems="flex-start"
            paddingVertical={12}
            paddingHorizontal={14}
            borderRadius={14}
            borderWidth={1}
            style={{ borderColor: edge("primary", 0.35) }}
            backgroundColor="$primaryDim"
          >
            <Link2 size={16} color={color.$primaryText} strokeWidth={1.75} />
            <Text
              flex={1}
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text2"
            >
              {first
                ? t("together:consent.opened", { name: first })
                : t("together:consent.openedUnnamed")}
            </Text>
          </View>
        )}
        <View gap={6}>
          <TogetherEyebrow>
            {first
              ? t("together:session.of", { name: first })
              : t("together:session.shared")}
          </TogetherEyebrow>
        </View>
        <Card surface={0}>
          <View gap={12}>
            <View flexDirection="row" alignItems="center" gap={12}>
              <View flexDirection="row">
                {(p.faces?.length ? p.faces : [p.hostName ?? "?"]).map(
                  (name, i) => (
                    <View key={`${name}-${i}`} marginRight={-6}>
                      <TogetherAthleteAvatar
                        name={name}
                        avatarUrl={p.faces?.length ? null : p.hostAvatarUrl}
                        size={28}
                        tone="neutral"
                      />
                    </View>
                  ),
                )}
              </View>
              <View flex={1} paddingLeft={6} gap={2}>
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={14}
                  color="$text"
                >
                  {p.workoutName}
                </Text>
                {(p.memberCount !== undefined || p.startedAt !== undefined) && (
                  <Text
                    fontFamily="$body"
                    fontSize={12}
                    lineHeight={17}
                    color="$text3"
                  >
                    {[
                      p.memberCount !== undefined
                        ? t("together:count.ofFour", { number: p.memberCount })
                        : "",
                      p.startedAt !== undefined
                        ? startedAgo(p.startedAt, p.now)
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                )}
              </View>
            </View>
            {/* Online is the only way in while Nearby is off: no
                connection line to read (Brad, build 40). */}
            {!online && (
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text2"
              >
                {nearbyConnectionLabel()}
              </Text>
            )}
            {!!p.plan?.length && (
              <>
                <TogetherEyebrow>{t("together:consent.plan")}</TogetherEyebrow>
                {p.plan.map((row, i) => (
                  <View
                    key={`${row.name}-${i}`}
                    flexDirection="row"
                    justifyContent="space-between"
                    gap={12}
                    testID="together-plan-row"
                  >
                    <Text
                      flex={1}
                      fontFamily="$body"
                      fontSize={13}
                      lineHeight={17}
                      color="$text2"
                      numberOfLines={1}
                    >
                      {row.name}
                    </Text>
                    <Text
                      fontFamily="$mono"
                      fontSize={13}
                      lineHeight={17}
                      color="$text3"
                    >
                      {planRowLabel(row)}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </View>
        </Card>
        <Card surface={0}>
          <View gap={10}>
            <TogetherEyebrow>{t("together:consent.ifYouJoin")}</TogetherEyebrow>
            {line(
              <IconCheck
                size={16}
                color={color.$successText}
                strokeWidth={1.75}
              />,
              t("together:consent.seen"),
            )}
            {line(
              <IconCheck
                size={16}
                color={color.$successText}
                strokeWidth={1.75}
              />,
              t("together:consent.own"),
            )}
            {line(
              <IconEyeOff size={16} color={color.$text3} strokeWidth={1.75} />,
              t("together:consent.private"),
              true,
            )}
          </View>
        </Card>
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
          {t("together:consent.starts")}
        </Text>
        <TogetherBtn disabled={p.busy} onPress={p.onJoin}>
          {p.requiresApproval
            ? first
              ? t("together:consent.ask", { name: first })
              : t("together:consent.askHost")
            : t("together:consent.join")}
        </TogetherBtn>
      </View>
    </ScreenShell>
  );
}

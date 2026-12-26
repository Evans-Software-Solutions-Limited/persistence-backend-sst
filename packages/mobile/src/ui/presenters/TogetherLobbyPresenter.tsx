import type { ReactNode } from "react";
import { Platform } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { Card } from "@/ui/components/foundation/Card";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { TogetherAudienceOptions } from "./TogetherAudienceOptions";
import type {
  TogetherLobbyAudience,
  TogetherLobbySnapshot,
} from "@/domain/ports/togetherLobby.port";
import type { TogetherWorkoutStatus } from "@/domain/ports/togetherWorkout.port";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

export type TogetherLobbyScreen = "start" | "join";
export interface TogetherLobbyPresenterProps {
  snapshot: TogetherLobbySnapshot;
  screen: TogetherLobbyScreen;
  code: string;
  notice: string;
  workoutName: string;
  accountId?: string;
  athleteNames?: Readonly<Record<string, string>>;
  /** Your own seat's name ("" when unknown) and photo, for its avatar. */
  own?: { name: string; avatarUrl: string | null };
  audience: TogetherLobbyAudience;
  trainingPartners?: { selected: boolean; onSelect(): void };
  workoutStatus?: TogetherWorkoutStatus | null;
  onPromote?(): void;
  onReview?(): void;
  onDiscard?(): void;
  onAudienceChange(value: TogetherLobbyAudience): void;
  onBrowse(): void;
  onSelectDiscovered(sessionId: string): void;
  onUseInvitation(): void;
  onCodeChange(value: string): void;
  onHost(): void;
  onSelect(): void;
  onJoin(): void;
  onScan(): void;
  onCopy(): void;
  onReconnect(): void;
  onCancel(): void;
  onApprove(peerId: string): void;
  onDecline(peerId: string): void;
  /** Non-production builds: shows the raw error code and shares the Together log. */
  onShareDiagnostics?(): void;
  connectionOptions?: ReactNode;
  qr?: ReactNode;
  scanner?: ReactNode;
}

const PHASE_COPY: Record<TogetherLobbySnapshot["phase"], string> = {
  get disabled() {
    return t("together:phase.disabled");
  },
  idle: "",
  get preparing() {
    return t("together:phase.preparing");
  },
  get selected() {
    return t("together:phase.selected");
  },
  get hosting() {
    return t("together:phase.hosting");
  },
  get browsing() {
    return t("together:phase.browsing");
  },
  get searching() {
    return t("together:phase.searching");
  },
  get connecting() {
    return t("together:phase.connecting");
  },
  get "pending-approval"() {
    return t("together:phase.pending");
  },
  get joined() {
    return t("together:phase.joined");
  },
  get reconnecting() {
    return t("together:phase.reconnecting");
  },
  get unavailable() {
    return t("together:phase.unavailable");
  },
  get full() {
    return t("together:phase.full");
  },
};

/** The line a failure code without its own copy falls through to. */
export const togetherFallbackCopy = () => t("together:error.fallback");
export function togetherErrorCopy(
  code?: string,
  transport?: TogetherLobbySnapshot["transport"],
  platform: string = Platform.OS,
): string {
  // On iOS the LAN module runs peer-to-peer Wi-Fi, so its hints ask for Wi-Fi
  // switched on, not a shared network. On Android LAN is the fallback on a
  // phone without the Nearby module and genuinely needs the same Wi-Fi.
  const nearby = transport !== "lan";
  const peerToPeer = !nearby && platform === "ios";
  if (!code) return "";
  if (code === "removed-from-session") return t("together:error.removedLocal");
  // A guest who left (or finished) cannot rejoin the same session: leaving is
  // final on that phone and the host keeps the seat. "Local sharing closed" is
  // the store's own message for the same state, from any older path.
  if (code === "session-left" || code === "Local sharing closed")
    return t("together:error.left");
  if (code === "discovery-expired") return t("together:error.listingExpired");
  if (code === "friendship-required") return t("together:error.partnersOnly");
  if (code === "host-unavailable") return t("together:error.hostGone");
  if (/expired/i.test(code)) return t("together:error.offlineExpired");
  if (/offline-unprepared/i.test(code))
    return t("together:error.prepareOnline");
  if (code === "paid-required" || code === "PAID_REQUIRED")
    return t("together:error.paid");
  if (code === "authentication-required" || code === "signed-out")
    return t("together:error.signIn");
  if (code === "service-unavailable") return t("together:error.unavailable");
  if (code === "device-revoked") return t("together:error.revoked");
  if (code === "registration-conflict") return t("together:error.register");
  if (code === "registration-invalid") return t("together:error.verify");
  if (/unauthorized|ineligible/i.test(code))
    return t("together:error.authorize");
  // Connect-stage codes from the native transport (Expo surfaces them as
  // `error.code`); each used to collapse into the generic last line.
  if (
    /^(connect_failed|unknown_endpoint|connection_rejected|connection_closed)$/.test(
      code,
    )
  )
    return nearby
      ? t("together:error.openNearby")
      : peerToPeer
        ? t("together:error.openWifi")
        : t("together:error.openNetwork");
  if (/handshake|channel_failed|protocol_failed|authentication/i.test(code))
    return t("together:error.handshake");
  if (/^(already_started|not_started|cancelled)$/.test(code))
    return t("together:error.busy");
  if (
    /permission|wifi|lan_unavailable|nearby_unavailable|discovery|advertising|listener/i.test(
      code,
    )
  )
    return nearby
      ? t("together:error.permissionBluetooth")
      : peerToPeer
        ? t("together:error.permissionWifi")
        : t("together:error.permissionNetwork");
  if (/timeout|unreachable/i.test(code))
    return nearby
      ? t("together:error.reachBluetooth")
      : peerToPeer
        ? t("together:error.reachWifi")
        : t("together:error.reachNetwork");
  if (/invalid|proof|signature|invite/i.test(code))
    return t("together:error.invitationInvalid");
  if (/declined/i.test(code)) return t("together:error.declinedLocal");
  if (/key|storage/i.test(code)) return t("together:error.secure");
  return togetherFallbackCopy();
}

function Copy({ children }: { children: ReactNode }) {
  return (
    <Text fontFamily="$body" fontSize={13} lineHeight={20} color="$text2">
      {children}
    </Text>
  );
}

export function togetherWorkoutCopy(
  sharing: TogetherWorkoutStatus["sharing"],
): string {
  return {
    active: t("together:status.active"),
    reconnecting: t("together:status.reconnecting"),
    "local-only": t("together:status.ended"),
    paused: t("together:status.paused"),
  }[sharing];
}

/** Reviewed cards, consent lines and entry layout; connection/error states are approved additions. */
export function TogetherLobbyPresenter(p: TogetherLobbyPresenterProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const s = p.snapshot;
  const idle = s.phase === "idle" && !p.workoutStatus;
  const error = togetherErrorCopy(s.error, s.transport);
  const phaseCopy = PHASE_COPY;
  return (
    <View gap={16} testID="together-lobby-content">
      {p.workoutStatus ? (
        <Card accent="primary">
          <View gap={10} accessibilityLiveRegion="polite">
            <Text fontFamily="$display" fontSize={17} color="$text">
              {t("together:myWorkout")}
            </Text>
            <Copy>{togetherWorkoutCopy(p.workoutStatus.sharing)}</Copy>
            <Copy>{t("together:lobby.journal")}</Copy>
            {p.workoutStatus.sharing === "paused" && (
              <Copy>{t("together:lobby.beyond")}</Copy>
            )}
            {p.workoutStatus.sharing === "local-only" && (
              <Copy>{t("together:lobby.restored")}</Copy>
            )}
            <Copy>{t("together:lobby.untilReview")}</Copy>
            {p.onDiscard && (
              <Btn full variant="ghost" tone="error" onPress={p.onDiscard}>
                {t("together:discard")}
              </Btn>
            )}
            {p.onReview && (
              <Btn full variant="outline" onPress={p.onReview}>
                {t("together:review.mine")}
              </Btn>
            )}
          </View>
        </Card>
      ) : p.onPromote && (s.phase === "hosting" || s.phase === "joined") ? (
        <Card accent="primary">
          <View gap={12}>
            <Text fontFamily="$display" fontSize={17} color="$text">
              {t("together:lobby.keepTitle")}
            </Text>
            <Copy>{t("together:lobby.keepBody")}</Copy>
            <Copy>{t("together:lobby.keptBody")}</Copy>
            <Btn full onPress={p.onPromote}>
              {t("together:lobby.useMine")}
            </Btn>
          </View>
        </Card>
      ) : null}
      {idle && p.screen === "start" && (
        <>
          <Copy>{t("together:lobby.upTo")}</Copy>
          <TogetherAudienceOptions
            audience={p.trainingPartners?.selected ? "friends" : p.audience}
            onAudienceChange={(value) =>
              value === "friends"
                ? p.trainingPartners?.onSelect()
                : p.onAudienceChange(value)
            }
          />
          <Copy>{t("together:lobby.friendship")}</Copy>

          {p.connectionOptions}
          <Btn full onPress={p.onHost}>
            {t("together:lobby.start")}
          </Btn>
          <Btn full variant="outline" onPress={p.onUseInvitation}>
            {t("together:join.action")}
          </Btn>
        </>
      )}
      {idle && p.screen === "join" && p.connectionOptions}
      {idle && p.screen === "join" && (
        <>
          <Copy>{t("together:lobby.enter")}</Copy>
          <Card>
            <View gap={12}>
              <Text fontFamily="$body" fontWeight="600" color="$text">
                {t("together:lobby.invitation")}
              </Text>
              <TextInput
                value={p.code}
                onChangeText={p.onCodeChange}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={12000}
                accessibilityLabel={t("together:lobby.invitation")}
                testID="together-code"
                placeholder={t("together:lobby.paste")}
                placeholderTextColor={color.$text3}
                style={{
                  minHeight: 48,
                  maxHeight: 100,
                  padding: 12,
                  color: color.$text,
                  backgroundColor: pick("#181B26", color.$surface2),
                  borderRadius: 12,
                  fontFamily: "Geist",
                }}
              />
              <Btn full disabled={!p.code.trim()} onPress={p.onSelect}>
                {t("together:continue")}
              </Btn>
              <Copy>{t("together:or")}</Copy>
              <Btn full variant="outline" onPress={p.onScan}>
                {t("together:join.scan")}
              </Btn>
            </View>
          </Card>
          <Btn full variant="outline" onPress={p.onBrowse}>
            {t("together:join.findOpen")}
          </Btn>
          {p.scanner}
        </>
      )}
      {s.phase === "browsing" && (
        <View gap={12}>
          <Copy>{t("together:lobby.reachable")}</Copy>
          {(s.discovered ?? []).length === 0 && (
            <Card>
              <Copy>{t("together:lobby.noneYet")}</Copy>
            </Card>
          )}
          {s.discovered?.map((lobby) => (
            <Card key={lobby.sessionId}>
              <View gap={8}>
                <Text fontFamily="$display" fontSize={17} color="$text">
                  {lobby.workoutName}
                </Text>
                <Copy>{t("together:lobby.verifiedHost")}</Copy>
                <Copy>
                  {t("together:lobby.atLastCheck", {
                    number: lobby.memberCount,
                  })}
                </Copy>
                <Copy>{t("together:lobby.deliberate")}</Copy>
                <Btn
                  full
                  variant="outline"
                  onPress={() => p.onSelectDiscovered(lobby.sessionId)}
                >
                  {t("together:lobby.view")}
                </Btn>
              </View>
            </Card>
          ))}
          <Btn full variant="outline" onPress={p.onBrowse}>
            {t("together:join.again")}
          </Btn>
          <Btn full variant="ghost" onPress={p.onUseInvitation}>
            {t("together:lobby.useCode")}
          </Btn>
        </View>
      )}
      {s.role === "host" && s.audience && (
        <Copy>
          {s.audience === "friends"
            ? t("together:lobby.linePartners")
            : s.audience === "invite-only"
              ? t("together:lobby.linePrivate")
              : t("together:lobby.lineOpen")}
        </Copy>
      )}
      {s.selection && (
        <Card>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={17}
            color="$text"
          >
            {s.selection.workoutName}
          </Text>
          <Copy>
            {t("together:lobby.verifiedHost")}
            {p.athleteNames?.[s.selection.hostUserId]
              ? ` · ${p.athleteNames[s.selection.hostUserId]}`
              : ""}
          </Copy>
        </Card>
      )}
      {s.phase === "selected" && (
        <>
          <Card>
            <View gap={12}>
              <Text
                fontFamily="$display"
                fontSize={10}
                letterSpacing={2}
                color="$text3"
              >
                {t("together:lobby.ifYouJoin")}
              </Text>
              <Copy>{t("together:lobby.joinVerified")}</Copy>
              <Copy>{t("together:lobby.joinOwn")}</Copy>
              <Copy>{t("together:lobby.joinSafe")}</Copy>
              <Copy>{t("together:lobby.joinPrivate")}</Copy>
              <Copy>{t("together:lobby.joinNoLogging")}</Copy>
            </View>
          </Card>
          <Btn full onPress={p.onJoin}>
            {t("together:lobby.join")}
          </Btn>
        </>
      )}
      {s.phase !== "idle" && (
        <View accessibilityLiveRegion="polite">
          <Copy>
            {s.phase === "joined" && p.workoutStatus
              ? t("together:lobby.connected")
              : phaseCopy[s.phase]}
          </Copy>
        </View>
      )}
      {error && (
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={20}
          color="$warningText"
          accessibilityRole="alert"
        >
          {error}
        </Text>
      )}
      {p.onShareDiagnostics && s.error && (
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={18}
          color="$text2"
          testID="together-diagnostic-code"
        >
          {t("together:lobby.diagnostic", {
            code: s.error,
            transport: s.transport ?? t("together:lobby.unknown"),
          })}
        </Text>
      )}
      {p.onShareDiagnostics && s.phase !== "idle" && s.phase !== "disabled" && (
        <Btn full variant="ghost" onPress={p.onShareDiagnostics}>
          {t("together:lobby.shareLog")}
        </Btn>
      )}
      {s.invitation && s.role === "host" && (
        <Card>
          <View gap={12} alignItems="center">
            {p.qr}
            <Copy>{t("together:lobby.shareInvitation")}</Copy>
            <Btn full variant="outline" onPress={p.onCopy}>
              {t("together:lobby.copyInvitation")}
            </Btn>
          </View>
        </Card>
      )}
      {s.members.length > 0 && (
        <Card>
          <View gap={8}>
            <Text fontFamily="$display" fontSize={15} color="$text">
              {t("together:lobby.athletes", { number: s.members.length })}
            </Text>
            {s.members.map((m, index) => {
              const name =
                p.athleteNames?.[m.userId] ??
                (m.userId === p.accountId
                  ? t("together:you")
                  : t("together:athlete.number", { number: index + 1 }));
              return (
                <View
                  key={m.userId}
                  flexDirection="row"
                  gap={11}
                  alignItems="center"
                  paddingVertical={6}
                >
                  <TogetherAthleteAvatar
                    name={m.userId === p.accountId ? (p.own?.name ?? "") : name}
                    avatarUrl={
                      m.userId === p.accountId ? p.own?.avatarUrl : undefined
                    }
                    size={34}
                    selected={m.userId === p.accountId}
                  />
                  <View flex={1} gap={2}>
                    <Text
                      fontFamily="$display"
                      fontSize={14}
                      fontWeight="600"
                      color="$text"
                    >
                      {name}
                    </Text>
                    <Copy>
                      {[
                        t(
                          m.host
                            ? "together:lobby.host"
                            : "together:lobby.athlete",
                        ),
                        m.userId === p.accountId ? t("together:you") : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Copy>
                  </View>
                </View>
              );
            })}
          </View>
        </Card>
      )}
      {s.pending.map((request) => (
        <Card key={request.peerId}>
          <View gap={10}>
            <Text fontFamily="$display" fontSize={15} color="$text">
              {t("together:lobby.request")}
            </Text>
            <Copy>
              {t("together:lobby.requestFrom", { id: request.userId })}
            </Copy>
            <Copy>{t("together:lobby.approval")}</Copy>
            <Btn full onPress={() => p.onApprove(request.peerId)}>
              {t("together:lobby.approve")}
            </Btn>
            <Btn
              full
              variant="outline"
              onPress={() => p.onDecline(request.peerId)}
            >
              {t("together:decline")}
            </Btn>
          </View>
        </Card>
      ))}
      {s.phase === "reconnecting" && (
        <Btn full onPress={p.onReconnect}>
          {t("together:lobby.reconnect")}
        </Btn>
      )}
      {p.notice !== "" && <Copy>{p.notice}</Copy>}
      <Btn full variant="ghost" onPress={p.onCancel}>
        {s.phase === "hosting" || s.phase === "joined"
          ? t("together:lobby.leave")
          : t("together:lobby.cancel")}
      </Btn>
    </View>
  );
}

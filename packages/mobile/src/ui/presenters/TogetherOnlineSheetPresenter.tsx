import type { ReactNode } from "react";
import { Text, View } from "@tamagui/core";
import { TogetherBtn } from "./TogetherBtn";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { formatSessionCode } from "@/adapters/together/planDetails";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/**
 * What the Online Train together sheet is showing (Brad, build 40, 15 Dec):
 * the user does not care about connection, delivery or subscription states,
 * so the sheet only ever shows one of these.
 */
export type TogetherOnlineSheetMode =
  /** Start was tapped and the server has not confirmed the session yet. */
  | "starting"
  /** The session could not be created. */
  | "start-failed"
  /** Hosting a live session: invite people, see who is in, end it. */
  | "host"
  /** In someone else's live session: who is in, leave. */
  | "guest"
  /** Asked a host who is not a partner to let you in. */
  | "waiting";

export const startFailedCopy = () => t("together:online.startFailed");

/** The server refused because this account is still in a live session (PER-248). */
export const stillInSessionCopy = () => t("together:online.stillIn");

/**
 * The session this athlete asked to join closed or expired before they were
 * let in (PER-248, Brad 17 Dec): say so, rather than offering to start one.
 */
export const sessionEndedCopy = () => t("together:online.gone");

/** Codes after which Try again has nothing to try: the session is gone. */
export const SESSION_ENDED_CODES = ["cloud-join-unavailable"] as const;

/**
 * The failure line written for a server code, or undefined for the generic * startFailedCopy. Only a code with its own line is here.
 */
export function togetherStartFailedCopy(code?: string): string | undefined {
  if (code === "ACTIVE_SESSION_EXISTS") return stillInSessionCopy();
  if ((SESSION_ENDED_CODES as readonly string[]).includes(code ?? ""))
    return sessionEndedCopy();
  return undefined;
}

export interface TogetherOnlineSheetMember {
  id: string;
  name: string;
  /** The name behind the avatar, where `name` says "You". */
  avatarName?: string;
  avatarUrl?: string | null;
}

/** The sheet's one heading, given to the BottomSheet so nothing repeats it. */
export function togetherOnlineSheetTitle(
  mode: TogetherOnlineSheetMode,
  workoutName: string,
  hostName?: string,
): string {
  if (mode === "host") return workoutName;
  if (mode === "guest" || mode === "waiting")
    return hostName
      ? t("together:session.of", { name: hostName })
      : t("together:session.shared");
  return t("together:title");
}

/**
 * The single Online Train together sheet. Host: QR, session code, Share and
 * Copy, who has joined, End shared session. Guest: the workout, who is in,
 * Leave. Starting and failure are one line each.
 */
export function TogetherOnlineSheetPresenter(p: {
  mode: TogetherOnlineSheetMode;
  workoutName: string;
  hostName?: string;
  /** Everyone in the session, this athlete first ("You"). Up to four. */
  members: readonly TogetherOnlineSheetMember[];
  /** The invitation QR; omitted until it is ready. */
  qr?: ReactNode;
  /** The six-character session code. */
  code?: string;
  /** Shown while the connection drops; the app reconnects on its own. */
  reconnecting?: boolean;
  busy?: boolean;
  /** The failure line, when the reason is known; startFailedCopy otherwise. */
  failedCopy?: string;
  /**
   * Try again is offered unless the server refused the session for good (the
   * athlete can only carry on alone then). Defaults to true.
   */
  canRetry?: boolean;
  /** Join requests from people who are not training partners. */
  requests?: ReactNode;
  onShare(): void;
  onCopy(): void;
  /** Ask for the QR again when it is missing (expired or not generated). */
  onShowQr(): void;
  /** Host: End shared session. Guest: Leave. */
  onEnd(): void;
  onRetry(): void;
  onCancel(): void;
  /** Nearby only (TOGETHER_NEARBY_ENABLED): back to the Nearby lobby. */
  onLocal?(): void;
}) {
  const { color, pick } = usePalette();
  const t = useT();
  const reconnecting = p.reconnecting && (
    <Text
      fontFamily="$body"
      fontSize={12}
      lineHeight={17}
      color="$text3"
      textAlign="center"
      accessibilityLiveRegion="polite"
      testID="together-reconnecting"
    >
      {t("together:online.reconnecting")}
    </Text>
  );
  if (p.mode === "starting" || p.mode === "start-failed") {
    const failed = p.mode === "start-failed";
    return (
      <View gap={14} testID={`together-sheet-${p.mode}`}>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color={failed ? "$text" : "$text2"}
          accessibilityLiveRegion="polite"
        >
          {failed
            ? (p.failedCopy ?? startFailedCopy())
            : p.reconnecting
              ? t("together:online.reconnecting")
              : t("together:online.starting")}
        </Text>
        {failed && p.canRetry !== false && (
          <TogetherBtn disabled={p.busy} onPress={p.onRetry}>
            {t("tryAgain")}
          </TogetherBtn>
        )}
        <TogetherBtn variant="quiet" onPress={p.onCancel}>
          {t("together:online.cancel")}
        </TogetherBtn>
        {p.onLocal && (
          <TogetherBtn variant="quiet" onPress={p.onLocal}>
            {t("together:online.nearby")}
          </TogetherBtn>
        )}
      </View>
    );
  }
  if (p.mode === "waiting")
    return (
      <View gap={14} testID="together-sheet-waiting">
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color="$text2"
          accessibilityLiveRegion="polite"
        >
          {p.hostName
            ? t("together:online.waiting", { name: p.hostName })
            : t("together:online.waitingHost")}
        </Text>
        <TogetherBtn variant="quiet" disabled={p.busy} onPress={p.onCancel}>
          {t("cancel")}
        </TogetherBtn>
      </View>
    );
  const host = p.mode === "host";
  const others = p.members.length - 1;
  return (
    <View gap={16} testID={`together-sheet-${p.mode}`}>
      {reconnecting}
      {host ? (
        <View gap={12} alignItems="center">
          <Text
            alignSelf="stretch"
            fontFamily="$display"
            fontWeight="600"
            fontSize={15}
            color="$text"
          >
            {t("together:online.invite")}
          </Text>
          {p.qr ? (
            <View
              padding={14}
              borderRadius={14}
              backgroundColor={pick("white", color.$surface)}
              overflow="hidden"
              accessibilityRole="image"
              accessibilityLabel={t("together:invite.qr")}
            >
              {p.qr}
            </View>
          ) : (
            <View alignSelf="stretch">
              <TogetherBtn
                variant="soft"
                disabled={p.busy}
                onPress={p.onShowQr}
              >
                {p.busy
                  ? t("together:online.preparingQr")
                  : t("together:online.showQr")}
              </TogetherBtn>
            </View>
          )}
          {!!p.code && (
            <Text
              fontFamily="$mono"
              fontWeight="600"
              fontSize={28}
              lineHeight={36}
              letterSpacing={3}
              color="$text"
              textAlign="center"
              accessibilityLabel={t("together:invite.codeLabel", {
                code: p.code.split("").join(" "),
              })}
              testID="together-session-code"
            >
              {formatSessionCode(p.code)}
            </Text>
          )}
          <View flexDirection="row" gap={10} alignSelf="stretch">
            <View flex={1}>
              <TogetherBtn
                variant="soft"
                size="md"
                disabled={p.busy || !p.qr}
                onPress={p.onShare}
              >
                {t("together:share")}
              </TogetherBtn>
            </View>
            <View flex={1}>
              <TogetherBtn
                variant="quiet"
                size="md"
                disabled={!p.code}
                onPress={p.onCopy}
              >
                {t("together:online.copy")}
              </TogetherBtn>
            </View>
          </View>
        </View>
      ) : (
        <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
          {p.workoutName}
        </Text>
      )}
      {p.requests}
      <View gap={8} testID="together-sheet-members">
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={15}
          color="$text"
        >
          {t("together:online.whosIn", { number: p.members.length })}
        </Text>
        {p.members.slice(0, 4).map((m) => (
          <View key={m.id} flexDirection="row" alignItems="center" gap={10}>
            <TogetherAthleteAvatar
              name={m.avatarName ?? m.name}
              avatarUrl={m.avatarUrl}
              size={28}
              tone="neutral"
            />
            <Text fontFamily="$body" fontSize={14} color="$text">
              {m.name}
            </Text>
          </View>
        ))}
        {host && others === 0 && (
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("together:online.nobody")}
          </Text>
        )}
      </View>
      <TogetherBtn variant="quiet" disabled={p.busy} onPress={p.onEnd}>
        {host ? t("together:online.end") : t("together:leave.action")}
      </TogetherBtn>
    </View>
  );
}

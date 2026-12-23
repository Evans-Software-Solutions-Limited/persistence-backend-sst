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
  disabled: "Together is not available yet.",
  idle: "",
  preparing: "Preparing your secure connection…",
  selected: "Host identity verified. Choose Join to continue.",
  hosting: "Waiting for nearby athletes.",
  browsing: "Looking for verified nearby open lobbies…",
  searching: "Looking for this host nearby…",
  connecting: "Verifying the host connection…",
  "pending-approval": "Waiting for the host to approve your request.",
  joined: "Connected to the lobby. Your workout remains personal.",
  reconnecting: "Connection interrupted. Your personal workout is safe.",
  unavailable: "Together is unavailable. You can keep training on your own.",
  full: "This lobby is full. Four athletes can join, including the host.",
};

/** The line a failure code without its own copy falls through to. */
export const TOGETHER_FALLBACK_COPY =
  "Could not connect securely. Keep training on your own, or try a new invitation.";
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
  if (code === "removed-from-session")
    return "You were removed from this session. Your own workout remains on this device for personal logging and review.";
  // A guest who left (or finished) cannot rejoin the same session: leaving is
  // final on that phone and the host keeps the seat. "Local sharing closed" is
  // the store's own message for the same state, from any older path.
  if (code === "session-left" || code === "Local sharing closed")
    return "You left this session, so you can’t rejoin it. Keep training on your own, or ask the host to start a new session.";
  if (code === "discovery-expired")
    return "This nearby lobby listing has expired. Search nearby again or ask the host for an invitation. Internet is not required.";
  if (code === "friendship-required")
    return "Only accepted training partners can join this session. Connect online to refresh your friendship, then try again.";
  if (code === "host-unavailable")
    return "This host is no longer available to join. Keep training on your own or choose another lobby.";
  if (/expired/i.test(code))
    return "Your offline access has expired. Connect to the internet to renew it, then try again.";
  if (/offline-unprepared/i.test(code))
    return "Connect to the internet once to prepare Together on this device.";
  if (code === "paid-required" || code === "PAID_REQUIRED")
    return "Every athlete needs a qualifying paid subscription to train together.";
  if (code === "authentication-required" || code === "signed-out")
    return "Sign in again to prepare Together. Your personal workout remains on this device.";
  if (code === "service-unavailable")
    return "Together access is unavailable for this account or app environment. Try again later. Your personal workout is safe.";
  if (code === "device-revoked")
    return "Together access for this device was revoked. Contact support to restore device access. You can keep training on your own.";
  if (code === "registration-conflict")
    return "Together could not register this device securely. Contact support if this continues. Your personal workout is safe.";
  if (code === "registration-invalid")
    return "Together could not verify this device. Check that your phone’s date and time are automatic, then try again.";
  if (/unauthorized|ineligible/i.test(code))
    return "Together access could not be authorized. Connect to the internet and try again. Your personal workout is safe.";
  // Connect-stage codes from the native transport (Expo surfaces them as
  // `error.code`); each used to collapse into the generic last line.
  if (
    /^(connect_failed|unknown_endpoint|connection_rejected|connection_closed)$/.test(
      code,
    )
  )
    return nearby
      ? "The host was found nearby, but the connection could not be opened. Keep both phones unlocked with Together open and Bluetooth on, then try again."
      : peerToPeer
        ? "The host was found nearby, but the connection could not be opened. Keep Wi-Fi switched on and both phones unlocked with Together open, then try again."
        : "The host was found, but the connection could not be opened. Check both phones share the same Wi-Fi, then try again.";
  if (/handshake|channel_failed|protocol_failed|authentication/i.test(code))
    return "The host was reached, but the secure handshake failed. Ask the host for a fresh invitation and try again.";
  if (/^(already_started|not_started|cancelled)$/.test(code))
    return "Nearby was still busy on this phone. Go back and try again.";
  if (
    /permission|wifi|lan_unavailable|nearby_unavailable|discovery|advertising|listener/i.test(
      code,
    )
  )
    return nearby
      ? "Check Bluetooth and nearby-device permissions on both phones, and keep them within reach. Internet is not required."
      : peerToPeer
        ? "Keep Wi-Fi switched on on both phones and allow local-network access. Joining a network is not required, and neither is internet."
        : "Nearby connection is not available on this phone, so both phones need the same Wi-Fi. Check local-network permissions. Internet is not required.";
  if (/timeout|unreachable/i.test(code))
    return nearby
      ? "The host could not be reached. Keep both phones nearby with Bluetooth and nearby-device permissions enabled."
      : peerToPeer
        ? "The host could not be reached. Keep both phones within a few metres with Wi-Fi switched on, then try again."
        : "The host could not be reached. Nearby connection is not available on this phone, so check both phones share the same Wi-Fi.";
  if (/invalid|proof|signature|invite/i.test(code))
    return "This invitation could not be verified. Ask the host for a new code or QR.";
  if (/declined/i.test(code))
    return "The host declined this request. Your personal workout is unchanged.";
  if (/key|storage/i.test(code))
    return "Secure access is unavailable on this device. Your personal workout and recovery remain available.";
  return TOGETHER_FALLBACK_COPY;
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
    active: "Training together",
    reconnecting: "Reconnecting · your sets are kept on this device",
    "local-only": "Sharing ended · continue your workout",
    paused: "Sharing paused · your sets are kept on this device",
  }[sharing];
}

/** Reviewed cards, consent lines and entry layout; connection/error states are approved additions. */
export function TogetherLobbyPresenter(p: TogetherLobbyPresenterProps) {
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
              My workout
            </Text>
            <Copy>{togetherWorkoutCopy(p.workoutStatus.sharing)}</Copy>
            <Copy>
              Your complete workout journal is retained on this device. Private
              shared views have separate delivery receipts.
            </Copy>
            {p.workoutStatus.sharing === "paused" && (
              <Copy>
                Your workout changed beyond what can be shared here. Keep
                logging on this device; sharing stays paused.
              </Copy>
            )}
            {p.workoutStatus.sharing === "local-only" && (
              <Copy>
                Your workout is restored on this device. This does not rejoin or
                reopen the lobby.
              </Copy>
            )}
            <Copy>
              Your workout stays on this device until you review and save your
              result. A peer receipt does not mean your result is saved to your
              account.
            </Copy>
            {p.onDiscard && (
              <Btn full variant="ghost" tone="error" onPress={p.onDiscard}>
                Discard without saving
              </Btn>
            )}
            {p.onReview && (
              <Btn full variant="outline" onPress={p.onReview}>
                Review my result
              </Btn>
            )}
          </View>
        </Card>
      ) : p.onPromote && (s.phase === "hosting" || s.phase === "joined") ? (
        <Card accent="primary">
          <View gap={12}>
            <Text fontFamily="$display" fontSize={17} color="$text">
              Keep your logged sets
            </Text>
            <Copy>
              Use your current workout. Choose who can see your weights and reps
              in Together settings. Your exercises and logged sets stay in
              place. This does not share PREV or let anyone log for you.
            </Copy>
            <Copy>
              Your workout is kept on this device. When you finish, review your
              own result before saving it to your account.
            </Copy>
            <Btn full onPress={p.onPromote}>
              Use my workout in Together
            </Btn>
          </View>
        </Card>
      ) : null}
      {idle && p.screen === "start" && (
        <>
          <Copy>
            Up to four athletes. Everyone needs a qualifying paid subscription.
            Your logged sets stay yours.
          </Copy>
          <TogetherAudienceOptions
            audience={p.trainingPartners?.selected ? "friends" : p.audience}
            onAudienceChange={(value) =>
              value === "friends"
                ? p.trainingPartners?.onSelect()
                : p.onAudienceChange(value)
            }
          />
          <Copy>
            Local Training partners sessions require verified friendship. In
            other sessions, accepted partners join deliberately and anyone else
            needs your approval. Joining never grants access to history or
            permission to log for someone.
          </Copy>

          {p.connectionOptions}
          <Btn full onPress={p.onHost}>
            Start the session
          </Btn>
          <Btn full variant="outline" onPress={p.onUseInvitation}>
            Join
          </Btn>
        </>
      )}
      {idle && p.screen === "join" && p.connectionOptions}
      {idle && p.screen === "join" && (
        <>
          <Copy>
            Enter the invitation they shared, or scan their QR. Keep both phones
            nearby.
          </Copy>
          <Card>
            <View gap={12}>
              <Text fontFamily="$body" fontWeight="600" color="$text">
                Session invitation
              </Text>
              <TextInput
                value={p.code}
                onChangeText={p.onCodeChange}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={12000}
                accessibilityLabel="Session invitation"
                testID="together-code"
                placeholder="Paste invitation"
                placeholderTextColor="#8A8A98"
                style={{
                  minHeight: 48,
                  maxHeight: 100,
                  padding: 12,
                  color: "#F4F4F8",
                  backgroundColor: "#181B26",
                  borderRadius: 12,
                  fontFamily: "Geist",
                }}
              />
              <Btn full disabled={!p.code.trim()} onPress={p.onSelect}>
                Continue
              </Btn>
              <Copy>or</Copy>
              <Btn full variant="outline" onPress={p.onScan}>
                Scan a QR code
              </Btn>
            </View>
          </Card>
          <Btn full variant="outline" onPress={p.onBrowse}>
            Find an open lobby nearby
          </Btn>
          {p.scanner}
        </>
      )}
      {s.phase === "browsing" && (
        <View gap={12}>
          <Copy>
            Only reachable nearby open lobbies appear here. Review a lobby, then
            choose Join separately.
          </Copy>
          {(s.discovered ?? []).length === 0 && (
            <Card>
              <Copy>
                No verified open lobbies found yet. Private sessions need a code
                or QR.
              </Copy>
            </Card>
          )}
          {s.discovered?.map((lobby) => (
            <Card key={lobby.sessionId}>
              <View gap={8}>
                <Text fontFamily="$display" fontSize={17} color="$text">
                  {lobby.workoutName}
                </Text>
                <Copy>Verified host</Copy>
                <Copy>Athletes · {lobby.memberCount} of 4 at last check</Copy>
                <Copy>
                  Friends join deliberately. Other athletes request approval.
                </Copy>
                <Btn
                  full
                  variant="outline"
                  onPress={() => p.onSelectDiscovered(lobby.sessionId)}
                >
                  View lobby
                </Btn>
              </View>
            </Card>
          ))}
          <Btn full variant="outline" onPress={p.onBrowse}>
            Search again
          </Btn>
          <Btn full variant="ghost" onPress={p.onUseInvitation}>
            Use a code or QR instead
          </Btn>
        </View>
      )}
      {s.role === "host" && s.audience && (
        <Copy>
          {s.audience === "friends"
            ? "Training partners only · share the code or QR"
            : s.audience === "invite-only"
              ? "Private · code or QR only"
              : "Open · discoverable nearby"}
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
            Verified host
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
                IF YOU JOIN
              </Text>
              <Copy>
                ✓ You join this host’s lobby with your verified account.
              </Copy>
              <Copy>✓ Everyone logs their own weights and reps.</Copy>
              <Copy>
                ✓ Your personal workout stays available if the connection stops.
              </Copy>
              <Copy>
                ✓ Joining does not share your history, weight, food or coaching.
              </Copy>
              <Copy>
                ✓ Nobody can log sets for you without separate permission.
              </Copy>
            </View>
          </Card>
          <Btn full onPress={p.onJoin}>
            Join the lobby
          </Btn>
        </>
      )}
      {s.phase !== "idle" && (
        <View accessibilityLiveRegion="polite">
          <Copy>
            {s.phase === "joined" && p.workoutStatus
              ? "Connected to the lobby. Everyone logs their own workout."
              : phaseCopy[s.phase]}
          </Copy>
        </View>
      )}
      {error && (
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={20}
          color="$warning"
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
          {`Diagnostic: ${s.error} · ${s.transport ?? "unknown"} transport`}
        </Text>
      )}
      {p.onShareDiagnostics && s.phase !== "idle" && s.phase !== "disabled" && (
        <Btn full variant="ghost" onPress={p.onShareDiagnostics}>
          Share Together log
        </Btn>
      )}
      {s.invitation && s.role === "host" && (
        <Card>
          <View gap={12} alignItems="center">
            {p.qr}
            <Copy>Share this invitation with the athletes joining you.</Copy>
            <Btn full variant="outline" onPress={p.onCopy}>
              Copy invitation
            </Btn>
          </View>
        </Card>
      )}
      {s.members.length > 0 && (
        <Card>
          <View gap={8}>
            <Text fontFamily="$display" fontSize={15} color="$text">
              Athletes · {s.members.length} of 4
            </Text>
            {s.members.map((m, index) => {
              const name =
                p.athleteNames?.[m.userId] ??
                (m.userId === p.accountId ? "You" : `Athlete ${index + 1}`);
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
                      {m.host ? "Host" : "Athlete"}
                      {m.userId === p.accountId ? " · You" : ""}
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
              Join request
            </Text>
            <Copy>Verified account · {request.userId}</Copy>
            <Copy>
              Approval admits this athlete. It does not share PREV or allow them
              to log for you.
            </Copy>
            <Btn full onPress={() => p.onApprove(request.peerId)}>
              Approve
            </Btn>
            <Btn
              full
              variant="outline"
              onPress={() => p.onDecline(request.peerId)}
            >
              Decline
            </Btn>
          </View>
        </Card>
      ))}
      {s.phase === "reconnecting" && (
        <Btn full onPress={p.onReconnect}>
          Reconnect
        </Btn>
      )}
      {p.notice !== "" && <Copy>{p.notice}</Copy>}
      <Btn full variant="ghost" onPress={p.onCancel}>
        {s.phase === "hosting" || s.phase === "joined"
          ? "Leave lobby · keep my workout"
          : "Cancel · keep training on my own"}
      </Btn>
    </View>
  );
}

import { t } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { memo, type ReactNode } from "react";
import { Pressable } from "react-native";
import { Avatar } from "@/ui/components/foundation/Avatar";
import { Bar } from "@/ui/components/foundation/Bar";
import { Btn } from "@/ui/components/foundation/Btn";
import { IconBtn } from "@/ui/components/foundation/IconBtn";
import { Pill } from "@/ui/components/foundation/Pill";
import { useToneColours } from "@/ui/components/foundation/tones";
import {
  IconChevronD,
  IconChevronR,
  IconChevronUp,
  iconDefaults,
} from "@/ui/components/icons";
import type { TrainerClient } from "@/domain/models/trainerClient";
import {
  checkInLine,
  type CheckInTone,
} from "@/domain/services/clientRoster.service";
import { AdherenceFigures } from "./AdherencePresenters";
import { BAND_DISPLAY } from "./clientBand";
import { clientFlagText } from "./clientFlagText";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <ClientRow> — a single roster row. Ports the prototype `ClientRowV2`
 * (design-source/screens/coach.jsx:506-538) 1:1: trainer-toned Avatar + name +
 * optional flag pill(s) + "{programLabel · }{lastSeen} ago" subtitle +
 * adherence Bar (tone by band) + "{adh}% · {bandLabel}" caption + chevron.
 *
 * v1 fidelity: `programLabel` is always null (Programs slice not built), so the
 * subtitle renders just "{lastSeen} ago". When `adherence` is null (client has
 * no in-window assignments) the bar + caption are omitted entirely.
 *
 * Coach Mode Phase 8 (invite/QR) — net-new: a `pending` row can be CLIENT-
 * initiated (the athlete redeemed THIS coach's invite code and is awaiting
 * the coach's accept/decline). Core render is UNCHANGED for every other row;
 * a client-initiated pending row additionally gets an "Awaiting your OK"
 * pill + an Accept/Decline button pair (reuses `RequestsPresenter`'s
 * accept/decline shape). Both buttons nest inside this row's outer
 * `Pressable` — standard RN touch-responder negotiation means pressing a
 * button fires ONLY its own `onPress`, never bubbling to the row's
 * navigate-to-detail handler.
 *
 * PER-188 (C8c): the row sits flat on the screen background with a hairline
 * under it (no card); name 15/500; the subtitle is the programme line only
 * (no "2h ago"), then the check-in line — violet "Sun · to review", red
 * "Overdue 3 d", grey "Sun · reviewed".
 */

const TABULAR: ["tabular-nums"] = ["tabular-nums"];

export type ClientRowProps = {
  client: TrainerClient;
  isLast?: boolean;
  onPress: (id: string) => void;
  /** Injected clock for deterministic relative-time tests. Defaults to now. */
  now?: number;
  testID?: string;
  /**
   * Accept a client-initiated pending row (Phase 8). Omit to render the row
   * with no accept/decline affordance regardless of status (e.g. the client
   * side of the app never wires these).
   */
  onAccept?: (relationshipId: string) => void;
  /** Decline a client-initiated pending row (Phase 8). */
  onDecline?: (relationshipId: string) => void;
  /** True while THIS row's accept/decline call is in flight — disables both buttons. */
  busy?: boolean;
  /**
   * PER-151 (C8c): give the row an expand control in place of the chevron.
   * Tapping the row itself still opens the client.
   */
  onToggleExpand?: (id: string) => void;
  /** PER-151: whether the row's area is open. */
  expanded?: boolean;
  /** PER-151: the area shown under the row while it's expanded. */
  expandedArea?: ReactNode;
};

/** PER-188 (C8c): the programmes line; "No programme" when none is live. */
export function buildClientSubtitle(client: TrainerClient): string {
  return client.programLabel ?? t("coach:clients.noProgramme");
}

const CHECK_IN_COLOR: Record<CheckInTone, string> = {
  review: "$accentTrainerBright",
  overdue: "$errorText",
  reviewed: "$text3",
};

function ClientRowBase({
  client,
  isLast = false,
  onPress,
  now = Date.now(),
  testID,
  onAccept,
  onDecline,
  busy = false,
  onToggleExpand,
  expanded = false,
  expandedArea,
}: ClientRowProps) {
  const tones = useToneColours();
  const { color } = usePalette();
  const t = useT();
  // PER-127 (C8c): with the server's per-area adherence, the row shows one
  // figure per tracked area in place of the flags and the blended % bar. A
  // payload without it (an older server or cache), or a pending client (the
  // server sends null and still sends flags), keeps the old look.
  const perArea = client.adherenceByArea != null;
  const display = !perArea && client.band ? BAND_DISPLAY[client.band] : null;
  const subtitle = buildClientSubtitle(client);
  const checkIn = checkInLine(client.checkIn, now);
  // QA-15 (device-QA batch, BRIEF-7): onboarding may not have set a name yet —
  // fall back rather than render a blank row (mirrors CoachYouContainer's
  // "?" initials fallback).
  const displayName = client.name.trim() || t("coach:clients.newClient");
  const needsCoachAccept =
    client.status === "pending" &&
    client.initiatedBy === "client" &&
    client.relationshipId != null &&
    onAccept != null &&
    onDecline != null;

  const open = expanded && onToggleExpand != null;
  const row = (
    <Pressable
      testID={testID}
      onPress={() => onPress(client.id)}
      accessibilityRole="button"
      accessibilityLabel={displayName}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        borderBottomWidth={isLast || open ? 0 : 1}
        borderColor="$border"
        minHeight={44}
      >
        <Avatar initials={client.initials || "?"} size={40} tone="trainer" />

        <View flex={1} minWidth={0}>
          <View
            flexDirection="row"
            alignItems="center"
            gap={6}
            marginBottom={2}
            flexWrap="wrap"
          >
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={15}
              lineHeight={20}
              color="$text"
              numberOfLines={1}
            >
              {displayName}
            </Text>
            {(perArea ? [] : client.flags).map((flag, i) => (
              <Pill key={`${flag.label}-${i}`} tone={flag.tone} size="xs">
                {clientFlagText(flag.label)}
              </Pill>
            ))}
            {needsCoachAccept ? (
              <Pill tone="trainer" size="xs">
                {t("coach:clients.awaiting")}
              </Pill>
            ) : null}
          </View>

          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color="$text3"
            numberOfLines={1}
            testID={testID ? `${testID}-programmes` : undefined}
          >
            {subtitle}
          </Text>
          {checkIn ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              color={CHECK_IN_COLOR[checkIn.tone]}
              numberOfLines={1}
              marginTop={2}
              testID={testID ? `${testID}-checkin` : undefined}
            >
              {checkIn.text}
            </Text>
          ) : null}

          {needsCoachAccept ? (
            <View flexDirection="row" gap={8} marginTop={8}>
              <View flex={1}>
                <Btn
                  variant="filled"
                  tone="trainer"
                  size="sm"
                  full
                  disabled={busy}
                  onPress={() => onAccept!(client.relationshipId!)}
                  testID={testID ? `${testID}-accept` : undefined}
                >
                  {t("coach:requests.accept")}
                </Btn>
              </View>
              <View flex={1}>
                <Btn
                  variant="ghost"
                  tone="error"
                  size="sm"
                  full
                  disabled={busy}
                  onPress={() => onDecline!(client.relationshipId!)}
                  testID={testID ? `${testID}-decline` : undefined}
                >
                  {t("coach:answers.decline")}
                </Btn>
              </View>
            </View>
          ) : null}

          {client.adherence !== null && display !== null ? (
            <View flexDirection="row" alignItems="center" gap={8} marginTop={8}>
              <View flex={1}>
                <Bar
                  pct={client.adherence / 100}
                  color={tones[display.tone].line}
                  height={4}
                  accessibilityLabel={t("coach:row.adherence", {
                    name: displayName,
                    number: client.adherence,
                  })}
                />
              </View>
              <Text
                fontFamily="$mono"
                fontSize={10.5}
                fontWeight="600"
                color={tones[display.tone].text}
                fontVariant={TABULAR}
              >
                {`${client.adherence}% · ${display.label}`}
              </Text>
            </View>
          ) : null}
        </View>

        {perArea ? (
          <AdherenceFigures
            byArea={client.adherenceByArea}
            testID={testID ? `${testID}-adherence` : undefined}
          />
        ) : null}

        {onToggleExpand ? (
          <IconBtn
            tone="ghost"
            size={44}
            icon={
              open ? (
                <IconChevronUp {...iconDefaults({ size: 16 })} />
              ) : (
                <IconChevronD {...iconDefaults({ size: 16 })} />
              )
            }
            onPress={() => onToggleExpand(client.id)}
            accessibilityLabel={t(
              open ? "coach:clients.hideMore" : "coach:clients.showMore",
              { name: displayName },
            )}
            accessibilityState={{ expanded: open }}
            testID={testID ? `${testID}-expand` : undefined}
          />
        ) : (
          <IconChevronR {...iconDefaults({ size: 14 })} color={color.$text3} />
        )}
      </View>
    </Pressable>
  );
  if (!open) return row;
  return (
    <View>
      {row}
      <View
        paddingBottom={14}
        borderBottomWidth={isLast ? 0 : 1}
        borderColor="$border"
        testID={testID ? `${testID}-area` : undefined}
      >
        {expandedArea}
      </View>
    </View>
  );
}

/**
 * spec-12.5 (T-12.5.2): memoised so unchanged rows skip re-render while the
 * ClientsList FlashList recycles. `client`/`now` are stable refs from the
 * container; the callbacks are stable per parent render.
 */
export const ClientRow = memo(ClientRowBase);

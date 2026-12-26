import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { InitialsDisc, SectionHeading } from "@/ui/components/composite";
import { IconMessage } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * The top of a coach's page in Train › Plan (PER-247, canvas T1): the Chat
 * section, one button that opens the thread. Unread messages show the latest
 * in a bubble with a way to reply; once read it is one quiet line. While the
 * thread isn't ready it says so. With Messages off for this athlete there is
 * no Chat: it says who coaches them and for how long.
 */
export type LatestMessage = { preview: string; time: string };

export type CoachPlanHeaderProps = {
  coach: { firstName: string; initials: string; subtitle: string };
  /** Null while the coach has Messages off for this athlete. */
  messages: {
    latest: LatestMessage | null;
    /** How many of the coach's messages the athlete hasn't read. */
    unread: number;
    /** Null until the conversation is ready. */
    onOpen: (() => void) | null;
  } | null;
};

export function CoachPlanHeader({ coach, messages }: CoachPlanHeaderProps) {
  const t = useT();
  const who = coach.firstName.trim();
  if (!messages) return <CoachedBy coach={coach} />;
  const { latest, onOpen } = messages;
  if (!onOpen) {
    return (
      <Section>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          testID="coach-tab-header-line"
        >
          {who
            ? t("coach:header.notReadyNamed", { name: who })
            : t("coach:header.notReady")}
        </Text>
      </Section>
    );
  }
  const unread = latest ? messages.unread : 0;
  const chatTo = who
    ? t("coach:header.chatToNamed", { name: who })
    : t("coach:header.chatTo");
  const label = !latest
    ? t("coach:header.noneSpoken", {
        title: chatTo,
        text: t("coach:header.none"),
      })
    : unread > 0
      ? t("coach:header.latestUnread", {
          title: chatTo,
          unread: t("common:unread", { number: unread }),
          time: latest.time,
          text: latest.preview,
        })
      : t("coach:header.latest", {
          title: chatTo,
          time: latest.time,
          text: latest.preview,
        });
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="coach-tab-messages"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <Section>
        {latest && unread > 0 ? (
          <Unread
            initials={coach.initials}
            latest={latest}
            count={unread}
            reply={
              who
                ? t("coach:header.replyToNamed", { name: who })
                : t("coach:header.replyTo")
            }
          />
        ) : (
          <Quiet
            initials={coach.initials}
            title={latest ? who || t("coach:header.yourCoach") : chatTo}
            time={latest?.time ?? null}
            line={latest?.preview ?? t("coach:header.none")}
          />
        )}
      </Section>
    </Pressable>
  );
}

function Section(p: { children: ReactNode }) {
  const t = useT();
  return (
    <View gap={6} testID="coach-tab-header">
      <SectionHeading title={t("coach:header.chat")} />
      {p.children}
    </View>
  );
}

function Time(p: { children: string }) {
  return (
    <Text
      fontFamily="$mono"
      fontSize={11}
      lineHeight={14}
      color="$text3"
      flexShrink={0}
      testID="coach-tab-messages-time"
    >
      {p.children}
    </Text>
  );
}

function Unread(p: {
  initials: string;
  latest: LatestMessage;
  count: number;
  reply: string;
}) {
  const { color } = usePalette();
  return (
    <View flexDirection="row" gap={12} paddingVertical={6}>
      <InitialsDisc initials={p.initials} size={40} />
      <View flex={1} minWidth={0} gap={10}>
        <View
          alignSelf="flex-start"
          maxWidth="100%"
          backgroundColor="$surface"
          borderRadius={14}
          paddingHorizontal={12}
          paddingVertical={10}
          gap={4}
          testID="coach-tab-messages-bubble"
        >
          <Text
            fontFamily="$body"
            fontSize={14}
            lineHeight={20}
            color="$text"
            numberOfLines={3}
            testID="coach-tab-header-line"
          >
            {p.latest.preview}
          </Text>
          <Time>{p.latest.time}</Time>
        </View>
        <View flexDirection="row" alignItems="center" gap={8}>
          <IconMessage size={16} color={color.$primaryText} />
          <Text
            flexShrink={1}
            fontFamily="$body"
            fontWeight="600"
            fontSize={14}
            lineHeight={20}
            color="$primaryText"
          >
            {p.reply}
          </Text>
          <View
            minWidth={20}
            height={20}
            borderRadius={9999}
            paddingHorizontal={6}
            flexShrink={0}
            alignItems="center"
            justifyContent="center"
            backgroundColor="$primary"
            outlineWidth={1}
            outlineStyle="solid"
            outlineColor="$primaryEdge"
            outlineOffset={-1}
            testID="coach-tab-messages-unread"
          >
            <Text
              fontFamily="$body"
              fontWeight="700"
              fontSize={11}
              lineHeight={20}
              color="$primaryInk"
              allowFontScaling={false}
            >
              {p.count > 99 ? "99+" : String(p.count)}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function Quiet(p: {
  initials: string;
  title: string;
  /** Null before any message; the line may then wrap, to be read in full. */
  time: string | null;
  line: string;
}) {
  const { color } = usePalette();
  const lines = p.time === null ? undefined : 1;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={6}
      minHeight={52}
    >
      <InitialsDisc initials={p.initials} size={40} />
      <View flex={1} minWidth={0} gap={2}>
        <View flexDirection="row" alignItems="baseline" gap={8}>
          <Text
            flex={1}
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            color="$text"
            numberOfLines={lines}
          >
            {p.title}
          </Text>
          {p.time === null ? null : <Time>{p.time}</Time>}
        </View>
        <View flexDirection="row" alignItems="center" gap={8}>
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            numberOfLines={lines}
            testID="coach-tab-header-line"
          >
            {p.line}
          </Text>
          <IconMessage size={16} color={color.$primaryText} />
        </View>
      </View>
    </View>
  );
}

/** Messages off: who coaches them, and since when. Nothing to tap. */
function CoachedBy({ coach }: Pick<CoachPlanHeaderProps, "coach">) {
  const t = useT();
  const who = coach.firstName.trim();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      minHeight={52}
      testID="coach-tab-header"
    >
      <InitialsDisc initials={coach.initials} size={40} />
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          lineHeight={18}
          color="$text"
          accessibilityRole="header"
        >
          {who
            ? t("coach:header.with", { name: who })
            : t("coach:header.yourCoach")}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          numberOfLines={3}
          testID="coach-tab-header-line"
        >
          {coach.subtitle}
        </Text>
      </View>
    </View>
  );
}

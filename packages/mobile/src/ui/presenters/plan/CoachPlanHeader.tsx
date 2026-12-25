import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { InitialsDisc } from "@/ui/components/composite";
import { useT } from "@/ui/hooks/useT";

/**
 * The top of a coach's page in Train › Plan (PER-247, canvas T1): who coaches
 * you and their latest message, which opens the thread. While the thread
 * isn't ready it says so; with Messages off for this athlete it says how long
 * they've been coached instead.
 */
export type LatestMessage = {
  preview: string;
  time: string;
  /** The coach's own words, shown in quotes. */
  quoted: boolean;
};

export type CoachPlanHeaderProps = {
  coach: { firstName: string; initials: string; subtitle: string };
  /** Null while the coach has Messages off for this athlete. */
  messages: {
    latest: LatestMessage | null;
    unread: boolean;
    /** Null until the conversation is ready. */
    onOpen: (() => void) | null;
  } | null;
};

export function CoachPlanHeader({ coach, messages }: CoachPlanHeaderProps) {
  const t = useT();
  const who = coach.firstName.trim();
  const title = who
    ? t("coach:header.with", { name: who })
    : t("coach:header.yourCoach");
  const latest = messages?.onOpen ? messages.latest : null;
  const unread = !!latest && !!messages?.unread;
  const line = !messages
    ? coach.subtitle
    : !messages.onOpen
      ? who
        ? t("coach:header.notReadyNamed", { name: who })
        : t("coach:header.notReady")
      : latest
        ? latest.quoted
          ? t("coach:events.note", { note: latest.preview })
          : latest.preview
        : t("coach:header.none");
  const body = (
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
          accessibilityRole={messages?.onOpen ? undefined : "header"}
        >
          {title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color={latest ? "$text2" : "$text3"}
          numberOfLines={3}
          testID="coach-tab-header-line"
        >
          {line}
        </Text>
      </View>
      {latest ? (
        <View alignItems="flex-end" gap={6}>
          <Text
            fontFamily="$mono"
            fontSize={11}
            lineHeight={14}
            color="$text3"
            testID="coach-tab-messages-time"
          >
            {latest.time}
          </Text>
          {unread ? (
            <View
              width={8}
              height={8}
              borderRadius={9999}
              backgroundColor="$primaryLine"
              testID="coach-tab-messages-unread"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
  if (!messages?.onOpen) return body;
  return (
    <Pressable
      onPress={messages.onOpen}
      accessibilityRole="button"
      accessibilityLabel={
        latest
          ? t(unread ? "coach:header.latestUnread" : "coach:header.latest", {
              title,
              time: latest.time,
              text: latest.preview,
            })
          : who
            ? t("coach:header.messageNamed", { name: who })
            : t("coach:header.message")
      }
      testID="coach-tab-messages"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {body}
    </Pressable>
  );
}

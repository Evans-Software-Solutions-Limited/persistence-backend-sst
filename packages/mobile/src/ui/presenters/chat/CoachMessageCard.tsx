import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

/**
 * PER-136: the athlete Coach tab's latest message (canvas C2e: "Ellie ·
 * Yesterday", the message, a violet dot while unread). Tapping opens the
 * thread. Before the first message it invites one; while the conversation
 * isn't set up yet it says so.
 */
export type CoachMessageCardProps = {
  coachFirstName: string;
  /** The latest message's preview and time, or null before any. */
  latest: { preview: string; time: string } | null;
  unread: number;
  /** False while the coach's conversation isn't ready (no thread yet). */
  available: boolean;
  onOpen(): void;
};

export function CoachMessageCard(p: CoachMessageCardProps) {
  if (!p.available) {
    return (
      <Text
        marginTop={18}
        fontFamily="$body"
        fontSize={12.5}
        color="$text3"
        testID="coach-tab-messages-pending"
      >
        {`Messages with ${p.coachFirstName} open here once your conversation is ready.`}
      </Text>
    );
  }
  return (
    <Pressable
      onPress={p.onOpen}
      accessibilityRole="button"
      accessibilityLabel={
        p.latest
          ? `${p.coachFirstName}, ${p.latest.time}${p.unread > 0 ? ", unread" : ""}: ${p.latest.preview}`
          : `Message ${p.coachFirstName}`
      }
      testID="coach-tab-messages"
    >
      <View
        marginTop={18}
        paddingVertical={14}
        paddingHorizontal={14}
        borderRadius={14}
        backgroundColor="$surface"
        borderWidth={1}
        borderColor="$border2"
        gap={4}
      >
        <View flexDirection="row" alignItems="center" gap={8}>
          <Text
            flex={1}
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerBright"
          >
            {p.latest
              ? `${p.coachFirstName} · ${p.latest.time}`
              : `Messages with ${p.coachFirstName}`}
          </Text>
          {p.unread > 0 ? (
            <View
              width={8}
              height={8}
              borderRadius={9999}
              backgroundColor="$accentTrainer"
              accessibilityLabel="Unread"
              testID="coach-tab-messages-unread"
            />
          ) : null}
        </View>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color={p.latest ? "$text" : "$text3"}
          numberOfLines={3}
        >
          {p.latest ? p.latest.preview : "No messages yet. Say hello."}
        </Text>
      </View>
    </Pressable>
  );
}

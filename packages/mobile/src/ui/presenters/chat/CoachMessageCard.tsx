import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconMessage } from "@/ui/components/icons";
import { coachLabel, coachMention } from "@/domain/models/myCoaching";

/**
 * PER-136: the athlete Coach tab's latest message. Tapping opens the
 * thread. Before the first message it invites one; while the conversation
 * isn't set up yet it says so.
 *
 * PER-180: a plain hairline row, as C2e / C10p draw it: a violet message
 * glyph, "Ellie" (15/500) with "Yesterday" in text3, the message (13.5px,
 * text2) and a violet dot while unread. No card.
 *
 * C2e: under "To fill in" the row continues the list (no top rule); with
 * nothing to fill in it sits under the header with its own top rule, as
 * C2e's first row does. C10p: when "Done" follows, its rule closes the row,
 * so the row draws no bottom rule of its own.
 */
export type CoachMessageCardProps = {
  coachFirstName: string;
  /** The latest message's preview and time, or null before any. */
  latest: { preview: string; time: string } | null;
  unread: number;
  /** False while the coach's conversation isn't ready (no thread yet). */
  available: boolean;
  onOpen(): void;
  /** C2e/C10p: "To fill in" sits right above (default false). */
  afterForms?: boolean;
  /** C10p: "Done" follows, and its rule closes the row (default false). */
  beforeDone?: boolean;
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
        {`Messages with ${coachMention(p.coachFirstName)} open here once your conversation is ready.`}
      </Text>
    );
  }
  const first = !p.afterForms;
  return (
    <Pressable
      onPress={p.onOpen}
      accessibilityRole="button"
      accessibilityLabel={
        p.latest
          ? `${coachLabel(p.coachFirstName)}, ${p.latest.time}${p.unread > 0 ? ", unread" : ""}: ${p.latest.preview}`
          : `Message ${coachMention(p.coachFirstName)}`
      }
      testID="coach-tab-messages"
    >
      <View
        flexDirection="row"
        alignItems="flex-start"
        gap={12}
        marginTop={first ? 18 : 0}
        paddingVertical={12}
        borderTopWidth={first ? 1 : 0}
        borderBottomWidth={p.beforeDone ? 0 : 1}
        borderTopColor="rgba(255,255,255,0.08)"
        borderBottomColor="$border"
        testID="coach-tab-messages-row"
      >
        <View marginTop={2}>
          <IconMessage size={18} color="#A78BFA" />
        </View>
        <View flex={1} minWidth={0} gap={2}>
          <View flexDirection="row" alignItems="baseline" gap={8}>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={15}
              lineHeight={20}
              color="$text"
              numberOfLines={1}
              flexShrink={1}
            >
              {coachLabel(p.coachFirstName)}
            </Text>
            {p.latest ? (
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={20}
                color="$text3"
                testID="coach-tab-messages-time"
              >
                {p.latest.time}
              </Text>
            ) : null}
          </View>
          <Text
            fontFamily="$body"
            fontSize={13.5}
            lineHeight={19}
            color={p.latest ? "$text2" : "$text3"}
            numberOfLines={3}
          >
            {p.latest ? p.latest.preview : "No messages yet. Say hello."}
          </Text>
        </View>
        {p.unread > 0 ? (
          <View
            width={8}
            height={8}
            marginTop={6}
            borderRadius={9999}
            backgroundColor="$accentTrainer"
            accessibilityLabel="Unread"
            testID="coach-tab-messages-unread"
          />
        ) : null}
      </View>
    </Pressable>
  );
}

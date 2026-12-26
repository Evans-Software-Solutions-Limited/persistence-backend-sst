import { Modal, Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import { IconX } from "@/ui/components/icons";
import type { NewMessageTarget } from "@/domain/services/chat.service";
import { ChatAvatar } from "./ChatInboxPresenter";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-192: the C6c "New message" (+) sheet. One row per client the coach
 * can write to; tapping a row opens that client's thread.
 */
export type ChatNewMessagePresenterProps = {
  visible: boolean;
  targets: readonly NewMessageTarget[];
  onPick(channelId: string): void;
  onClose(): void;
};

export function ChatNewMessagePresenter(p: ChatNewMessagePresenterProps) {
  const t = useT();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={p.visible}
      animationType="slide"
      transparent
      onRequestClose={p.onClose}
    >
      <View
        flex={1}
        backgroundColor={pick("rgba(5,6,10,0.62)", color.$scrim)}
        justifyContent="flex-end"
      >
        <View
          maxHeight="80%"
          backgroundColor="$surface"
          borderTopLeftRadius={28}
          borderTopRightRadius={28}
          paddingTop={14}
          paddingHorizontal={20}
          paddingBottom={insets.bottom + 16}
          testID="chat-new-message"
        >
          <View flexDirection="row" alignItems="center" marginBottom={8}>
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="700"
              fontSize={20}
              color="$text"
              accessibilityRole="header"
            >
              {t("together:chat.new.title")}
            </Text>
            <Pressable
              onPress={p.onClose}
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              hitSlop={8}
              testID="chat-new-message-close"
            >
              <IconX size={18} color={color.$text2} />
            </Pressable>
          </View>
          <ScrollView>
            {p.targets.length === 0 ? (
              <Text
                marginTop={8}
                fontFamily="$body"
                fontSize={13.5}
                lineHeight={19}
                color="$text3"
                testID="chat-new-message-empty"
              >
                {t("together:chat.new.empty")}
              </Text>
            ) : (
              p.targets.map((target) => (
                <Pressable
                  key={target.channelId}
                  onPress={() => p.onPick(target.channelId)}
                  accessibilityRole="button"
                  accessibilityLabel={t("together:chat.new.to", {
                    name: target.name,
                  })}
                  testID={`chat-new-message-${target.channelId}`}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={10}
                    paddingVertical={10}
                    borderBottomWidth={1}
                    borderBottomColor="$border"
                  >
                    <ChatAvatar
                      initials={target.initials}
                      size={40}
                      toneId={target.otherPartyId}
                    />
                    <Text
                      flex={1}
                      numberOfLines={1}
                      fontFamily="$body"
                      fontWeight="600"
                      fontSize={14}
                      color="$text"
                    >
                      {target.name}
                    </Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

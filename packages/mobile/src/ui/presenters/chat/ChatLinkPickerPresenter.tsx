import { Modal, Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import { IconX } from "@/ui/components/icons";
import type { ChatLink, ChatLinkKind } from "@/domain/models/chat";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-136: pick a workout, meal plan or form to link in a message (the
 * coach's composer). One section per kind; tapping a row attaches it.
 */
export type LinkPickerSection = {
  kind: Exclude<ChatLinkKind, "finished_workout">;
  title: string;
  items: { id: string; title: string }[];
};

export type ChatLinkPickerPresenterProps = {
  visible: boolean;
  sections: readonly LinkPickerSection[];
  onPick(link: ChatLink): void;
  onClose(): void;
  /** The sheet's title; "Add a link" by default ("Send a workout", PER-192). */
  title?: string;
};

export function ChatLinkPickerPresenter(p: ChatLinkPickerPresenterProps) {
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
          testID="chat-link-picker"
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
              {p.title ?? t("together:chat.picker.title")}
            </Text>
            <Pressable
              onPress={p.onClose}
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              hitSlop={8}
              testID="chat-link-picker-close"
            >
              <IconX size={18} color={color.$text2} />
            </Pressable>
          </View>
          <ScrollView>
            {p.sections.map((s) => (
              <View key={s.kind} marginTop={14}>
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={11}
                  letterSpacing={2}
                  color="$text3"
                  textTransform="uppercase"
                >
                  {s.title}
                </Text>
                {s.items.length === 0 ? (
                  <Text
                    marginTop={8}
                    fontFamily="$body"
                    fontSize={13}
                    color="$text3"
                    testID={`chat-link-picker-empty-${s.kind}`}
                  >
                    {t(`together:chat.picker.none.${s.kind}`)}
                  </Text>
                ) : (
                  s.items.map((item) => (
                    <Pressable
                      key={item.id}
                      onPress={() =>
                        p.onPick({
                          kind: s.kind,
                          id: item.id,
                          title: item.title,
                        })
                      }
                      accessibilityRole="button"
                      testID={`chat-link-pick-${s.kind}-${item.id}`}
                    >
                      <View
                        paddingVertical={12}
                        borderBottomWidth={1}
                        borderBottomColor="$border"
                      >
                        <Text fontFamily="$body" fontSize={15} color="$text">
                          {item.title}
                        </Text>
                      </View>
                    </Pressable>
                  ))
                )}
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

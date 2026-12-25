import type { ComponentType } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { Language } from "@persistence/i18n";

import { BottomSheet } from "@/ui/components/foundation";
import { IconCopy, IconFlag, IconLanguage } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

const useTones = themed(({ color }) => ({
  cyan: { color: color.$primaryText, backgroundColor: color.$primaryDim },
  orange: { color: color.$emberText, backgroundColor: color.$emberDim },
}));

function Option(p: {
  icon: ComponentType<{ size?: number; color?: string }>;
  tone: { color: string; backgroundColor: string };
  title: string;
  note?: string;
  first?: boolean;
  onPress(): void;
  testID: string;
}) {
  const Icon = p.icon;
  const { line } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.note ? `${p.title}. ${p.note}` : p.title}
      testID={p.testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        minHeight={52}
        paddingVertical={12}
        borderTopWidth={p.first ? 0 : 1}
        borderTopColor={line(0.07)}
      >
        <View
          width={36}
          height={36}
          borderRadius={10}
          alignItems="center"
          justifyContent="center"
          backgroundColor={p.tone.backgroundColor}
        >
          <Icon size={18} color={p.tone.color} />
        </View>
        <View flex={1}>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            color="$text"
          >
            {p.title}
          </Text>
          {p.note ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {p.note}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/**
 * M3 (PER-246): what holding a translated message offers. "Copy" takes the
 * text on screen, so it says which one that is.
 */
export function ChatTranslationSheet(p: {
  visible: boolean;
  /** What the message was written in, when we have a name for it. */
  from: Language | null;
  /** The sender's first name, if they have one. */
  name: string | null;
  showsOriginal: boolean;
  onClose(): void;
  onToggleOriginal(): void;
  onCopy(): void;
  onReport(): void;
}) {
  const t = useT();
  const tones = useTones();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      height="content"
      contentPadding={{ top: 4, bottom: 30 }}
      testID="chat-translation-sheet"
    >
      <View accessibilityLabel={t("together:chat.translation.options")}>
        <Option
          first
          icon={IconLanguage}
          tone={tones.cyan}
          title={
            p.showsOriginal
              ? t("together:chat.translation.showTranslation")
              : t("together:chat.translation.showOriginal")
          }
          note={
            p.showsOriginal || !p.from || !p.name
              ? undefined
              : t(`together:chat.translation.written.${p.from}`, {
                  name: p.name,
                })
          }
          onPress={p.onToggleOriginal}
          testID="chat-translation-swap"
        />
        <Option
          icon={IconCopy}
          tone={tones.cyan}
          title={
            p.showsOriginal
              ? t("together:chat.translation.copyOriginal")
              : t("together:chat.translation.copyTranslation")
          }
          onPress={p.onCopy}
          testID="chat-translation-copy"
        />
        <Option
          icon={IconFlag}
          tone={tones.orange}
          title={t("together:chat.translation.report")}
          note={
            p.name
              ? t("together:chat.translation.reportNote", { name: p.name })
              : t("together:chat.translation.reportNoteUnnamed")
          }
          onPress={p.onReport}
          testID="chat-translation-report"
        />
      </View>
    </BottomSheet>
  );
}

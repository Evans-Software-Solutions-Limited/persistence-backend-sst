import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconPlay } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * K3b (PER-214): the Next session hero at the top of the client's Training
 * tab. "Next" stands where the canvas draws "Next · Thu 07:00": assigned
 * programme work has no dates (product rule), only programme order.
 */
export type ClientNextSessionPresenterProps = {
  /** Next's workout name ("Upper B"). */
  name: string;
  /** "Lean bulk · week 6 · 7 exercises". */
  line: string;
  onStartSession: () => void;
  onQuickEdit: () => void;
};

export function ClientNextSessionPresenter({
  name,
  line,
  onStartSession,
  onQuickEdit,
}: ClientNextSessionPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View
      borderTopWidth={1}
      borderColor="$border2"
      paddingTop={16}
      paddingBottom={6}
      gap={10}
      testID="client-next-session"
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={12.5}
        color="$accentTrainerBright"
        testID="client-next-session-eyebrow"
      >
        {t("coach:nextSession.next")}
      </Text>
      <Text
        fontFamily="$display"
        fontWeight="800"
        fontSize={21}
        color="$text"
        accessibilityRole="header"
        numberOfLines={1}
        testID="client-next-session-name"
      >
        {name}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={13}
        lineHeight={18}
        color="$text3"
        testID="client-next-session-line"
      >
        {line}
      </Text>
      <View flexDirection="row" gap={8}>
        <Pressable
          onPress={onStartSession}
          accessibilityRole="button"
          accessibilityLabel={t("coach:nextSession.startNamed", { name })}
          style={{ flex: 3 }}
          testID="client-next-session-start"
        >
          <View
            testID="client-next-session-start-face"
            minHeight={44}
            borderRadius={14}
            backgroundColor="$accentTrainer"
            outlineStyle="solid"
            outlineWidth={1}
            outlineColor="$accentTrainerEdge"
            outlineOffset={-1}
            flexDirection="row"
            alignItems="center"
            justifyContent="center"
            gap={8}
          >
            <IconPlay size={16} color={color.$accentTrainerInk} />
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={14}
              color="$accentTrainerInk"
            >
              {t("coach:nextSession.start")}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={onQuickEdit}
          accessibilityRole="button"
          accessibilityLabel={t("coach:nextSession.editNamed", { name })}
          style={{ flex: 2 }}
          testID="client-next-session-quick-edit"
        >
          <View
            testID="client-next-session-quick-edit-face"
            minHeight={44}
            borderRadius={14}
            borderWidth={1}
            borderColor="$border3"
            alignItems="center"
            justifyContent="center"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={14}
              color="$text"
            >
              {t("coach:nextSession.edit")}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

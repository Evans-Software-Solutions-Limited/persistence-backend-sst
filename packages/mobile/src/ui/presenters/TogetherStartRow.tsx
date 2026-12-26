import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconUsers } from "@/ui/components/icons";
import { TogetherPill } from "./TogetherPill";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/**
 * Reviewed entry.jsx: the same slim activation strip before and during a
 * workout. `flat` is the open workout's look (PER-261, canvas FW1): one line
 * above and no box. The Together lobby keeps the box.
 */
export function TogetherStartRow({
  detail,
  onStart,
  flat = false,
}: {
  detail: string;
  onStart(): void;
  flat?: boolean;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View paddingHorizontal={16} testID="together-workout-row">
      <View
        flexDirection="row"
        alignItems="center"
        gap={8}
        minHeight={44}
        {...(flat
          ? { borderTopWidth: 1, borderColor: "$border2" }
          : {
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: "$border",
              backgroundColor: "$surface",
            })}
        testID="together-workout-strip"
      >
        <IconUsers size={16} color={color.$text2} />
        <Text
          flex={1}
          fontFamily="$body"
          fontSize={12}
          lineHeight={16}
          color="$text3"
        >
          <Text fontFamily="$display" fontWeight="600" color="$text">
            {t("together:title")}
          </Text>
          {" · "}
          {detail}
        </Text>
        {flat ? (
          <FlatStart label={t("together:start.action")} onPress={onStart} />
        ) : (
          <TogetherPill
            tone="primary"
            onPress={onStart}
            testID="together-start"
          >
            {t("together:start.action")}
          </TogetherPill>
        )}
      </View>
    </View>
  );
}

/** A quiet Start: the page's own Start button is the loud one. */
function FlatStart(p: { label: string; onPress(): void }) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: false }}
      testID="together-start"
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View
        minHeight={28}
        paddingHorizontal={12}
        borderRadius={9999}
        borderWidth={1}
        borderColor="$primaryGlow"
        backgroundColor="$primaryDim"
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={12}
          color="$primaryText"
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

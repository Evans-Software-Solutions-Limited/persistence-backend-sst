import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { useT } from "@/ui/hooks/useT";

/**
 * PER-151: a slot in the C3 / C3.1 / C8 frames (K · Balanced pass) that
 * another ticket fills (PER-127 adherence, PER-128 AI summary, PER-142
 * muscle map, …). A filled slot replaces the whole placeholder, heading
 * included, so the filling ticket draws its own heading as the canvas does.
 * An empty slot shows the section's title, a neutral line and (at most) one
 * link, in the dashed "In development" style the Coach tab already uses.
 */
export function FrameSlot(p: {
  id: string;
  title: string;
  content?: ReactNode;
  /** The ticket that fills it, named in the neutral line. */
  ticket?: string;
  link?: { label: string; onPress: () => void };
}) {
  const t = useT();
  if (p.content != null) return <>{p.content}</>;
  return (
    <View
      paddingVertical={12}
      paddingHorizontal={14}
      borderRadius={12}
      borderWidth={1}
      borderStyle="dashed"
      borderColor="$border3"
      gap={2}
      testID={`slot-${p.id}`}
    >
      <View flexDirection="row" alignItems="center" gap={8}>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          color="$text2"
          accessibilityRole="header"
        >
          {p.title}
        </Text>
        {p.link ? (
          <Pressable
            onPress={p.link.onPress}
            accessibilityRole="link"
            hitSlop={12}
            testID={`slot-${p.id}-link`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color="$accentTrainerText"
            >
              {p.link.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Text fontFamily="$body" fontSize={12} color="$text3">
        {p.ticket
          ? t("coach:slot.ticket", { ticket: p.ticket })
          : t("coach:slot.notYet")}
      </Text>
    </View>
  );
}

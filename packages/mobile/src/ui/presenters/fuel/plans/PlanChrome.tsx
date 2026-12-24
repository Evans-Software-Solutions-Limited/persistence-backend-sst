import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconX } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

/** Shared pieces of the plan sheets and pages (PER-133). Pure. */

function RoundIconBtn({
  label,
  onPress,
  children,
  testID,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        backgroundColor="rgba(255,255,255,0.06)"
        borderWidth={1}
        borderColor="rgba(255,255,255,0.08)"
        alignItems="center"
        justifyContent="center"
      >
        {children}
      </View>
    </Pressable>
  );
}

export function CloseBtn({
  onPress,
  testID,
}: {
  onPress: () => void;
  testID?: string;
}) {
  const t = useT();
  return (
    <RoundIconBtn label={t("close")} onPress={onPress} testID={testID}>
      <IconX size={20} color="#F4F4F8" />
    </RoundIconBtn>
  );
}

export function Chip({
  label,
  icon,
  onPress,
  height = 32,
  selected = false,
  accessibilityLabel,
  testID,
}: {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  height?: number;
  selected?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      testID={testID}
    >
      <View
        height={height}
        paddingHorizontal={12}
        borderRadius={9999}
        borderWidth={1}
        borderColor={selected ? "rgba(34,211,238,0.55)" : "$border2"}
        backgroundColor={selected ? "rgba(34,211,238,0.10)" : "$surface"}
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        {icon}
        <Text
          fontFamily="$body"
          fontSize={12}
          fontWeight="600"
          color={selected ? "$primary" : "$text2"}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/** The uppercase section label ("Start from", "History"). */
export function Eyebrow({
  children,
  marginTop = 0,
}: {
  children: string;
  marginTop?: number;
}) {
  return (
    <Text
      fontFamily="$display"
      fontSize={12}
      fontWeight="600"
      letterSpacing={3}
      textTransform="uppercase"
      color="$text3"
      marginTop={marginTop}
    >
      {children}
    </Text>
  );
}

/**
 * The title inside a `height="content"` sheet. `<BottomSheet>` only draws
 * its own title for scrolling sheets, so short sheets draw it here (canvas:
 * 700 22px).
 */
export function SheetTitle({
  children,
  size = 22,
}: {
  children: string;
  size?: number;
}) {
  return (
    <Text
      fontFamily="$body"
      fontSize={size}
      lineHeight={size + 6}
      fontWeight="700"
      color="$text"
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

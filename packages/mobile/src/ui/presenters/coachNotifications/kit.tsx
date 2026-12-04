import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconBack, IconWifiOff } from "@/ui/components/icons";

/**
 * Small shared pieces for the iPhone coach Today (C2b), Notifications
 * (C10k/l) and notification settings (C6e) — PER-131 part 2. Values follow
 * the canvas's K · Balanced pass, as the Messages screens do (PER-136).
 */

export function Chip(p: {
  label: string;
  count?: number;
  on: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: p.on }}
      accessibilityLabel={
        p.count !== undefined ? `${p.label}, ${p.count}` : p.label
      }
      hitSlop={{ top: 5, bottom: 5 }}
      testID={p.testID}
    >
      <View
        height={34}
        paddingHorizontal={13}
        borderRadius={9999}
        borderWidth={1}
        borderColor={p.on ? "$accentTrainer" : "$border2"}
        backgroundColor={p.on ? "$accentTrainerDim" : "$surface"}
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color={p.on ? "$text" : "$text2"}
        >
          {p.label}
        </Text>
        {p.count !== undefined ? (
          <Text
            fontFamily="$mono"
            fontWeight="600"
            fontSize={12}
            color={p.on ? "$accentTrainerBright" : "$text3"}
          >
            {p.count}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function Initials(p: { initials: string; size?: number }) {
  const size = p.size ?? 40;
  return (
    <View
      width={size}
      height={size}
      borderRadius={9999}
      backgroundColor="$accentTrainerDim"
      alignItems="center"
      justifyContent="center"
    >
      <Text
        fontFamily="$body"
        fontWeight="700"
        fontSize={13}
        color="$accentTrainerBright"
      >
        {p.initials}
      </Text>
    </View>
  );
}

/** "Offline · showing … as of 08:12", or any other line above a list. */
export function NoteLine(p: {
  text: string;
  tone?: "info" | "error";
  testID: string;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      marginTop={10}
      paddingVertical={10}
      paddingHorizontal={12}
      borderRadius={12}
      backgroundColor="$surface"
      testID={p.testID}
    >
      {p.tone === "error" ? null : <IconWifiOff size={14} color="#8A8A98" />}
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={12.5}
        color={p.tone === "error" ? "$error" : "$text2"}
      >
        {p.text}
      </Text>
    </View>
  );
}

export function BackButton(p: {
  label: string;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`Back to ${p.label}`}
      testID={p.testID}
    >
      <View flexDirection="row" alignItems="center" gap={4} paddingVertical={6}>
        <IconBack size={18} color="#C2C2CE" />
        <Text fontFamily="$body" fontSize={13.5} color="$text2">
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * The page title. `lg` is the canvas `.h1` (34/40, PER-187) that C10k and
 * C6e use; the default stays 30/36 for the other screens.
 */
export function Title(p: { children: string; size?: "lg" }) {
  const lg = p.size === "lg";
  return (
    <Text
      fontFamily="$display"
      fontWeight="800"
      fontSize={lg ? 34 : 30}
      lineHeight={lg ? 40 : 36}
      letterSpacing={lg ? -1 : -0.8}
      color="$text"
      accessibilityRole="header"
    >
      {p.children}
    </Text>
  );
}

export function Eyebrow(p: { children: string; color?: string }) {
  return (
    <Text
      fontFamily="$display"
      fontSize={10.5}
      fontWeight="600"
      letterSpacing={1.7}
      textTransform="uppercase"
      color={p.color ?? "$text3"}
    >
      {p.children}
    </Text>
  );
}

/** A 44pt round header button (canvas `.ibtn`), optionally with a badge. */
export function HeaderIcon(p: {
  label: string;
  onPress(): void;
  testID: string;
  tone?: "ghost" | "trainer";
  badge?: number;
  children: ReactNode;
}) {
  const trainer = p.tone === "trainer";
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      hitSlop={4}
      testID={p.testID}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        borderWidth={1}
        borderColor={trainer ? "rgba(167,139,250,0.4)" : "$border"}
        backgroundColor={
          trainer ? "rgba(167,139,250,0.14)" : "rgba(255,255,255,0.06)"
        }
        alignItems="center"
        justifyContent="center"
        testID={`${p.testID}-circle`}
      >
        {p.children}
        {p.badge && p.badge > 0 ? (
          <View
            position="absolute"
            top={-3}
            right={-3}
            minWidth={18}
            height={18}
            paddingHorizontal={5}
            borderRadius={9999}
            backgroundColor="$accentTrainer"
            alignItems="center"
            justifyContent="center"
            testID={`${p.testID}-badge`}
          >
            <Text
              fontFamily="$mono"
              fontWeight="700"
              fontSize={10}
              color="$accentTrainerInk"
            >
              {p.badge > 99 ? "99+" : p.badge}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

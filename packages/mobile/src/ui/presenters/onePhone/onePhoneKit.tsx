import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import { isSoon, timeLeft } from "./onePhoneCopy";
import { useT } from "@/ui/hooks/useT";
import { buttonHeight } from "@/shared/utils/fitWord";

/** The canvas "One phone · PER-252" pieces shared by its screens (PER-254). */

/** Row hairline, `rgba(255,255,255,.07)` in dark. */
export const useHairline = themed(({ line }) => line(0.07));

/** Canvas `.lead`. */
export function Lead({ children }: { children: string }) {
  return (
    <Text fontFamily="$body" fontSize={14} lineHeight={21} color="$text2">
      {children}
    </Text>
  );
}
/** Canvas `.s`. */
export function Small({ children }: { children: string }) {
  return (
    <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
      {children}
    </Text>
  );
}
/** Canvas `.t`. */
export function RowTitle(p: { children: string; danger?: boolean }) {
  return (
    <Text
      fontFamily="$display"
      fontWeight="600"
      fontSize={14}
      lineHeight={18}
      color={p.danger ? "$errorText" : "$text"}
    >
      {p.children}
    </Text>
  );
}
/** A failed action, read out. */
export function Notice({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <Text
      fontFamily="$body"
      fontSize={12}
      lineHeight={17}
      color="$warningText"
      accessibilityRole="alert"
    >
      {children}
    </Text>
  );
}
/** 700 22/28 sheet heading. */
export function SheetHeading({ children }: { children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontWeight="700"
      fontSize={22}
      lineHeight={28}
      letterSpacing={-0.5}
      color="$text"
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

/** Canvas `.rw`: a flat row, hairline above every one but the first. */
export function FlatRow(p: {
  first?: boolean;
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  danger?: boolean;
  onPress?(): void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const hairline = useHairline();
  const row = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={11}
      minHeight={44}
      borderTopWidth={p.first ? 0 : 1}
      borderColor={hairline}
      testID={p.onPress ? undefined : p.testID}
    >
      {p.leading}
      <View flex={1} gap={2}>
        <RowTitle danger={p.danger}>{p.title}</RowTitle>
        {!!p.subtitle && <Small>{p.subtitle}</Small>}
      </View>
      {p.trailing}
    </View>
  );
  if (!p.onPress) return row;
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel={
        p.accessibilityLabel ?? [p.title, p.subtitle].filter(Boolean).join(". ")
      }
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed || p.disabled ? 0.6 : 1 })}
    >
      {row}
    </Pressable>
  );
}

/** 36pt r10 icon tile that leads a row. */
export function IconTile(p: { children: ReactNode; danger?: boolean }) {
  return (
    <View
      width={36}
      height={36}
      borderRadius={10}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
      backgroundColor={p.danger ? "$errorDim" : "$surface2"}
    >
      {p.children}
    </View>
  );
}

/** Canvas `.chip`: cyan while there's time, amber under six hours. */
export function TimeChip(p: { expiresAt: string; now: number }) {
  const soon = isSoon(p.expiresAt, p.now);
  const { color, edge, wash } = usePalette();
  const accent = soon ? "ember" : "primary";
  return (
    <View
      paddingVertical={6}
      paddingHorizontal={9}
      borderRadius={999}
      borderWidth={1}
      flexShrink={0}
      style={{
        borderColor: edge(accent, soon ? 0.45 : 0.4),
        backgroundColor: wash(accent, soon ? 0.08 : 0.06),
      }}
      testID={soon ? "one-phone-time-soon" : "one-phone-time"}
    >
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={11}
        lineHeight={11}
        style={{ color: soon ? color.$emberText : color.$primaryText }}
      >
        {timeLeft(p.expiresAt, p.now)}
      </Text>
    </View>
  );
}

/** Canvas `.ghost`: a 48pt text button. */
export function GhostBtn(p: {
  children: string;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed || p.disabled ? 0.5 : 1 })}
    >
      <View {...buttonHeight(48)} alignItems="center" justifyContent="center">
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          lineHeight={18}
          color="$text2"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

/** A 52pt button in one solid colour, rimmed in light, with dark ink (`.btn.err`, "Use 5"). */
export function SolidBtn(p: {
  children: string;
  fill: string;
  rim: string;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
      style={({ pressed }) => ({
        opacity: p.disabled ? 0.45 : pressed ? 0.85 : 1,
        alignSelf: "stretch",
      })}
    >
      <View
        {...buttonHeight(52)}
        borderRadius={14}
        alignItems="center"
        justifyContent="center"
        style={{
          backgroundColor: p.fill,
          outlineStyle: "solid",
          outlineWidth: 1,
          outlineOffset: -1,
          outlineColor: p.rim,
        }}
      >
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={15}
          lineHeight={18}
          color="$ink"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas `.foot`: the pinned actions. */
export function Footer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      paddingTop={12}
      paddingHorizontal={16}
      style={{ paddingBottom: Math.max(insets.bottom, 12) }}
      gap={6}
      borderTopWidth={1}
      borderColor="$border"
      backgroundColor="$bg"
    >
      {children}
    </View>
  );
}

/** The result pages (P9, P12, P13): a circle, a big title, a line or two. */
export function ResultScreen(p: {
  icon: ReactNode;
  success?: boolean;
  eyebrow?: ReactNode;
  title: string;
  lead?: string;
  note?: string;
  footer: ReactNode;
  onBack?(): void;
  testID?: string;
}) {
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      onBack={p.onBack}
      backLabel={t("together:back.together")}
      testID={p.testID}
    >
      <View flex={1} justifyContent="center" gap={14} paddingHorizontal={28}>
        <View
          width={56}
          height={56}
          borderRadius={999}
          alignItems="center"
          justifyContent="center"
          backgroundColor={p.success ? "$successDim" : "$surface"}
          borderWidth={p.success ? 0 : 1}
          borderColor="$border2"
        >
          {p.icon}
        </View>
        {p.eyebrow}
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={30}
          lineHeight={36}
          letterSpacing={-1}
          color="$text"
          accessibilityRole="header"
        >
          {p.title}
        </Text>
        {!!p.lead && <Lead>{p.lead}</Lead>}
        {!!p.note && <Small>{p.note}</Small>}
      </View>
      <Footer>{p.footer}</Footer>
    </ScreenShell>
  );
}

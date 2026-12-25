import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

/** PER-262: the small controls the client workout screen and sheets share. */

/** The canvas's colours for a row's second line, softer than the tokens. */
export const LINE_COLOR = {
  last: "$text3",
  /** Fewer reps than planned. Never gold, which is for records. */
  short: "#FDBA74",
  was: "$accentTrainerBright",
} as const;

/** "Sam's version": the client has their own copy (the canvas's `.pl.plV`). */
export function VersionPill(p: { children: string; testID?: string }) {
  return (
    <View
      minHeight={22}
      paddingHorizontal={8}
      paddingVertical={3}
      borderRadius={9999}
      backgroundColor="rgba(167,139,250,0.14)"
      justifyContent="center"
      testID={p.testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={11}
        color="$accentTrainerBright"
      >
        {p.children}
      </Text>
    </View>
  );
}

/** A 44pt round button: swap, and the steppers' − and +. */
export function RoundButton(p: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  children: ReactNode;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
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
        opacity={p.disabled ? 0.4 : 1}
      >
        {p.children}
      </View>
    </Pressable>
  );
}

/** A violet line of text that acts. */
export function TextLink(p: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      style={{
        minHeight: 44,
        justifyContent: "center",
        alignSelf: "flex-start",
      }}
      testID={p.testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={13}
        lineHeight={18}
        color="$accentTrainer"
      >
        {p.label}
      </Text>
    </Pressable>
  );
}

/** A sheet's own title and the line under it, as the canvas draws them. */
export function SheetTitle(p: {
  title: string;
  children?: ReactNode;
  testID: string;
}) {
  return (
    <View gap={4}>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={20}
        lineHeight={26}
        color="$text"
        accessibilityRole="header"
        testID={p.testID}
      >
        {p.title}
      </Text>
      {p.children}
    </View>
  );
}

/** The grey line under a sheet's title. */
export function SheetLine(p: { children: ReactNode; testID?: string }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      testID={p.testID}
    >
      {p.children}
    </Text>
  );
}

/** One choice: a round mark for one of several, a square one for a tick. */
export function ChoiceRow(p: {
  kind: "radio" | "checkbox";
  on: boolean;
  title: string;
  detail: string;
  onPress: () => void;
  disabled?: boolean;
  /** The last row has no line under it. */
  last?: boolean;
  testID: string;
}) {
  const radio = p.kind === "radio";
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole={p.kind}
      accessibilityState={{ checked: p.on, disabled: !!p.disabled }}
      accessibilityLabel={p.detail ? `${p.title}, ${p.detail}` : p.title}
      testID={p.testID}
    >
      <View
        flexDirection="row"
        alignItems="flex-start"
        gap={12}
        minHeight={44}
        paddingVertical={14}
        borderBottomWidth={p.last ? 0 : 1}
        borderColor="$border"
        opacity={p.disabled ? 0.5 : 1}
      >
        <View
          width={22}
          height={22}
          borderRadius={radio ? 9999 : 6}
          borderWidth={2}
          borderColor={p.on ? "$accentTrainer" : "$text4"}
          backgroundColor={!radio && p.on ? "$accentTrainer" : "transparent"}
          alignItems="center"
          justifyContent="center"
        >
          {p.on && radio ? (
            <View
              width={10}
              height={10}
              borderRadius={9999}
              backgroundColor="$accentTrainer"
            />
          ) : p.on ? (
            <Text fontSize={12} lineHeight={16} color="$accentTrainerInk">
              ✓
            </Text>
          ) : null}
        </View>
        <View flex={1} minWidth={0} gap={2}>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={15}
            lineHeight={20}
            color="$text"
          >
            {p.title}
          </Text>
          {p.detail ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$text3"
            >
              {p.detail}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

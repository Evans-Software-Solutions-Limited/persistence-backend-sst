import type { ComponentType, ReactNode } from "react";
import { Pressable, View as NativeView } from "react-native";
import { Text, View } from "@tamagui/core";

import { themed, usePalette } from "@/ui/theme/ColourMode";
import { PALETTES } from "@/ui/theme/palette";
import { IconChevronR, IconPlay } from "../icons";
import { buttonHeight, fitWord } from "@/shared/utils/fitWord";
import { useSwipeRowAccessibility } from "./SwipeToRemove";

/**
 * The flat layout shared by Home, Gyms, Together and the coach screens
 * (PER-247, canvas page "Content · no tiles"): sections open with an 18pt
 * heading, rows sit straight on the page between hairlines, and an action in
 * a row is plain coloured text. No cards.
 */

export type FlatTone =
  | "primary"
  | "trainer"
  | "gold"
  | "ember"
  | "danger"
  | "success"
  | "neutral"
  | "muted";

const useInk = themed(
  ({ color }): Record<FlatTone, string> => ({
    primary: color.$primaryText,
    trainer: color.$accentTrainerText,
    gold: color.$goldText,
    ember: color.$emberText,
    danger: color.$errorText,
    success: color.$successText,
    neutral: color.$text2,
    muted: color.$text3,
  }),
);

const useFill = themed(
  ({ color, pick, wash }): Record<FlatTone, string> => ({
    primary: color.$primaryDim,
    trainer: wash("accentTrainer", 0.14),
    gold: wash("gold", 0.12),
    ember: wash("ember", 0.12),
    danger: pick("rgba(248,113,113,0.10)", wash("error", 0.1)),
    success: wash("success", 0.12),
    neutral: color.$surface2,
    muted: color.$surface2,
  }),
);

/** For files not converted to light yet; the others use the hook. */
export const FLAT_HAIRLINE = PALETTES.dark.line(0.07);
export const useFlatHairline = themed(({ line }) => line(0.07));

/** Canvas `.fh`: heading, optional count or note, optional link. */
export function SectionHeading(p: {
  title: string;
  /** Mono text beside the title: a count, "2 due today", "October". */
  meta?: string | number | null;
  link?: {
    label: string;
    onPress(): void;
    tone?: FlatTone;
    disabled?: boolean;
    accessibilityLabel?: string;
    testID?: string;
  } | null;
  /** Plain text on the right, where there is no link. */
  note?: ReactNode;
  testID?: string;
}) {
  const inks = useInk();
  return (
    <View
      flexDirection="row"
      alignItems="baseline"
      justifyContent="space-between"
      gap={8}
      testID={p.testID}
    >
      <Text
        flex={1}
        fontFamily="$display"
        fontWeight="700"
        fontSize={18}
        lineHeight={22}
        letterSpacing={-0.3}
        color="$text"
        accessibilityRole="header"
      >
        {p.title}
        {p.meta !== undefined && p.meta !== null ? (
          <Text
            fontFamily="$mono"
            fontWeight="500"
            fontSize={12}
            letterSpacing={0}
            color="$text3"
          >
            {` ${p.meta}`}
          </Text>
        ) : null}
      </Text>
      {p.link ? (
        <Pressable
          onPress={p.link.onPress}
          disabled={p.link.disabled}
          accessibilityRole="button"
          accessibilityLabel={p.link.accessibilityLabel}
          accessibilityState={{ disabled: !!p.link.disabled }}
          hitSlop={14}
          testID={p.link.testID}
        >
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            style={{
              color:
                inks[p.link.disabled ? "muted" : (p.link.tone ?? "primary")],
            }}
          >
            {p.link.label}
          </Text>
        </Pressable>
      ) : (
        (p.note ?? null)
      )}
    </View>
  );
}

/** Canvas `.sub2`: second-level tabs under a header, underlined in grey. */
export function SubTabs<T extends string>(p: {
  options: readonly T[];
  value: T;
  onChange(value: T): void;
  testID?: string;
}) {
  const { color } = usePalette();
  const hairline = useFlatHairline();
  return (
    <View
      flexDirection="row"
      gap={18}
      paddingHorizontal={16}
      borderBottomWidth={1}
      accessibilityRole="tablist"
      style={{ borderBottomColor: hairline }}
      testID={p.testID}
    >
      {p.options.map((option) => {
        const on = option === p.value;
        return (
          <Pressable
            key={option}
            onPress={() => p.onChange(option)}
            accessibilityRole="tab"
            accessibilityLabel={option}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 3, bottom: 3, left: 8, right: 8 }}
          >
            <View
              height={38}
              justifyContent="center"
              borderBottomWidth={1.5}
              style={{
                borderBottomColor: on ? color.$text2 : "transparent",
              }}
            >
              <Text
                fontFamily="$display"
                fontWeight={on ? "600" : "500"}
                fontSize={13}
                color={on ? "$text2" : "$text3"}
              >
                {option}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

type GlyphProps = { size?: number; color?: string; strokeWidth?: number };

/** Canvas `.fi`: a 36pt tinted square with an icon. */
export function RowIcon(p: {
  icon: ComponentType<GlyphProps>;
  tone?: FlatTone;
}) {
  const tone = p.tone ?? "primary";
  const Icon = p.icon;
  const inks = useInk();
  const fills = useFill();
  return (
    <View
      width={36}
      height={36}
      borderRadius={10}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
      style={{ backgroundColor: fills[tone] }}
    >
      <Icon size={18} color={inks[tone]} strokeWidth={1.75} />
    </View>
  );
}

/** Canvas `.btxt`: an action drawn as coloured text. */
export function TextAction(p: {
  children: string;
  onPress(): void;
  tone?: FlatTone;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const inks = useInk();
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel={p.accessibilityLabel}
      accessibilityState={{ disabled: !!p.disabled }}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      testID={p.testID}
      style={({ pressed }) => ({
        opacity: p.disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <View height={32} paddingHorizontal={4} justifyContent="center">
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          style={{ color: inks[p.tone ?? "primary"] }}
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas `.play`: the round button that starts a workout from its row. */
export function PlayButton(p: {
  label: string;
  onPress(): void;
  tone?: FlatTone;
}) {
  const tone = p.tone ?? "primary";
  const inks = useInk();
  const fills = useFill();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      hitSlop={4}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        width={36}
        height={36}
        borderRadius={9999}
        alignItems="center"
        justifyContent="center"
        paddingLeft={2}
        style={{ backgroundColor: fills[tone] }}
      >
        <IconPlay size={16} color={inks[tone]} />
      </View>
    </Pressable>
  );
}

/** Canvas `.pill.soft`: a row's filled button ("Fill in"). */
export function PillButton(p: {
  children: string;
  onPress(): void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const fills = useFill();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.accessibilityLabel}
      hitSlop={6}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        height={32}
        paddingHorizontal={14}
        borderRadius={10}
        justifyContent="center"
        style={{ backgroundColor: fills.trainer }}
      >
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          color="$accentTrainerText"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas `.more`: "Show all 7 workouts" under a shortened list. */
export function ShowAllRow(p: {
  children: string;
  onPress(): void;
  testID?: string;
}) {
  const hairline = useFlatHairline();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      hitSlop={{ top: 2, bottom: 2 }}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        height={40}
        alignItems="center"
        justifyContent="center"
        borderTopWidth={1}
        style={{ borderTopColor: hairline }}
      >
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          color="$primaryText"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

export function RowChevron() {
  const { color } = usePalette();
  return <IconChevronR size={18} color={color.$text3} strokeWidth={1.75} />;
}

/**
 * Canvas `.fl`: leading slot, title over detail, trailing slot. Pressable
 * with `onPress`; a chevron then shows unless `trailing` is given (`null`
 * for none). Trailing buttons sit outside the row's own press area, so a
 * screen reader reaches each one. Inside a `SwipeToRemove`, the row's text
 * carries its action for screen readers.
 */
export function FlatRow(p: {
  title: string;
  detail?: string | null;
  /** The small uppercase line above the title. */
  eyebrow?: string | null;
  /** A pill or marker after the title. */
  badge?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** The first row of a list draws no hairline above it. */
  first?: boolean;
  titleTone?: FlatTone;
  detailTone?: "muted" | "warning";
  detailLines?: number;
  titleLines?: number;
  /** Set when pressing opens or closes more of the row, in place. */
  expanded?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const swipe = useSwipeRowAccessibility();
  const { color } = usePalette();
  const inks = useInk();
  const hairline = useFlatHairline();
  const label =
    p.accessibilityLabel ?? (p.detail ? `${p.title}. ${p.detail}` : p.title);
  const body = (
    <View flex={1} flexDirection="row" alignItems="center" gap={12}>
      {p.leading}
      <View flex={1} minWidth={0}>
        {p.eyebrow ? (
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={9.5}
            lineHeight={14}
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
            numberOfLines={1}
          >
            {p.eyebrow}
          </Text>
        ) : null}
        <View flexDirection="row" alignItems="center" gap={8}>
          <Text
            flexShrink={1}
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            numberOfLines={p.titleLines}
            style={{ color: p.titleTone ? inks[p.titleTone] : color.$text }}
          >
            {p.title}
          </Text>
          {p.badge ?? null}
        </View>
        {p.detail ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color={p.detailTone === "warning" ? "$warningText" : "$text3"}
            numberOfLines={p.detailLines}
          >
            {p.detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      minHeight={52}
      borderTopWidth={p.first ? 0 : 1}
      style={{ borderTopColor: hairline }}
      testID={p.onPress ? undefined : p.testID}
    >
      {p.onPress ? (
        <Pressable
          onPress={p.onPress}
          onLongPress={p.onLongPress}
          disabled={p.disabled}
          accessibilityRole="button"
          accessibilityLabel={label}
          {...swipe}
          accessibilityState={{ disabled: !!p.disabled, expanded: p.expanded }}
          hitSlop={{ top: 12, bottom: 12 }}
          testID={p.testID}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            opacity: p.disabled ? 0.45 : pressed ? 0.7 : 1,
          })}
        >
          {body}
          {p.trailing === undefined ? <RowChevron /> : null}
        </Pressable>
      ) : swipe.accessibilityActions ? (
        <NativeView
          accessible
          accessibilityLabel={label}
          {...swipe}
          style={{ flex: 1, flexDirection: "row", alignItems: "center" }}
        >
          {body}
        </NativeView>
      ) : (
        body
      )}
      {p.trailing ?? null}
    </View>
  );
}

export type StatCell = {
  key: string;
  value: string;
  /** "/14" or "%", small after the number. */
  unit?: string | null;
  label: string;
  /** The cell's own time window, where it differs from the strip's. */
  window?: string;
};

/** Canvas `.mstats`: mono numbers over uppercase labels, between hairlines. */
export function StatStrip(p: {
  cells: readonly StatCell[];
  testID: string;
  /** Each cell's testID is this and its key; the strip's own by default. */
  cellTestID?: string;
}) {
  const dense = p.cells.length > 4;
  const hairline = useFlatHairline();
  return (
    <View
      flexDirection="row"
      paddingVertical={10}
      borderTopWidth={1}
      borderBottomWidth={1}
      style={{ borderColor: hairline }}
      testID={p.testID}
    >
      {p.cells.map((c, i) => {
        const id = `${p.cellTestID ?? p.testID}-${c.key}`;
        return (
          <View
            key={c.key}
            flex={1}
            minWidth={0}
            gap={2}
            paddingLeft={i === 0 ? 0 : dense ? 8 : 12}
            borderLeftWidth={i === 0 ? 0 : 1}
            style={{ borderLeftColor: hairline }}
            accessible
            accessibilityLabel={`${c.value}${c.unit ?? ""} ${c.label}${
              c.window ? `, ${c.window.toLowerCase()}` : ""
            }`}
            testID={id}
          >
            <Text
              fontFamily="$mono"
              fontWeight="700"
              fontSize={16}
              lineHeight={20}
              color="$text"
              numberOfLines={1}
            >
              {c.value}
              {c.unit ? (
                <Text
                  fontFamily="$mono"
                  fontWeight="500"
                  fontSize={11}
                  color="$text3"
                >
                  {c.unit}
                </Text>
              ) : null}
            </Text>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={dense ? 9 : 9.5}
              lineHeight={12}
              letterSpacing={dense ? 0.6 : 1.2}
              textTransform="uppercase"
              color="$text3"
              numberOfLines={1}
            >
              {c.label}
            </Text>
            {c.window ? (
              <Text
                fontFamily="$body"
                fontSize={9.5}
                lineHeight={12}
                color="$placeholder"
                numberOfLines={1}
                testID={`${id}-window`}
              >
                {c.window}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Canvas `.av` in a row: initials on a plain disc. */
export function InitialsDisc(p: {
  initials: string;
  size?: number;
  background?: string;
}) {
  const size = p.size ?? 36;
  const { color } = usePalette();
  return (
    <View
      width={size}
      height={size}
      borderRadius={9999}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
      style={{ backgroundColor: p.background ?? color.$surface3 }}
    >
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={size >= 48 ? 17 : size >= 40 ? 12 : 11}
        color="$text"
      >
        {p.initials}
      </Text>
    </View>
  );
}

/** Canvas `.sbtn`: one of a pair of 44pt outlined buttons. */
export function OutlineButton(p: {
  children: string;
  icon?: ComponentType<GlyphProps>;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
}) {
  const Icon = p.icon;
  const { color } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
      style={({ pressed }) => ({
        flex: 1,
        opacity: p.disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <View
        height={44}
        borderRadius={12}
        borderWidth={1}
        borderColor="$border2"
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={8}
      >
        {Icon ? (
          <Icon size={16} color={color.$text} strokeWidth={1.75} />
        ) : null}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          color="$text"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

type ButtonLook = "primary" | "soft" | "danger" | "outline";

const useButtonLooks = themed(({ color, isDark, pick }) => {
  /** The edge of a solid fill. Only light has one. */
  const rim = (outlineColor: string) =>
    isDark
      ? null
      : ({
          outlineStyle: "solid",
          outlineWidth: 1,
          outlineOffset: -1,
          outlineColor,
        } as const);
  return {
    primary: {
      fill: color.$primary,
      ink: color.$primaryInk,
      line: null,
      rim: rim(color.$primaryEdge),
    },
    soft: {
      fill: color.$primaryDim,
      ink: color.$primaryText,
      line: null,
      rim: null,
    },
    danger: {
      fill: color.$error,
      ink: pick("#0B0C12", color.$ink),
      line: null,
      rim: rim(color.$errorEdge),
    },
    outline: {
      fill: "transparent",
      ink: color.$text,
      line: color.$border2,
      rim: null,
    },
  };
});

/** Canvas `.cta`: a page's or sheet's full-width 48pt button. */
export function PageButton(p: {
  children: string;
  onPress(): void;
  look?: ButtonLook;
  icon?: ComponentType<GlyphProps>;
  disabled?: boolean;
  testID?: string;
}) {
  const { color } = usePalette();
  const look = useButtonLooks()[p.look ?? "primary"];
  const off = !!p.disabled;
  const ink = off ? color.$text3 : look.ink;
  const Icon = p.icon;
  return (
    <Pressable
      onPress={p.onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <View
        {...buttonHeight(48)}
        borderRadius={14}
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={8}
        borderWidth={look.line ? 1 : 0}
        style={{
          backgroundColor: off ? color.$surface3 : look.fill,
          borderColor: look.line ?? "transparent",
          ...(off ? null : look.rim),
        }}
      >
        {Icon ? <Icon size={18} color={ink} strokeWidth={2} /> : null}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={15}
          style={{ color: ink }}
          {...fitWord(p.children)}
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

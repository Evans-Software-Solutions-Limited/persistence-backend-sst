import { Text, View } from "@tamagui/core";
import { useState, type ComponentType, type ReactNode } from "react";
import { type LayoutChangeEvent, Pressable, ScrollView } from "react-native";

import { IconChevronD, IconChevronL, IconX } from "../icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

type HeaderIcon = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

/**
 * <HeaderBar> — the app's one header (PER-242, canvas "Navigation · PER-242").
 *
 * - `variant="pushed"` (default): one 52pt row, back · centred title · one
 *   action. Every page that opens over the tabs.
 * - `variant="tab"`: one 52pt row, avatar · title or section tabs · icons.
 *   Every tab root.
 * - `large`: the onboarding steps' header (eyebrow, 32pt title, sub). Not
 *   used on tab roots or pushed pages.
 *
 * Screens don't usually render this themselves: `<ScreenShell>` does, with
 * the avatar and the bell already wired up.
 */

export const HEADER_HEIGHT = 52;
/** Side room kept for the back button or one icon beside a centred title. */
const MIN_SIDE = 58;
/** The row is a fixed 52pt, so very large text sizes stop growing here. */
export const HEADER_MAX_FONT_SCALE = 1.3;

/** Athlete mode is cyan, coach mode violet. */
export type HeaderAccent = "primary" | "trainer";

export type HeaderTab = {
  id: string;
  label: string;
  /** A count beside the label; hidden at 0. `label` is what it's read as. */
  badge?: { count: number; label: string };
  testID?: string;
};

export type HeaderTabsProps = {
  tabs: readonly HeaderTab[];
  value: string;
  /** Also called when the selected tab is tapped again. */
  onChange: (id: string) => void;
  accent?: HeaderAccent;
  accessibilityLabel?: string;
  testID?: string;
};

type HeaderBarBase = {
  /** String, or content. On a tab or `large` header it renders inside the
   *  styled <Text>, so a nested <Text> (the greeting's colored name) inherits
   *  the typography. On a pushed header a non-string is a control or two-line
   *  title and draws itself. */
  title?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  testID?: string;
};

export type HeaderBarProps =
  | (HeaderBarBase & { variant?: "pushed"; large?: false })
  | (HeaderBarBase & {
      variant: "tab";
      large?: false;
      /** Section tabs in place of the title. */
      tabs?: HeaderTabsProps;
    })
  | (HeaderBarBase & {
      variant?: undefined;
      large: true;
      eyebrow?: string;
      sub?: string;
      /** Defaults to one line; opt in when product copy must wrap. */
      titleNumberOfLines?: number;
    });

export function HeaderBar(props: HeaderBarProps) {
  if (props.large) return <LargeHeader {...props} />;
  if (props.variant === "tab") return <TabHeader {...props} />;
  return <PushedHeader {...props} />;
}

function HeaderRow({
  children,
  testID,
}: {
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      height={HEADER_HEIGHT}
      flexDirection="row"
      alignItems="center"
      gap={4}
      paddingLeft={8}
      paddingRight={10}
      borderBottomWidth={1}
      borderBottomColor="$hairline"
    >
      {children}
    </View>
  );
}

function TabHeader({
  title,
  tabs,
  leading,
  trailing,
  testID,
}: HeaderBarBase & { tabs?: HeaderTabsProps }) {
  return (
    <HeaderRow testID={testID}>
      {leading}
      {tabs ? (
        <View flex={1} minWidth={0} marginLeft={4} alignSelf="stretch">
          <HeaderTabs {...tabs} />
        </View>
      ) : (
        <Text
          flex={1}
          minWidth={0}
          marginLeft={4}
          fontFamily="$display"
          fontWeight="700"
          fontSize={18}
          lineHeight={22}
          letterSpacing={-0.4}
          color="$text"
          numberOfLines={1}
          maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
          accessibilityRole="header"
        >
          {title}
        </Text>
      )}
      {trailing}
    </HeaderRow>
  );
}

function PushedHeader({ title, leading, trailing, testID }: HeaderBarBase) {
  // The title is centred on the screen, not between the buttons. A wide
  // action ("Save") takes the same room off both sides, so a long title is
  // cut short rather than drawn under it.
  const [sides, setSides] = useState({ leading: 0, trailing: 0 });
  const measure =
    (side: "leading" | "trailing") => (event: LayoutChangeEvent) => {
      const width = Math.ceil(event.nativeEvent.layout.width);
      setSides((now) =>
        now[side] === width ? now : { ...now, [side]: width },
      );
    };
  const side = Math.max(MIN_SIDE, sides.leading + 14, sides.trailing + 16);

  return (
    <HeaderRow testID={testID}>
      {title ? (
        <View
          position="absolute"
          left={side}
          right={side}
          alignItems="center"
          pointerEvents="box-none"
        >
          {typeof title === "string" ? (
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={17}
              lineHeight={22}
              letterSpacing={-0.4}
              color="$text"
              numberOfLines={1}
              maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
              accessibilityRole="header"
            >
              {title}
            </Text>
          ) : (
            title
          )}
        </View>
      ) : null}
      <View
        flexDirection="row"
        alignItems="center"
        onLayout={measure("leading")}
      >
        {leading}
      </View>
      <View flex={1} />
      <View
        flexDirection="row"
        alignItems="center"
        gap={4}
        onLayout={measure("trailing")}
      >
        {trailing}
      </View>
    </HeaderRow>
  );
}

/**
 * Section tabs: text with a 2pt underline that sits on the header's
 * hairline. Used in place of a tab root's title (Fuel, coach Today), and for
 * the coach Library's strip under the header (`scroll`).
 */
export function HeaderTabs({
  tabs,
  value,
  onChange,
  accent = "primary",
  accessibilityLabel,
  testID,
  gap = 16,
}: HeaderTabsProps & { gap?: number }) {
  return (
    <View
      flex={1}
      flexDirection="row"
      alignItems="stretch"
      gap={gap}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {tabs.map((tab) => {
        const selected = tab.id === value;
        const badge = tab.badge && tab.badge.count > 0 ? tab.badge : null;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            accessibilityRole="tab"
            accessibilityLabel={
              badge ? `${tab.label}, ${badge.label}` : tab.label
            }
            accessibilityState={{ selected }}
            hitSlop={{ left: gap / 2, right: gap / 2 }}
            testID={tab.testID}
            style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={15}
              lineHeight={20}
              color={selected ? "$text" : "$text3"}
              numberOfLines={1}
              maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
            >
              {tab.label}
            </Text>
            {badge ? (
              <CountBadge
                count={badge.count}
                testID={tab.testID ? `${tab.testID}-badge` : undefined}
              />
            ) : null}
            {selected ? (
              <View
                position="absolute"
                left={0}
                right={0}
                bottom={-1}
                height={2}
                borderRadius={2}
                backgroundColor={
                  accent === "trainer" ? "$accentTrainerLine" : "$primaryLine"
                }
                testID={tab.testID ? `${tab.testID}-underline` : undefined}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Red unread count (canvas `.badge` / `.cbad`), capped at "99+". */
function CountBadge({ count, testID }: { count: number; testID?: string }) {
  return (
    <View
      minWidth={16}
      height={16}
      borderRadius={4}
      paddingHorizontal={4}
      backgroundColor="$error"
      alignItems="center"
      justifyContent="center"
      testID={testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="700"
        fontSize={9}
        lineHeight={16}
        color="$ink"
        allowFontScaling={false}
      >
        {count > 99 ? "99+" : String(count)}
      </Text>
    </View>
  );
}

/**
 * A second level of tabs under the header (canvas `.sub2`, Train › Library):
 * smaller, and grey rather than the mode's colour, so they read as belonging
 * to the header tab above.
 */
export function SubTabs({
  tabs,
  value,
  onChange,
  accessibilityLabel,
  testID,
}: Omit<HeaderTabsProps, "accent">) {
  return (
    <View
      height={39}
      flexDirection="row"
      alignItems="stretch"
      gap={18}
      paddingHorizontal={16}
      borderBottomWidth={1}
      borderBottomColor="$border"
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {tabs.map((tab) => {
        const selected = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            hitSlop={{ left: 9, right: 9, bottom: 6 }}
            testID={tab.testID}
            style={{ justifyContent: "center" }}
          >
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={13}
              lineHeight={18}
              color={selected ? "$text2" : "$text3"}
              numberOfLines={1}
              maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
            >
              {tab.label}
            </Text>
            {selected ? (
              <View
                position="absolute"
                left={0}
                right={0}
                bottom={-1}
                height={1.5}
                backgroundColor="$text2"
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** The coach Library's sections: a 44pt strip under the header that scrolls. */
export function HeaderTabStrip(props: HeaderTabsProps) {
  return (
    <View
      height={45}
      borderBottomWidth={1}
      borderBottomColor="$hairline"
      testID={props.testID ? `${props.testID}-strip` : undefined}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, height: 45, marginBottom: -1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 1 }}
      >
        <HeaderTabs {...props} gap={18} />
      </ScrollView>
    </View>
  );
}

/** The avatar that opens the menu: a 32pt ringed circle in a 44pt target. */
export function HeaderAvatar({
  initials,
  accent = "primary",
  onPress,
  testID,
}: {
  initials: string;
  accent?: HeaderAccent;
  onPress: () => void;
  testID?: string;
}) {
  const t = useT();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("yourMenu")}
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View width={44} height={44} alignItems="center" justifyContent="center">
        <View
          width={32}
          height={32}
          borderRadius={16}
          borderWidth={1.5}
          borderColor={
            accent === "trainer" ? "$accentTrainerLine" : "$primaryLine"
          }
          backgroundColor="$surface2"
          alignItems="center"
          justifyContent="center"
          testID={testID ? `${testID}-ring` : undefined}
        >
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={12}
            lineHeight={16}
            color="$text"
            allowFontScaling={false}
          >
            {initials}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** A header icon: 42 × 44, no background, optional unread badge. */
export function HeaderIconButton({
  icon: Icon,
  label,
  onPress,
  badge = 0,
  disabled = false,
  testID,
}: {
  icon: HeaderIcon;
  label: string;
  onPress: () => void;
  /** Count on the icon; hidden at 0, capped at "99+". */
  badge?: number;
  disabled?: boolean;
  testID?: string;
}) {
  const { color } = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <View width={42} height={44} alignItems="center" justifyContent="center">
        <Icon size={20} color={color.$text2} strokeWidth={1.75} />
        {badge > 0 ? (
          <View position="absolute" top={7} right={5}>
            <CountBadge
              count={badge}
              testID={testID ? `${testID}-badge` : undefined}
            />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const BACK_ICONS = {
  back: IconChevronL,
  close: IconX,
  minimise: IconChevronD,
} as const;

/** The pushed page's back button: 44pt, bordered, chevron (or a cross). */
export function HeaderBackButton({
  onPress,
  label,
  kind = "back",
  disabled = false,
  testID,
}: {
  onPress: () => void;
  label?: string;
  /** `minimise`: a chevron down, for a page that carries on without you (the workout). */
  kind?: "back" | "close" | "minimise";
  disabled?: boolean;
  testID?: string;
}) {
  const t = useT();
  const { color } = usePalette();
  const Icon = BACK_ICONS[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? t("back")}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <View
        width={44}
        height={44}
        borderRadius={12}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface2"
        alignItems="center"
        justifyContent="center"
      >
        <Icon size={20} color={color.$text2} strokeWidth={1.75} />
      </View>
    </Pressable>
  );
}

/** A pushed page's action as a word: "Save", "Skip". 44pt tall. */
export function HeaderTextButton({
  label,
  onPress,
  tone = "primary",
  disabled = false,
  accessibilityLabel,
  testID,
}: {
  label: string;
  onPress: () => void;
  /** `quiet` is grey: "Cancel", "Skip". */
  tone?: HeaderAccent | "quiet";
  disabled?: boolean;
  /** When the word alone doesn't say what it does. */
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: 6,
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={15}
        lineHeight={20}
        color={
          tone === "quiet"
            ? "$text2"
            : tone === "trainer"
              ? "$accentTrainerText"
              : "$primaryText"
        }
        maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The onboarding steps' header. */
function LargeHeader({
  title,
  eyebrow,
  sub,
  leading,
  trailing,
  titleNumberOfLines = 1,
  testID,
}: HeaderBarBase & {
  eyebrow?: string;
  sub?: string;
  titleNumberOfLines?: number;
}) {
  return (
    <View
      testID={testID}
      paddingHorizontal={20}
      paddingTop={8}
      paddingBottom={20}
      gap={12}
    >
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        minHeight={36}
      >
        <View flexDirection="row" alignItems="center" gap={10}>
          {leading}
        </View>
        <View flexDirection="row" alignItems="center" gap={6}>
          {trailing}
        </View>
      </View>
      <View>
        {eyebrow ? (
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
            marginBottom={4}
          >
            {eyebrow}
          </Text>
        ) : null}
        {title ? (
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={32}
            letterSpacing={-1}
            color="$text"
            numberOfLines={titleNumberOfLines}
            ellipsizeMode="tail"
          >
            {title}
          </Text>
        ) : null}
        {sub ? (
          <Text fontFamily="$body" fontSize={13} color="$text2" marginTop={4}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

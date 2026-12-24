import type { ReactNode } from "react";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@persistence/i18n";
import { partialEnforcementCopy } from "@/domain/models/mealprint";
import { displayLocale } from "@/shared/utils";
import { toneHex } from "@/ui/components/foundation/tones";
import { IconWarning } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * Shared pieces of the Mealprint screens (PER-134, canvas N4 · N15–N27):
 * full screens with the shared header and one pinned footer; hero mono
 * numbers and hairline stat rows; the amber safety caveat. Pure.
 */

export const MACRO_COLOURS = {
  protein: toneHex("success").base,
  carbs: toneHex("primary").base,
  fat: toneHex("ember").base,
} as const;

/** Safety copy is amber (with an icon, never colour alone). */
export const AMBER = color.$warning;

export const fmtKcal = (n: number) =>
  Math.round(n).toLocaleString(displayLocale("en-GB"));

/** The page: top bar, a scrolling body and a pinned footer. */
export function MealprintPage({
  title,
  onBack,
  backLabel,
  backTestID,
  onClose,
  closeTestID,
  action,
  footer,
  children,
  scroll = true,
  testID,
}: {
  title: string;
  /** The finished screens have nowhere to go back to: they close instead. */
  onBack?: () => void;
  backLabel?: string;
  backTestID?: string;
  onClose?: () => void;
  closeTestID?: string;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  testID: string;
}) {
  const insets = useSafeAreaInsets();
  const page = (
    <KeyboardAvoider style={{ flex: 1 }}>
      {scroll ? (
        <KeyboardAwareScroll
          bottomOffset={footer ? clearFooter(80 + insets.bottom) : undefined}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 24,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </KeyboardAwareScroll>
      ) : (
        <View flex={1} paddingHorizontal={20}>
          {children}
        </View>
      )}
      {footer ? (
        <View
          paddingHorizontal={20}
          paddingTop={12}
          paddingBottom={insets.bottom + 16}
          gap={10}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoider>
  );
  return onClose ? (
    <ScreenShell
      template="sheet"
      title={title}
      onClose={onClose}
      closeTestID={closeTestID}
      testID={testID}
    >
      {page}
    </ScreenShell>
  ) : (
    <ScreenShell
      template="pushed"
      title={title}
      onBack={onBack}
      backLabel={backLabel}
      backTestID={backTestID}
      action={action}
      testID={testID}
    >
      {page}
    </ScreenShell>
  );
}

/** The page title ("What should I eat?"). */
export function MealprintTitle({
  children,
  center = false,
  size = 34,
  marginTop = 4,
}: {
  children: string;
  center?: boolean;
  size?: number;
  marginTop?: number;
}) {
  return (
    <Text
      fontFamily="$display"
      fontSize={size}
      lineHeight={size + 6}
      fontWeight="800"
      letterSpacing={-1}
      color="$text"
      textAlign={center ? "center" : "left"}
      marginTop={marginTop}
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

/** The big mono number with its unit ("1,893 kcal"). */
export function HeroNumber({
  value,
  unit,
  size = 76,
  testID,
}: {
  value: string;
  unit: string;
  size?: number;
  testID?: string;
}) {
  return (
    <View flexDirection="row" alignItems="baseline" marginTop={4}>
      <Text
        fontFamily="$mono"
        fontSize={size}
        lineHeight={size + 4}
        fontWeight="700"
        letterSpacing={size > 50 ? -3 : -2}
        color="$text"
        testID={testID}
      >
        {value}
      </Text>
      <Text fontFamily="$body" fontSize={15} color="$text3" marginLeft={8}>
        {unit}
      </Text>
    </View>
  );
}

/** "LEFT TODAY", "WHAT'S IN IT" — the 12px uppercase label. */
export function SectionEyebrow({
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

export type StripCell = { value: string; label: string; colour?: string };

/** The hairline three-column stat row (Protein · Carbs · Fat). */
export function StatStrip({
  cells,
  marginTop = 14,
  borderTop = true,
  accessibilityLabel,
  testID,
}: {
  cells: readonly StripCell[];
  marginTop?: number;
  borderTop?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <View
      marginTop={marginTop}
      flexDirection="row"
      borderTopWidth={borderTop ? 1 : 0}
      borderBottomWidth={1}
      borderColor="$border2"
      paddingVertical={10}
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {cells.map((c, i) => (
        <View
          key={c.label}
          flex={1}
          gap={2}
          paddingLeft={i === 0 ? 0 : 12}
          borderLeftWidth={i === 0 ? 0 : 1}
          borderColor="$border"
        >
          <Text
            fontFamily="$mono"
            fontSize={16}
            fontWeight="700"
            color={c.colour ?? "$text"}
          >
            {c.value}
          </Text>
          <Text
            fontFamily="$display"
            fontSize={10}
            fontWeight="600"
            letterSpacing={1.6}
            textTransform="uppercase"
            color="$text3"
            {...fitWord(c.label)}
          >
            {c.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Protein / Carbs / Fat cells in their macro colours. */
export function macroCells(m: {
  proteinG: number;
  carbsG: number;
  fatG: number;
}): StripCell[] {
  return [
    {
      value: t("fuel:unit.grams", { number: Math.round(m.proteinG) }),
      label: t("fuel:macro.protein"),
      colour: MACRO_COLOURS.protein,
    },
    {
      value: t("fuel:unit.grams", { number: Math.round(m.carbsG) }),
      label: t("fuel:macro.carbs"),
      colour: MACRO_COLOURS.carbs,
    },
    {
      value: t("fuel:unit.grams", { number: Math.round(m.fatG) }),
      label: t("fuel:macro.fat"),
      colour: MACRO_COLOURS.fat,
    },
  ];
}

/** The small P / C / F chips in macro colours (ideas list). */
export function MacroChips({
  proteinG,
  carbsG,
  fatG,
}: {
  proteinG: number;
  carbsG: number;
  fatG: number;
}) {
  const t = useT();
  const chip = (label: string, colour: string, dim: string) => (
    <View
      height={22}
      paddingHorizontal={8}
      borderRadius={9999}
      backgroundColor={dim}
      justifyContent="center"
    >
      <Text fontFamily="$mono" fontSize={11} fontWeight="600" color={colour}>
        {label}
      </Text>
    </View>
  );
  return (
    <View flexDirection="row" gap={6}>
      {chip(
        t("fuel:mealprint.chip.protein", { number: Math.round(proteinG) }),
        MACRO_COLOURS.protein,
        "rgba(52,211,153,0.12)",
      )}
      {chip(
        t("fuel:mealprint.chip.carbs", { number: Math.round(carbsG) }),
        MACRO_COLOURS.carbs,
        "rgba(34,211,238,0.12)",
      )}
      {chip(
        t("fuel:mealprint.chip.fat", { number: Math.round(fatG) }),
        MACRO_COLOURS.fat,
        "rgba(251,146,60,0.12)",
      )}
    </View>
  );
}

/** Amber safety copy with an icon — never colour alone. */
export function Caveat({
  children,
  marginTop = 14,
  testID,
}: {
  children: ReactNode;
  marginTop?: number;
  testID?: string;
}) {
  return (
    <View
      marginTop={marginTop}
      flexDirection="row"
      gap={10}
      borderWidth={1}
      borderColor="rgba(251,191,36,0.35)"
      backgroundColor="rgba(251,191,36,0.06)"
      borderRadius={14}
      paddingVertical={12}
      paddingHorizontal={14}
      testID={testID}
    >
      <IconWarning size={16} color={AMBER} />
      <View flex={1} gap={8}>
        {children}
      </View>
    </View>
  );
}

export function CaveatText({
  children,
  muted = false,
  testID,
}: {
  children: string;
  muted?: boolean;
  testID?: string;
}) {
  return (
    <Text
      fontFamily="$body"
      fontSize={12.5}
      lineHeight={18}
      color={muted ? "$text2" : "#E9E3D0"}
      testID={testID}
    >
      {children}
    </Text>
  );
}

/**
 * The legal copy on every AI screen: `fuel:safety.labelCheck` word for word, plus
 * the halal/kosher caveat built from the person's diet (or, when this phone
 * doesn't know it, the server's flag).
 */
export function AiCaveats({
  dietaryPatterns,
  serverPartialEnforcementOnly = false,
  testID,
}: {
  dietaryPatterns: readonly string[];
  serverPartialEnforcementOnly?: boolean;
  testID: string;
}) {
  const t = useT();
  const partial =
    partialEnforcementCopy(dietaryPatterns) ??
    (serverPartialEnforcementOnly ? t("fuel:safety.partialGeneric") : null);
  return (
    <>
      {partial ? (
        <Caveat testID={`${testID}-partial`}>
          <CaveatText>{partial}</CaveatText>
        </Caveat>
      ) : null}
      <Caveat testID={`${testID}-label-check`}>
        <CaveatText>{t("fuel:safety.labelCheck")}</CaveatText>
      </Caveat>
    </>
  );
}

/** The round 88pt icon at the top of the state screens. */
export function BigIcon({
  children,
  tone = "primary",
  marginTop = 40,
}: {
  children: ReactNode;
  tone?: "primary" | "success" | "amber" | "neutral";
  marginTop?: number;
}) {
  const bg =
    tone === "success"
      ? "rgba(52,211,153,0.10)"
      : tone === "amber"
        ? "rgba(251,191,36,0.10)"
        : tone === "neutral"
          ? "rgba(255,255,255,0.06)"
          : "rgba(34,211,238,0.10)";
  return (
    <View
      marginTop={marginTop}
      alignSelf="center"
      width={88}
      height={88}
      borderRadius={9999}
      alignItems="center"
      justifyContent="center"
      backgroundColor={bg}
    >
      {children}
    </View>
  );
}

/** A grey line of help text. */
export function Hint({
  children,
  center = false,
  marginTop = 0,
  testID,
}: {
  children: string;
  center?: boolean;
  marginTop?: number;
  testID?: string;
}) {
  return (
    <Text
      fontFamily="$body"
      fontSize={12}
      lineHeight={16}
      color="$text3"
      textAlign={center ? "center" : "left"}
      marginTop={marginTop}
      testID={testID}
    >
      {children}
    </Text>
  );
}

/** "Occasion", "What are you after" — the 17px section heading. */
export function SectionTitle({
  children,
  optional = false,
}: {
  children: string;
  optional?: boolean;
}) {
  const t = useT();
  return (
    <Text fontFamily="$body" fontSize={17} fontWeight="700" color="$text">
      {children}
      {optional ? (
        <Text fontWeight="400" color="$text3">
          {" "}
          {t("fuel:mealprint.optional")}
        </Text>
      ) : null}
    </Text>
  );
}

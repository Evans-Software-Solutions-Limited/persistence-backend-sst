import { useState } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Image } from "expo-image";
import { IconUser } from "@/ui/components/icons";
import { darkColours } from "@/ui/theme/colours";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/** Me is primary; partners take the info, success and gold rings in seat order (PER-60). `neutral` is the canvas `.av` (list rows). */
export type TogetherAvatarTone =
  | "primary"
  | "info"
  | "success"
  | "gold"
  | "neutral";
export const TOGETHER_PARTNER_TONES = [
  "info",
  "success",
  "gold",
] as const satisfies readonly TogetherAvatarTone[];
/** A partner always has a seat, so always a colour. */
export type TogetherPartnerTone = (typeof TOGETHER_PARTNER_TONES)[number];
/** Dark only, for screens not yet converted (PER-261). */
const DARK_RING: Record<TogetherAvatarTone, string> = {
  primary: darkColours.$primary,
  info: darkColours.$info,
  success: darkColours.$success,
  gold: darkColours.$gold,
  neutral: darkColours.$border2,
};

export function togetherToneColor(tone: TogetherAvatarTone): string {
  return DARK_RING[tone];
}

/** Each seat's colour in the current mode: `line` for rings, `text` for words. A solid button in a seat's colour is `fill`, with `rim` around it. */
export const useTogetherToneColours = themed(({ color }) => ({
  line: {
    primary: color.$primaryLine,
    info: color.$infoLine,
    success: color.$successLine,
    gold: color.$goldLine,
    neutral: color.$border2,
  } as Record<TogetherAvatarTone, string>,
  text: {
    primary: color.$primaryText,
    info: color.$infoText,
    success: color.$successText,
    gold: color.$goldText,
    neutral: color.$text,
  } as Record<TogetherAvatarTone, string>,
  fill: {
    primary: color.$primary,
    info: color.$info,
    success: color.$success,
    gold: color.$gold,
    neutral: color.$border2,
  } as Record<TogetherAvatarTone, string>,
  rim: {
    primary: color.$primaryEdge,
    info: color.$infoEdge,
    success: color.$successEdge,
    gold: color.$goldEdge,
    neutral: "transparent",
  } as Record<TogetherAvatarTone, string>,
}));

/** Canvas `.sa` / `.av` initials: 10pt at 22, 11pt at 26–28, 13pt at 36, a third of the size above that. */
export function togetherInitialsSize(size: number): number {
  if (size <= 22) return 10;
  if (size <= 28) return 11;
  if (size <= 36) return 13;
  return Math.round(size / 3);
}

export function togetherInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Reviewed Together initials: the selection ring sits outside the face. */
export function TogetherAthleteAvatar(p: {
  /** Their real name; "" draws a person icon. Never "Me" or "You" (PER-256). */
  name: string;
  size?: number;
  selected?: boolean;
  tone?: TogetherAvatarTone;
  onPress?(): void;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "tab";
  /** Their photo, when there is one; initials otherwise, or if it can’t load. */
  avatarUrl?: string | null;
}) {
  const t = useT();
  const size = p.size ?? 26;
  const tone = p.tone ?? "primary";
  const neutral = tone === "neutral";
  const { color } = usePalette();
  const tones = useTogetherToneColours();
  const ring = tones.line[tone];
  // Kept as the address that failed, so a new photo gets its own try.
  const [failed, setFailed] = useState<string | null>(null);
  const photo = p.avatarUrl && p.avatarUrl !== failed ? p.avatarUrl : null;
  const initials = togetherInitials(p.name);
  const face = (
    <View
      width={size}
      height={size}
      borderRadius={999}
      flexShrink={0}
      borderWidth={neutral ? 1 : 1.5}
      style={{ borderColor: ring }}
      backgroundColor={neutral ? "$surface3" : "$surface"}
      alignItems="center"
      justifyContent="center"
      testID="together-athlete-avatar"
      overflow={photo ? "hidden" : undefined}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={{ width: size, height: size }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onError={() => setFailed(photo)}
        />
      ) : !initials ? (
        <IconUser
          size={Math.round(size * 0.55)}
          color={color.$text3}
          strokeWidth={1.75}
          testID="together-avatar-icon"
        />
      ) : (
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={togetherInitialsSize(size)}
          style={{ color: tones.text[tone] }}
        >
          {initials}
        </Text>
      )}
    </View>
  );
  const ringed = p.selected ? (
    <View
      borderRadius={999}
      padding={2}
      backgroundColor="$surface"
      borderWidth={1.5}
      style={{ borderColor: ring, margin: -3.5 }}
    >
      {face}
    </View>
  ) : (
    face
  );
  return p.onPress ? (
    <Pressable
      onPress={p.onPress}
      accessibilityRole={p.accessibilityRole ?? "button"}
      accessibilityLabel={
        p.accessibilityLabel ??
        t("together:onePhone.row.view", { name: p.name })
      }
      accessibilityState={{ selected: !!p.selected }}
      hitSlop={Math.max(0, (44 - size) / 2)}
    >
      {ringed}
    </Pressable>
  ) : (
    ringed
  );
}

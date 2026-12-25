import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { FileText, Image as ImageGlyph } from "lucide-react-native";

import {
  IconCheck,
  IconChevronR,
  IconLink,
  IconSearch,
  IconVideo,
} from "@/ui/components/icons";
import type { ResourceKind } from "@/domain/models/coachResources";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-143 pieces shared by the resources screens (C3.7b/c, Library →
 * Resources, the athlete's Coach tab). Values follow the boards' `.row`,
 * `.pl`, `.box` and search field styles, in the app's tokens.
 */

/** The row icon: link, image or document. */
export function ResourceGlyph(p: {
  kind: ResourceKind;
  mime: string | null;
  color?: string;
}) {
  const { color: colours } = usePalette();
  const color = p.color ?? colours.$text3;
  if (p.kind === "link") return <IconLink size={20} color={color} />;
  if (p.mime?.startsWith("image/")) {
    return <ImageGlyph size={20} color={color} />;
  }
  // PER-191 (C3.7b): a video file has the camera glyph.
  if (p.mime?.startsWith("video/")) {
    return <IconVideo size={20} color={color} />;
  }
  return <FileText size={20} color={color} />;
}

/** Canvas `.row` for a resource: icon, name, grey line, right side. */
export function ResourceRow(p: {
  kind: ResourceKind;
  mime: string | null;
  title: string;
  subtitle: string;
  /** PER-155: an optional second line (Library's "Shared with"). */
  detail?: string | null;
  /** The detail line in the trainer accent (someone has it) or grey. */
  detailAccent?: boolean;
  right?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "checkbox";
  accessibilityState?: { checked?: boolean; disabled?: boolean };
  testID?: string;
}) {
  const { color } = usePalette();
  const body = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      borderBottomWidth={1}
      borderBottomColor="$border"
    >
      <ResourceGlyph kind={p.kind} mime={p.mime} />
      <View flex={1} minWidth={0} gap={2}>
        <Text
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color="$text"
          numberOfLines={1}
        >
          {p.title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={16}
          color="$text3"
          numberOfLines={1}
        >
          {p.subtitle}
        </Text>
        {p.detail ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color={p.detailAccent ? "$accentTrainerBright" : "$text3"}
            numberOfLines={1}
            testID={p.testID ? `${p.testID}-detail` : undefined}
          >
            {p.detail}
          </Text>
        ) : null}
      </View>
      {p.right}
      {p.chevron ? <IconChevronR size={16} color={color.$text4} /> : null}
    </View>
  );
  if (!p.onPress && !p.onLongPress) {
    return <View testID={p.testID}>{body}</View>;
  }
  return (
    <Pressable
      onPress={p.onPress}
      onLongPress={p.onLongPress}
      accessibilityRole={p.accessibilityRole ?? "button"}
      accessibilityState={p.accessibilityState}
      accessibilityLabel={p.accessibilityLabel ?? p.title}
      testID={p.testID}
    >
      {body}
    </Pressable>
  );
}

/**
 * C3.7b's pill, as the canvas draws it (PER-191): a grey "Opened" or
 * "Opened 3 times", an amber "Not opened".
 */
export function OpenedPill(p: {
  opened: boolean;
  label?: string;
  testID?: string;
}) {
  const { line, wash } = usePalette();
  const t = useT();
  return (
    <View
      height={22}
      paddingHorizontal={8}
      borderRadius={9999}
      flexDirection="row"
      alignItems="center"
      flexShrink={0}
      backgroundColor={p.opened ? line(0.08) : wash("warning", 0.14)}
      testID={p.testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={11}
        color={p.opened ? "$text2" : "$warningText"}
      >
        {p.label ??
          (p.opened
            ? t("coachTools:resources.opened")
            : t("coachTools:resources.notOpened"))}
      </Text>
    </View>
  );
}

/** Canvas `.box`: the picker's tick box. */
export function TickBox(p: { checked: boolean }) {
  const { color, pick } = usePalette();
  return (
    <View
      width={24}
      height={24}
      borderRadius={7}
      borderWidth={1.5}
      borderColor={
        p.checked
          ? "$accentTrainerLine"
          : pick(color.$border3, color.$controlLine)
      }
      backgroundColor={p.checked ? "$accentTrainer" : "transparent"}
      alignItems="center"
      justifyContent="center"
    >
      {p.checked ? (
        <IconCheck size={14} color={color.$accentTrainerInk} />
      ) : null}
    </View>
  );
}

/** The search field at the top of the picker and the library. */
export function SearchField(p: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  testID?: string;
}) {
  const { color } = usePalette();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      height={44}
      paddingHorizontal={14}
      borderRadius={12}
      backgroundColor="$surface2"
      borderWidth={1}
      borderColor="$border2"
    >
      <IconSearch size={16} color={color.$text3} />
      <TextInput
        value={p.value}
        onChangeText={p.onChangeText}
        placeholder={p.placeholder}
        placeholderTextColor={color.$placeholder}
        accessibilityLabel={p.placeholder}
        autoCorrect={false}
        testID={p.testID}
        style={{
          flex: 1,
          color: color.$text,
          fontFamily: "Geist",
          fontSize: 14,
        }}
      />
    </View>
  );
}

/** A small outlined button (`.btn sm`). */
export function SmallButton(p: {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  filled?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      accessibilityLabel={p.label}
      testID={p.testID}
    >
      <View
        height={40}
        paddingHorizontal={14}
        borderRadius={9999}
        flexDirection="row"
        alignItems="center"
        gap={6}
        opacity={p.disabled ? 0.45 : 1}
        backgroundColor={p.filled ? "$accentTrainer" : "transparent"}
        outlineStyle="solid"
        outlineWidth={1}
        outlineColor={p.filled ? "$accentTrainerEdge" : "transparent"}
        outlineOffset={-1}
        borderWidth={p.filled ? 0 : 1}
        borderColor="$border3"
      >
        {p.icon}
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13.5}
          color={p.filled ? "$accentTrainerInk" : "$text"}
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** Field error text under an input. */
export function FieldError(p: { message?: string; testID?: string }) {
  const { color, pick } = usePalette();
  return p.message ? (
    <Text
      fontFamily="$body"
      fontSize={12}
      color={pick("#FCA5A5", color.$errorText)}
      marginTop={4}
      testID={p.testID}
    >
      {p.message}
    </Text>
  ) : null;
}

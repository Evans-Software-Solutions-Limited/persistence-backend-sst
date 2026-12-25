import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { TogetherLobbyAudience } from "@/domain/ports/togetherLobby.port";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

export const AUDIENCE_COPY: Record<TogetherLobbyAudience, string> = {
  get "invite-only"() {
    return t("together:audience.privateCopy");
  },
  get friends() {
    return t("together:audience.partnersCopy");
  },
  get open() {
    return t("together:audience.openCopy");
  },
};

/** Canvas row 1b "Who can join": three equal segments; Open nearby is Nearby-only. */
export function TogetherAudienceSegment(p: {
  /** Undefined when it isn't known: no segment is selected. */
  value: TogetherLobbyAudience | undefined;
  online: boolean;
  onChange(value: TogetherLobbyAudience): void;
  /** The explanatory line under the segment; the settings page has none (canvas row 4). */
  copy?: boolean;
  accessibilityLabel?: string;
}) {
  const t = useT();
  const options: [TogetherLobbyAudience, string][] = [
    ["invite-only", t("together:audience.private")],
    ["friends", t("together:audience.partners")],
    ["open", t("together:audience.open")],
  ];
  return (
    <View gap={14}>
      <View
        flexDirection="row"
        gap={4}
        padding={4}
        borderRadius={12}
        backgroundColor="$segment"
        accessibilityRole="radiogroup"
        accessibilityLabel={
          p.accessibilityLabel ?? t("together:audience.title")
        }
      >
        {options.map(([value, label]) => {
          const disabled = p.online && value === "open";
          const on = p.value === value;
          return (
            <Pressable
              key={value}
              style={{ flex: 1 }}
              disabled={disabled}
              onPress={() => p.onChange(value)}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: on, disabled }}
            >
              <View
                height={40}
                borderRadius={9}
                backgroundColor={on ? "$segmentOn" : "transparent"}
                alignItems="center"
                justifyContent="center"
                paddingHorizontal={4}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={12}
                  lineHeight={14}
                  textAlign="center"
                  color={disabled ? "$text4" : on ? "$text" : "$text3"}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {p.copy !== false && p.value && (
        <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
          {AUDIENCE_COPY[p.value]}
          {p.online ? ` ${t("together:audience.notOnline")}` : ""}
        </Text>
      )}
    </View>
  );
}

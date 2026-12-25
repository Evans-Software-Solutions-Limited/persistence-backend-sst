import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { TogetherLobbyAudience } from "@/domain/ports/togetherLobby.port";
import { useT } from "@/ui/hooks/useT";

/** Canvas row 1c "Who can join" list. Open nearby is Nearby-only, so Online disables it. */
export function TogetherAudienceOptions({
  audience,
  online = false,
  onAudienceChange,
}: {
  audience: TogetherLobbyAudience;
  online?: boolean;
  onAudienceChange(value: TogetherLobbyAudience): void;
}) {
  const t = useT();
  const options: [TogetherLobbyAudience, string, string][] = [
    [
      "invite-only",
      t("together:audience.private"),
      t("together:audience.privateDetail"),
    ],
    [
      "friends",
      t("together:partners.title"),
      t("together:audience.partnersDetail"),
    ],
    [
      "open",
      t("together:audience.open"),
      online
        ? t("together:audience.openOnline")
        : t("together:audience.openDetail"),
    ],
  ];
  return (
    <View
      gap={8}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("together:audience.title")}
    >
      {options.map(([value, title, detail]) => {
        const disabled = online && value === "open";
        const selected = audience === value && !disabled;
        return (
          <Pressable
            key={value}
            disabled={disabled}
            onPress={() => onAudienceChange(value)}
            accessibilityRole="radio"
            accessibilityLabel={title}
            accessibilityState={{ checked: selected, disabled }}
          >
            <View
              flexDirection="row"
              alignItems="flex-start"
              gap={12}
              padding={14}
              borderRadius={14}
              borderWidth={1}
              borderColor={selected ? "$primaryLine" : "$border"}
              backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
              opacity={disabled ? 0.5 : 1}
            >
              <View
                width={18}
                height={18}
                marginTop={1}
                borderRadius={9}
                borderWidth={1.5}
                borderColor={selected ? "$primaryLine" : "$controlLine"}
                alignItems="center"
                justifyContent="center"
              >
                {selected && (
                  <View
                    width={8}
                    height={8}
                    borderRadius={4}
                    backgroundColor="$primaryLine"
                  />
                )}
              </View>
              <View flex={1} gap={2}>
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={14}
                  color={disabled ? "$text3" : "$text"}
                >
                  {title}
                </Text>
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  lineHeight={17}
                  color="$text3"
                >
                  {detail}
                </Text>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

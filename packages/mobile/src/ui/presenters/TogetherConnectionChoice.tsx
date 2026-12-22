import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { tint } from "@/ui/theme/tint";
import { color } from "@/ui/theme/tokens";

export const NEARBY_CONNECTION_LABEL = "Nearby · no internet needed";
export const ONLINE_CONNECTION_LABEL = "Online · internet required";
export const ONE_PHONE_CONNECTION_LABEL = "One phone · log for your partners";
export type TogetherConnection = "local" | "online";
/** The third way (PER-254, canvas A1), only where a workout is being started. */
export type OnePhoneChoice = { selected: boolean; onSelect(): void };

/** Two modes only (PER-64): Nearby or Online. Canvas rows 1b/1c "How you connect". */
export function TogetherConnectionChoice({
  value,
  onChange,
  onlineAvailable,
  nearbyAvailable = true,
  onePhone,
}: {
  value: TogetherConnection;
  onChange(value: TogetherConnection): void;
  onlineAvailable: boolean;
  nearbyAvailable?: boolean;
  onePhone?: OnePhoneChoice;
}) {
  type Option = TogetherConnection | "one-phone";
  const options: [Option, string, string][] = [
    ...(nearbyAvailable
      ? [
          [
            "local",
            NEARBY_CONNECTION_LABEL,
            "Phones near each other. Wi-Fi on, no network needed.",
          ] as [Option, string, string],
        ]
      : []),
    ...(onlineAvailable
      ? [
          [
            "online",
            ONLINE_CONNECTION_LABEL,
            "Partners anywhere. Every phone needs internet.",
          ] as [Option, string, string],
        ]
      : []),
    ...(onePhone
      ? [
          [
            "one-phone",
            ONE_PHONE_CONNECTION_LABEL,
            "No second phone. Each partner saves their half later.",
          ] as [Option, string, string],
        ]
      : []),
  ];
  return (
    <View
      gap={8}
      accessibilityRole="radiogroup"
      accessibilityLabel="How you connect"
    >
      {options.map(([option, label, detail]) => {
        const selected = onePhone?.selected
          ? option === "one-phone"
          : value === option;
        return (
          <Pressable
            key={option}
            onPress={() =>
              option === "one-phone" ? onePhone?.onSelect() : onChange(option)
            }
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: selected }}
          >
            <View
              flexDirection="row"
              alignItems="flex-start"
              gap={12}
              padding={14}
              borderRadius={14}
              borderWidth={1}
              borderColor={selected ? "$primary" : "$border"}
              backgroundColor={selected ? "$primaryDim" : "$surface2"}
            >
              <View
                width={18}
                height={18}
                marginTop={1}
                borderRadius={9}
                borderWidth={1.5}
                borderColor={selected ? "$primary" : "$text4"}
                alignItems="center"
                justifyContent="center"
              >
                {selected && (
                  <View
                    width={8}
                    height={8}
                    borderRadius={4}
                    backgroundColor="$primary"
                  />
                )}
              </View>
              <View flex={1} gap={2}>
                <View
                  flexDirection="row"
                  alignItems="center"
                  flexWrap="wrap"
                  gap={8}
                >
                  <Text
                    fontFamily="$display"
                    fontWeight="600"
                    fontSize={14}
                    color="$text"
                  >
                    {label}
                  </Text>
                  {option === "one-phone" && (
                    <View
                      paddingVertical={3}
                      paddingHorizontal={5}
                      borderRadius={5}
                      borderWidth={1}
                      style={{ borderColor: tint(color.$primary, 0.45) }}
                    >
                      <Text
                        fontFamily="$display"
                        fontWeight="600"
                        fontSize={9.5}
                        lineHeight={10}
                        textTransform="uppercase"
                        color="$primary"
                      >
                        new
                      </Text>
                    </View>
                  )}
                </View>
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

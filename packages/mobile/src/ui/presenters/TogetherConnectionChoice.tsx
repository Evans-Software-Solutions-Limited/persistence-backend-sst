import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

export const nearbyConnectionLabel = () => t("together:connect.nearby");
export const onlineConnectionLabel = () => t("together:connect.online");
export const onePhoneConnectionLabel = () => t("together:connect.onePhone");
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
  const { edge } = usePalette();
  const t = useT();
  type Option = TogetherConnection | "one-phone";
  const options: [Option, string, string][] = [
    ...(nearbyAvailable
      ? [
          [
            "local",
            nearbyConnectionLabel(),
            t("together:connect.nearbyDetail"),
          ] as [Option, string, string],
        ]
      : []),
    ...(onlineAvailable
      ? [
          [
            "online",
            onlineConnectionLabel(),
            t("together:connect.onlineDetail"),
          ] as [Option, string, string],
        ]
      : []),
    ...(onePhone
      ? [
          [
            "one-phone",
            onePhoneConnectionLabel(),
            t("together:connect.onePhoneDetail"),
          ] as [Option, string, string],
        ]
      : []),
  ];
  return (
    <View
      gap={8}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("together:connect.title")}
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
              borderColor={selected ? "$primaryLine" : "$border"}
              backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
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
                      style={{ borderColor: edge("primary", 0.45) }}
                    >
                      <Text
                        fontFamily="$display"
                        fontWeight="600"
                        fontSize={9.5}
                        lineHeight={10}
                        textTransform="uppercase"
                        color="$primaryText"
                      >
                        {t("together:connect.new")}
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

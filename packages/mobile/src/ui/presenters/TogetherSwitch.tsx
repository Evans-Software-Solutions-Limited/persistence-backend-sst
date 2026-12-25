import { Pressable } from "react-native";
import { View } from "@tamagui/core";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * The canvas `.sw` switch (row 4): a 51 × 31 track, 27pt thumb, primary when
 * on, surface3 when off. Drawn here so it reads the same on every platform
 * and in the screenshot harness, instead of the platform control.
 */
export function TogetherSwitch(p: {
  value: boolean;
  onValueChange(value: boolean): void;
  accessibilityLabel: string;
  disabled?: boolean;
  testID?: string;
}) {
  const { color, pick, shadowOpacity } = usePalette();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={p.accessibilityLabel}
      accessibilityState={{ checked: p.value, disabled: !!p.disabled }}
      disabled={p.disabled}
      hitSlop={8}
      onPress={() => p.onValueChange(!p.value)}
      testID={p.testID}
      style={({ pressed }) => ({
        opacity: pressed ? 0.85 : p.disabled ? 0.5 : 1,
      })}
    >
      <View
        width={51}
        height={31}
        borderRadius={999}
        padding={2}
        backgroundColor={
          p.value ? "$primary" : pick("$surface3", "$controlLine")
        }
        alignItems={p.value ? "flex-end" : "flex-start"}
        justifyContent="center"
        {...(p.value
          ? pick(
              {},
              {
                outlineWidth: 1,
                outlineColor: color.$primaryEdge,
                outlineOffset: -1,
              },
            )
          : {})}
      >
        <View
          width={27}
          height={27}
          borderRadius={999}
          // The thumb is white in both modes.
          backgroundColor={pick("$text", "$surface")}
          shadowColor={pick("rgba(0,0,0,0.4)", color.$shadow)}
          shadowOpacity={pick(1, shadowOpacity(0.4))}
          shadowRadius={3}
          shadowOffset={{ width: 0, height: 1 }}
        />
      </View>
    </Pressable>
  );
}

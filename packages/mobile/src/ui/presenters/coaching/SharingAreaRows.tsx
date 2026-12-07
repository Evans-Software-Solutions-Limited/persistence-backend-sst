import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconCheck } from "@/ui/components/icons";
import {
  sharingAreaRows,
  type SharingArea,
  type SharingAreas,
} from "@/domain/models/sharingAreas";

/**
 * <SharingAreaRows> — canvas C11j's "<coach> can see" rows (PER-212): one
 * tickable row per area, label left, the violet `.box` right. Used on the
 * invite (C11j) and, with the same rows, on the Coach tab (Brad, 5 Dec).
 *
 * Pure: the caller owns the values and the toggle. Sleep and heart data is
 * left out until its release flag is on (PER-212 PR B, `SLEEP_AREA_ENABLED`).
 */
export function SharingAreaRows(p: {
  areas: SharingAreas;
  onToggle(area: SharingArea): void;
  disabled?: boolean;
  testIDPrefix: string;
  /** Show the Sleep and heart data row; defaults to its release flag. */
  showSleep?: boolean;
}) {
  return (
    <View testID={`${p.testIDPrefix}-areas`}>
      {sharingAreaRows(p.showSleep).map((row) => {
        const checked = p.areas[row.area];
        return (
          <Pressable
            key={row.area}
            onPress={() => p.onToggle(row.area)}
            disabled={p.disabled}
            accessibilityRole="checkbox"
            accessibilityState={{ checked, disabled: p.disabled }}
            accessibilityLabel={row.label}
            testID={`${p.testIDPrefix}-area-${row.area}`}
          >
            <View
              flexDirection="row"
              alignItems="center"
              gap={12}
              minHeight={44}
              paddingVertical={8}
              borderBottomWidth={1}
              borderBottomColor="$border"
            >
              <Text
                flex={1}
                fontFamily="$body"
                fontWeight="500"
                fontSize={14}
                lineHeight={20}
                color="$text"
              >
                {row.label}
              </Text>
              <CheckBox checked={checked} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Canvas `.box`: violet when ticked, an outline when not. */
export function CheckBox(p: { checked: boolean }) {
  return (
    <View
      width={24}
      height={24}
      borderRadius={7}
      alignItems="center"
      justifyContent="center"
      backgroundColor={p.checked ? "$accentTrainer" : "transparent"}
      borderWidth={p.checked ? 0 : 1.5}
      borderColor="$text4"
      testID={p.checked ? "checkbox-on" : "checkbox-off"}
    >
      {p.checked ? <IconCheck size={14} color="#1E1B4B" /> : null}
    </View>
  );
}

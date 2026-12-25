import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconCheck } from "@/ui/components/icons";
import {
  sharesEverything,
  sharingAreaRows,
  sleepAreaHelpLine,
  type SharingArea,
  type SharingAreas,
} from "@/domain/models/sharingAreas";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <SharingAreaRows> — canvas C11j's "<coach> can see" rows (PER-212): one
 * tickable row per area, label left, the violet `.box` right. Used on the
 * invite (C11j) and, with the same rows, on the Coach tab (Brad, 5 Dec).
 *
 * Pure: the caller owns the values and the toggle. Sleep and heart data is
 * left out while its release flag is off (PER-212 PR B, `SLEEP_AREA_ENABLED`).
 * PER-239 PR 2: a ticked Sleep row shows the signed-off help line under its
 * label, naming the coach.
 *
 * With `onToggleAll`, a "Share everything" row sits on top: ticked when every
 * row below is, and ticking it ticks them all (unticking clears them).
 */
export function SharingAreaRows(p: {
  areas: SharingAreas;
  onToggle(area: SharingArea): void;
  disabled?: boolean;
  testIDPrefix: string;
  /** The coach's first name, for the Sleep row's help line. */
  coachFirstName: string;
  /** Show the Sleep and heart data row; defaults to its release flag. */
  showSleep?: boolean;
  /** "Share everything": `true` ticks every row, `false` clears them. */
  onToggleAll?(on: boolean): void;
}) {
  const t = useT();
  const all = sharesEverything(p.areas, p.showSleep);
  const onToggleAll = p.onToggleAll;
  return (
    <View testID={`${p.testIDPrefix}-areas`}>
      {onToggleAll ? (
        <Pressable
          onPress={() => onToggleAll(!all)}
          disabled={p.disabled}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: all, disabled: p.disabled }}
          accessibilityLabel={t("coach:share.everything")}
          testID={`${p.testIDPrefix}-area-all`}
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
              fontWeight="600"
              fontSize={14}
              lineHeight={20}
              color="$text"
            >
              {t("coach:share.everything")}
            </Text>
            <CheckBox checked={all} />
          </View>
        </Pressable>
      ) : null}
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
              <View flex={1}>
                <Text
                  fontFamily="$body"
                  fontWeight="500"
                  fontSize={14}
                  lineHeight={20}
                  color="$text"
                >
                  {row.label}
                </Text>
                {row.area === "sleep" && checked ? (
                  <Text
                    marginTop={2}
                    fontFamily="$body"
                    fontSize={12.5}
                    lineHeight={18}
                    color="$text3"
                    testID={`${p.testIDPrefix}-sleep-help`}
                  >
                    {sleepAreaHelpLine(p.coachFirstName)}
                  </Text>
                ) : null}
              </View>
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
  const { color } = usePalette();
  return (
    <View
      width={24}
      height={24}
      borderRadius={7}
      alignItems="center"
      justifyContent="center"
      backgroundColor={p.checked ? "$accentTrainer" : "transparent"}
      outlineWidth={1}
      outlineColor={p.checked ? "$accentTrainerEdge" : "transparent"}
      outlineOffset={-1}
      borderWidth={p.checked ? 0 : 1.5}
      borderColor="$controlLine"
      testID={p.checked ? "checkbox-on" : "checkbox-off"}
    >
      {p.checked ? (
        <IconCheck size={14} color={color.$accentTrainerInk} />
      ) : null}
    </View>
  );
}

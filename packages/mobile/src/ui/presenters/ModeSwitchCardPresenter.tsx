import { Text, View } from "@tamagui/core";
import { useWindowDimensions } from "react-native";

import { FLAT_HAIRLINE } from "@/ui/components/composite/Flat";
import { Btn } from "@/ui/components/foundation";
import { IconSwap, IconUsers, iconDefaults } from "@/ui/components/icons";
import { toneHex } from "@/ui/components/foundation/tones";
import { color } from "@/ui/theme";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * <ModeSwitchCardPresenter> — the athlete↔coach mode-switch row inside the
 * ProfileDrawer. Pure presenter; the container wires `onSwitch` to
 * `useModeSwitch().switchMode` (which owns close→switch→Home).
 *
 * Spec: specs/08-profile-settings/design.md § <ModeSwitchCardPresenter>
 *       specs/08-profile-settings/requirements.md STORY-003 (AC 3.1–3.5)
 * Source: extra.jsx:44–69.
 *
 * Renders ONLY when the user is trainer-eligible — that gate lives in the
 * parent (ProfileDrawerPresenter), per STORY-003 AC 3.1.
 *
 * PER-242: straight on the panel between two hairlines, in both modes. The
 * box it had (AC 3.2) went with the menu's other tiles. The switch to coach is
 * in the athlete blue all through; in coach mode only its button has a colour.
 */

/**
 * Text size from which the button sits under the title. The phone's largest
 * ordinary size is about 1.35; the accessibility sizes start above it, and
 * there the button would leave the title no room.
 */
export const STACK_FROM_FONT_SCALE = 1.4;

export type ModeSwitchCardProps = {
  mode: "athlete" | "coach";
  clientCount?: number;
  onSwitch: (next: "athlete" | "coach") => void | Promise<void>;
  testID?: string;
};

export function ModeSwitchCardPresenter({
  mode,
  clientCount,
  onSwitch,
  testID,
}: ModeSwitchCardProps) {
  const t = useT();
  const isCoach = mode === "coach";
  const stacked = useWindowDimensions().fontScale >= STACK_FROM_FONT_SCALE;

  // Coach title: "Coaching {N} clients" when count known, else the
  // count-free "your clients" copy (STORY-003 AC 3.6 — useTrainerClients
  // not shipped until M8).
  const title = isCoach
    ? clientCount != null
      ? t("account:mode.coaching", { number: clientCount })
      : t("account:mode.coachingYours")
    : t("account:mode.coach");

  const sub = isCoach
    ? t("account:mode.athleteHint")
    : t("account:mode.manageClients");

  // Tap target = the OTHER mode.
  const next: "athlete" | "coach" = isCoach ? "athlete" : "coach";

  const button = (
    <Btn
      variant={isCoach ? "soft" : "filled"}
      tone={isCoach ? "trainer" : "primary"}
      size="sm"
      icon={
        isCoach ? (
          <IconSwap
            {...iconDefaults({ size: 14 })}
            color={toneHex("trainer").base}
          />
        ) : undefined
      }
      onPress={() => onSwitch(next)}
      accessibilityLabel={
        isCoach ? t("account:mode.toAthlete") : t("account:mode.toCoach")
      }
      testID={testID ? `${testID}-cta` : undefined}
    >
      {isCoach ? t("account:mode.athlete") : t("account:mode.switch")}
    </Btn>
  );

  return (
    <View
      testID={testID}
      marginBottom={14}
      paddingVertical={14}
      borderTopWidth={1}
      borderBottomWidth={1}
      style={{ borderColor: FLAT_HAIRLINE }}
    >
      <View flexDirection="row" alignItems="center" gap={12}>
        <View
          width={36}
          height={36}
          borderRadius={10}
          backgroundColor={isCoach ? "$surface2" : "$primaryDim"}
          alignItems="center"
          justifyContent="center"
        >
          <IconUsers
            {...iconDefaults({ size: 20 })}
            color={isCoach ? color.$text2 : color.$primary}
          />
        </View>

        <View flex={1}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={15}
            letterSpacing={-0.3}
            color="$text"
            {...fitWord(title)}
          >
            {title}
          </Text>
          <Text fontFamily="$body" fontSize={11.5} color="$text3">
            {sub}
          </Text>
          {stacked ? (
            <View alignSelf="flex-start" marginTop={10}>
              {button}
            </View>
          ) : null}
        </View>

        {stacked ? null : button}
      </View>
    </View>
  );
}

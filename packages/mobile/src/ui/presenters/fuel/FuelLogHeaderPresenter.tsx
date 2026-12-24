import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { t as translate } from "@persistence/i18n";
import { NEUTRAL_HEX } from "@/ui/components/foundation/tones";
import type { WeekDayState } from "@/domain/services/userMeals.service";
import { useT } from "@/ui/hooks/useT";

/**
 * <FuelLogHeaderPresenter> — top of the Fuel Log's page (canvas N1, PER-132):
 * the day label and the Monday–Sunday week strip. The Log · Plan · Meals tabs
 * and the icons are in the app header above it (PER-242, canvas FA4).
 *
 * - Day dots: cyan ring = logged, red = over target, filled = today, dashed =
 *   nothing logged. The canvas's "planned" dot is gone (no plans on days).
 * - Future days can't be picked (Log is past and today only); the header's
 *   calendar button reaches earlier weeks.
 */

export type FuelSection = "log" | "plan" | "meals";

export type WeekDayVM = {
  iso: string;
  /** "Mon" */
  dayName: string;
  /** "23" */
  dayNum: string;
  state: WeekDayState;
  selected: boolean;
};

export const FUEL_SECTIONS: readonly {
  id: FuelSection;
  label: string;
  testID: string;
}[] = [
  {
    id: "log",
    get label() {
      return translate("fuel:diary.tabs.log");
    },
    testID: "fuel-section-log",
  },
  {
    id: "plan",
    get label() {
      return translate("fuel:diary.tabs.plan");
    },
    testID: "fuel-section-plan",
  },
  {
    id: "meals",
    get label() {
      return translate("fuel:diary.tabs.meals");
    },
    testID: "fuel-section-meals",
  },
];

export type FuelLogHeaderProps = {
  dayLabel: string;
  week: readonly WeekDayVM[];
  onSelectDay: (iso: string) => void;
  testID?: string;
};

const STATE_WORDS = {
  logged: "fuel:diary.week.logged",
  over: "fuel:diary.week.over",
  today: "fuel:diary.week.today",
  future: "fuel:diary.week.future",
  empty: "fuel:diary.week.empty",
} as const satisfies Record<WeekDayState, string>;

function dotStyle(state: WeekDayState): {
  borderColor: string;
  borderStyle: "solid" | "dashed";
  backgroundColor: string;
  color: string;
} {
  switch (state) {
    case "logged":
      return {
        borderColor: "#22D3EE",
        borderStyle: "solid",
        backgroundColor: "transparent",
        color: "#F4F4F8",
      };
    case "over":
      return {
        borderColor: "#F87171",
        borderStyle: "solid",
        backgroundColor: "transparent",
        color: "#F4F4F8",
      };
    case "today":
      return {
        borderColor: "#22D3EE",
        borderStyle: "solid",
        backgroundColor: "rgba(34,211,238,0.12)",
        color: "#F4F4F8",
      };
    default:
      return {
        borderColor: "#3A4055",
        borderStyle: "dashed",
        backgroundColor: "transparent",
        color: NEUTRAL_HEX.text3,
      };
  }
}

export function FuelLogHeaderPresenter({
  dayLabel,
  week,
  onSelectDay,
  testID = "fuel-log-header",
}: FuelLogHeaderProps) {
  const t = useT();
  return (
    <View testID={testID} paddingTop={14}>
      <Text
        alignSelf="flex-end"
        fontFamily="$mono"
        fontSize={12}
        color="$text3"
        testID="fuel-day-label"
      >
        {dayLabel}
      </Text>
      <View
        flexDirection="row"
        marginTop={10}
        accessibilityRole="tablist"
        accessibilityLabel={t("fuel:diary.week.list")}
        testID="fuel-week"
      >
        {week.map((d) => {
          const st = dotStyle(d.state);
          const disabled = d.state === "future";
          return (
            <Pressable
              key={d.iso}
              style={{ flex: 1 }}
              onPress={disabled ? undefined : () => onSelectDay(d.iso)}
              disabled={disabled}
              accessibilityRole="tab"
              accessibilityState={{ selected: d.selected, disabled }}
              accessibilityLabel={`${d.dayName} ${d.dayNum}, ${t(STATE_WORDS[d.state])}`}
              testID={`fuel-week-${d.iso}`}
            >
              <View
                alignItems="center"
                gap={6}
                paddingVertical={6}
                borderRadius={14}
                backgroundColor={d.selected ? "$surface" : "transparent"}
              >
                <Text fontFamily="$body" fontSize={11} color="$text3">
                  {d.dayName}
                </Text>
                <View
                  width={36}
                  height={36}
                  borderRadius={9999}
                  borderWidth={2}
                  borderColor={st.borderColor}
                  borderStyle={st.borderStyle}
                  backgroundColor={st.backgroundColor}
                  alignItems="center"
                  justifyContent="center"
                >
                  <Text
                    fontFamily="$mono"
                    fontSize={13}
                    fontWeight="600"
                    color={st.color}
                  >
                    {d.dayNum}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

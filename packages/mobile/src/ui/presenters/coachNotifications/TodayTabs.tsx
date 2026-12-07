import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

/**
 * <TodayTabs> — the coach Today header on iPhone (canvas C4b, PER-195):
 * the date eyebrow over "Queue | Calendar", tabs not pills. The open tab is
 * 24pt white with a violet underline; the other 18pt grey. Both sit on one
 * hairline. Replaces the "Today" title and the Calendar header icon, and the
 * Calendar page's back link and title (Brad's 29 Nov call, reversed by the
 * canvas on 2 Dec).
 *
 * `trailing` holds the Queue's header buttons (C2b) on the date's line, so
 * the tabs keep the full width on a 375pt phone; C4b draws none on the
 * Calendar. Pure.
 */

export type TodayView = "queue" | "calendar";

const TABS: { id: TodayView; label: string }[] = [
  { id: "queue", label: "Queue" },
  { id: "calendar", label: "Calendar" },
];

export function TodayTabs(p: {
  /** "Tue 28 Oct". */
  dateLabel: string;
  active: TodayView;
  onSelect(view: TodayView): void;
  trailing?: ReactNode;
  testID?: string;
}) {
  const testID = p.testID ?? "today-tabs";
  return (
    <View testID={testID}>
      <View flexDirection="row" alignItems="center" gap={8}>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$text3"
          numberOfLines={1}
          testID={`${testID}-date`}
        >
          {p.dateLabel}
        </Text>
        {p.trailing}
      </View>
      <View
        flexDirection="row"
        gap={4}
        borderBottomWidth={1}
        borderBottomColor="rgba(255,255,255,0.08)"
        accessibilityRole="tablist"
      >
        {TABS.map((t) => {
          const on = t.id === p.active;
          return (
            <Pressable
              key={t.id}
              onPress={() => p.onSelect(t.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.label}
              testID={`${testID}-${t.id}`}
            >
              <View
                height={44}
                paddingHorizontal={12}
                justifyContent="center"
                borderBottomWidth={2}
                borderBottomColor={on ? "$accentTrainer" : "transparent"}
                marginBottom={-1}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="800"
                  fontSize={on ? 24 : 18}
                  lineHeight={on ? 30 : 24}
                  letterSpacing={on ? -0.6 : -0.3}
                  color={on ? "$text" : "$text3"}
                >
                  {t.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

import { t } from "@persistence/i18n";
import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { CalendarTone } from "@/domain/services/coachCalendar.service";
import { useLanguage } from "@/ui/hooks/useT";
import { themed } from "@/ui/theme/ColourMode";

/**
 * Small shared pieces for the iPhone calendar (C4b), the schedule sheet
 * (C4c), the session sheet and the athlete's upcoming sessions (PER-144
 * part 2). Values follow the canvas C4 boards.
 */

export type PillKind =
  | "done"
  | "next"
  | "cancelled"
  | "declined"
  | "accepted"
  | "invited"
  | null;

const PILL_LABEL: Record<Exclude<PillKind, null>, string> = {
  get done() {
    return t("coach:events.done");
  },
  get next() {
    return t("coach:calendar.next");
  },
  get cancelled() {
    return t("coach:calendar.status.cancelled");
  },
  get declined() {
    return t("coach:calendar.status.declined");
  },
  get accepted() {
    return t("coach:answers.going");
  },
  get invited() {
    return t("coach:calendar.status.invited");
  },
};

const usePills = themed(({ color, line, pick, wash }) => {
  const going = { bg: wash("success", 0.12), color: color.$successText };
  const coach = {
    bg: wash("accentTrainer", 0.14),
    color: color.$accentTrainerBright,
  };
  return {
    done: going,
    next: coach,
    cancelled: {
      bg: pick("rgba(138,138,152,0.14)", line(0.08)),
      color: color.$text2,
    },
    declined: { bg: wash("ember", 0.14), color: color.$emberText },
    accepted: going,
    invited: coach,
  } satisfies Record<Exclude<PillKind, null>, { bg: string; color: string }>;
});

/** The canvas's five-colour key: a session's bar and dot, and its time. */
export const useCalendarTones = themed(
  ({ color }): Record<CalendarTone, { mark: string; text: string }> => ({
    in_person: {
      mark: color.$accentTrainerLine,
      text: color.$accentTrainerText,
    },
    video: { mark: color.$infoLine, text: color.$infoText },
    check_in_call: { mark: color.$emberLine, text: color.$emberText },
    own_training: { mark: color.$primaryLine, text: color.$primaryText },
    forms: { mark: color.$text3, text: color.$text3 },
  }),
);

/** Canvas `.pl`: a small rounded status label. */
export function AgendaPillView(p: {
  kind: Exclude<PillKind, null>;
  /** Overrides the kind's own word (the coach reads "Accepted"). */
  label?: string;
  testID?: string;
}) {
  useLanguage();
  const spec = usePills()[p.kind];
  return (
    <View
      paddingHorizontal={9}
      height={22}
      borderRadius={9999}
      backgroundColor={spec.bg}
      alignItems="center"
      justifyContent="center"
      testID={p.testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={11.5}
        color={spec.color}
      >
        {p.label ?? PILL_LABEL[p.kind]}
      </Text>
    </View>
  );
}

/** C4c's label · value row ("Workout · Upper B"), pressable to choose. */
export function ValueRow(p: {
  label: string;
  value: string;
  onPress?: () => void;
  testID: string;
}) {
  const inner = (
    <View
      flexDirection="row"
      justifyContent="space-between"
      gap={12}
      paddingVertical={8}
      borderBottomWidth={1}
      borderBottomColor="$border"
    >
      <Text fontFamily="$body" fontSize={13} color="$text3">
        {p.label}
      </Text>
      <Text
        flexShrink={1}
        fontFamily="$mono"
        fontWeight="600"
        fontSize={13}
        color="$text"
        textAlign="right"
        numberOfLines={2}
      >
        {p.value}
      </Text>
    </View>
  );
  if (!p.onPress) return <View testID={p.testID}>{inner}</View>;
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${p.label}: ${p.value}`}
      testID={p.testID}
    >
      {inner}
    </Pressable>
  );
}

/** C4c's underline tabs (In person | Video call | Check-in call). */
export function KindTabs<T extends string>(p: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  testID: string;
}) {
  return (
    <View
      flexDirection="row"
      gap={4}
      borderBottomWidth={1}
      borderBottomColor="$border"
      accessibilityRole="tablist"
      testID={p.testID}
    >
      {p.options.map((o) => {
        const on = o.value === p.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => p.onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`${p.testID}-${o.value}`}
          >
            <View
              height={38}
              paddingHorizontal={10}
              justifyContent="center"
              borderBottomWidth={2}
              borderBottomColor={on ? "$accentTrainerLine" : "transparent"}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13.5}
                color={on ? "$text" : "$text3"}
              >
                {o.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A field's error line. */
export function FieldError(p: { message?: string; testID: string }) {
  if (!p.message) return null;
  return (
    <Text
      fontFamily="$body"
      fontSize={12}
      color="$errorText"
      marginTop={4}
      accessibilityRole="alert"
      testID={p.testID}
    >
      {p.message}
    </Text>
  );
}

/** Label over a field, as C4c draws Date / Time / Length / Where. */
export function LabeledField(p: {
  label: string;
  flex: number;
  children: ReactNode;
}) {
  return (
    <View flex={p.flex} gap={6}>
      <Text fontFamily="$body" fontWeight="600" fontSize={12} color="$text2">
        {p.label}
      </Text>
      {p.children}
    </View>
  );
}

import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { IconCheck } from "@/ui/components/icons";
import { ChoiceChips, SegRow } from "@/ui/presenters/coachForms/kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-195 (canvas C4c): the schedule sheet draws Time, Length, Workout,
 * Repeats and "Sam gets" as plain fields and rows, with no choices under
 * them. Tapping one opens its choices here, over the sheet, the way the
 * Date field opens its calendar. Pure.
 */

const ROW_HEIGHT = 46;

/** The card the choices sit on, over a dimmed sheet. */
function PickerFrame(p: {
  visible: boolean;
  label: string;
  onClose(): void;
  testID: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { color, pick } = usePalette();
  const t = useT();
  return (
    <Modal
      visible={p.visible}
      transparent
      animationType="fade"
      onRequestClose={p.onClose}
      testID={p.testID}
    >
      <Pressable
        onPress={p.onClose}
        accessibilityLabel={t("coach:schedule.close", { name: p.label })}
        style={{
          flex: 1,
          backgroundColor: pick("rgba(0,0,0,0.7)", color.$scrim),
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
        testID={`${p.testID}-backdrop`}
      >
        <Pressable
          onPress={() => undefined}
          style={{ width: "100%", maxWidth: 340, maxHeight: "75%" }}
        >
          <View
            backgroundColor="$surface"
            borderColor="$border2"
            borderWidth={1}
            borderRadius={20}
            paddingTop={18}
            paddingBottom={p.footer ? 18 : 8}
            flexShrink={1}
          >
            <Text
              fontFamily="$display"
              fontSize={11}
              fontWeight="600"
              letterSpacing={1.2}
              textTransform="uppercase"
              color="$text3"
              paddingHorizontal={20}
              marginBottom={6}
              accessibilityRole="header"
            >
              {p.label}
            </Text>
            {p.children}
            {p.footer ? (
              <View paddingHorizontal={20} paddingTop={14}>
                {p.footer}
              </View>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** One list of choices: Time, Length, Workout or what the client gets. */
export function PickerModal<T extends string>(p: {
  visible: boolean;
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onPick(value: T): void;
  onClose(): void;
  testID: string;
}) {
  const { color } = usePalette();
  const at = Math.max(
    0,
    p.options.findIndex((o) => o.value === p.value),
  );
  return (
    <PickerFrame
      visible={p.visible}
      label={p.label}
      onClose={p.onClose}
      testID={p.testID}
    >
      <ScrollView
        // Opens on the current choice (a long list, like Time).
        contentOffset={{ x: 0, y: Math.max(0, (at - 2) * ROW_HEIGHT) }}
        accessibilityRole="radiogroup"
        accessibilityLabel={p.label}
        testID={`${p.testID}-list`}
      >
        {p.options.map((o) => {
          const on = o.value === p.value;
          return (
            <Pressable
              key={o.value}
              onPress={() => p.onPick(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.label}
              testID={`${p.testID}-${o.value || "none"}`}
            >
              <View
                height={ROW_HEIGHT}
                paddingHorizontal={20}
                flexDirection="row"
                alignItems="center"
                gap={10}
                backgroundColor={on ? "$accentTrainerDim" : "transparent"}
              >
                <Text
                  flex={1}
                  fontFamily="$body"
                  fontWeight={on ? "600" : "500"}
                  fontSize={14}
                  color={on ? "$text" : "$text2"}
                  numberOfLines={1}
                >
                  {o.label}
                </Text>
                {on ? (
                  <IconCheck size={16} color={color.$accentTrainerText} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </PickerFrame>
  );
}

const DAYS = [
  { iso: 1, id: "mon" },
  { iso: 2, id: "tue" },
  { iso: 3, id: "wed" },
  { iso: 4, id: "thu" },
  { iso: 5, id: "fri" },
  { iso: 6, id: "sat" },
  { iso: 7, id: "sun" },
] as const;

/**
 * Repeats: not at all, or weekly on one or more weekdays for a number of
 * weeks ("Weekly · Mon and Thu"). The date's own weekday is always on.
 */
export function RepeatPicker(p: {
  visible: boolean;
  /** The date's ISO weekday, or null before a date is picked. */
  startDay: number | null;
  weeks: number;
  /** The weekdays chosen besides the date's own (ISO). */
  chosen: number[];
  /** Weeks this many days can run for. */
  weekOptions: number[];
  onChange(next: { repeatWeeks: number; repeatDays: number[] }): void;
  onClose(): void;
  testID: string;
}) {
  const { edge, wash } = usePalette();
  const t = useT();
  const weekly = p.weeks > 1;
  const firstWeekly = p.weekOptions.find((n) => n > 1) ?? 2;
  return (
    <PickerFrame
      visible={p.visible}
      label={t("coach:calendar.repeats")}
      onClose={p.onClose}
      testID={p.testID}
      footer={
        <Btn
          variant="filled"
          tone="trainer"
          full
          onPress={p.onClose}
          testID={`${p.testID}-done`}
        >
          {t("done")}
        </Btn>
      }
    >
      <View paddingHorizontal={20} gap={14} paddingTop={6}>
        <SegRow
          label={t("coach:calendar.repeats")}
          options={[
            { value: "none", label: t("coach:schedule.noRepeat") },
            { value: "weekly", label: t("coach:schedule.weekly") },
          ]}
          value={weekly ? "weekly" : "none"}
          onChange={(v) =>
            p.onChange(
              v === "weekly"
                ? { repeatWeeks: firstWeekly, repeatDays: [] }
                : { repeatWeeks: 1, repeatDays: [] },
            )
          }
          testID={`${p.testID}-mode`}
        />
        {weekly ? (
          <>
            <View
              flexDirection="row"
              justifyContent="space-between"
              accessibilityLabel={t("coach:schedule.on")}
              testID={`${p.testID}-days`}
            >
              {DAYS.map((d) => {
                const name = t(`coach:days.long.${d.id}`);
                const own = d.iso === p.startDay;
                const on = own || p.chosen.includes(d.iso);
                return (
                  <Pressable
                    key={d.iso}
                    disabled={own}
                    onPress={() =>
                      p.onChange({
                        repeatWeeks: p.weeks,
                        repeatDays: (on
                          ? p.chosen.filter((x) => x !== d.iso)
                          : [...p.chosen, d.iso]
                        )
                          .filter((x) => x !== p.startDay)
                          .sort((a, b) => a - b),
                      })
                    }
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: own }}
                    accessibilityLabel={
                      own ? t("coach:schedule.ownDay", { day: name }) : name
                    }
                    testID={`${p.testID}-day-${d.iso}`}
                  >
                    <View
                      width={36}
                      height={36}
                      borderRadius={9999}
                      alignItems="center"
                      justifyContent="center"
                      borderWidth={1}
                      borderColor={on ? edge("accentTrainer", 0.5) : "$border2"}
                      backgroundColor={
                        on ? wash("accentTrainer", 0.14) : "$surface"
                      }
                    >
                      <Text
                        fontFamily="$body"
                        fontWeight="600"
                        fontSize={13}
                        color={on ? "$text" : "$text3"}
                      >
                        {t(`coach:days.letter.${d.id}`)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View gap={8}>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={12}
                color="$text2"
              >
                {t("coach:schedule.for")}
              </Text>
              <ChoiceChips
                label={t("coach:schedule.for")}
                options={p.weekOptions
                  .filter((n) => n > 1)
                  .map((n) => ({
                    value: String(n),
                    label: t("coach:schedule.weeks", { count: n }),
                  }))}
                value={String(p.weeks)}
                onChange={(n) =>
                  p.onChange({ repeatWeeks: Number(n), repeatDays: p.chosen })
                }
                testID={`${p.testID}-weeks`}
              />
            </View>
          </>
        ) : null}
      </View>
    </PickerFrame>
  );
}

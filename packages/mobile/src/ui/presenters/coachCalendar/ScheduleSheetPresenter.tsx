import { t } from "@persistence/i18n";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { DateCalendarModal } from "@/ui/components/DatePickerField";
import type {
  SessionKind,
  SessionScope,
  SessionWorkoutOption,
} from "@/domain/models/coachCalendar";
import {
  KIND_LABEL,
  isoWeekday,
  lengthLabel,
  longDay,
  parseDay,
  reminderLabel,
  weeklyLabel,
} from "@/domain/services/coachCalendar.service";
import {
  FieldButton,
  FieldInput,
  Note,
  SegRow,
} from "@/ui/presenters/coachForms/kit";
import {
  LENGTH_OPTIONS,
  LOCATION_MAX,
  REMINDER_OPTIONS,
  VIDEO_URL_MAX,
  normaliseTime,
  repeatWeekdays,
  timeOptions,
  weekOptions,
  withCurrent,
  type ScheduleValues,
} from "@/ui/forms/scheduleSessionForms";
import { FieldError, KindTabs, LabeledField, ValueRow } from "./calendarKit";
import { PickerModal, RepeatPicker } from "./SchedulePickers";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <ScheduleSheetPresenter> — "Schedule with Sam" on iPhone (canvas C4c,
 * PER-144 part 2): kind tabs, date and time, length and where, the linked
 * workout, weekly repeat and what the client gets (invite and reminder).
 * From the calendar it adds a "Who" list and Your training; on Edit of a
 * repeating session it asks whether the change is for this session or this
 * and later.
 *
 * PER-195 (C4c): Time and Length are fields and Workout, Repeats and
 * "Sam gets" are rows, as drawn; their choices open over the sheet
 * (`SchedulePickers`), not inline. Time is picked, not typed. Workouts from
 * the client's programme read "Upper B · from Lean bulk"; a repeat can fall
 * on several weekdays ("Weekly · Mon and Thu"). No Notes field (not drawn).
 *
 * Pure: the container owns the react-hook-form and passes values, errors
 * and `onChange` (see `shared/form/controlled.ts`).
 */

export type ScheduleChooser =
  | "time"
  | "length"
  | "workout"
  | "repeat"
  | "reminder";

export type ScheduleSheetPresenterProps = {
  visible: boolean;
  title: string;
  mode: "create" | "edit";
  values: ScheduleValues;
  errors: Partial<Record<keyof ScheduleValues, string>>;
  onChange(values: ScheduleValues): void;
  kinds: SessionKind[];
  /** The coach's active clients, for "Who" (from the calendar only). */
  clients: { id: string; name: string }[] | null;
  /** Who is booked, read-only on Edit ("Sam Patel"). */
  withNames: string | null;
  /** "Sam gets" / "Clients get". */
  getsLabel: string;
  workouts: SessionWorkoutOption[];
  /** Edit of a repeating session: this one, or this and later. */
  scope: SessionScope | null;
  onScope(scope: SessionScope): void;
  chooser: ScheduleChooser | null;
  onChooser(chooser: ScheduleChooser | null): void;
  dateOpen: boolean;
  onDateOpen(open: boolean): void;
  minDate: string;
  maxDate: string;
  busy: boolean;
  offline: boolean;
  error: string | null;
  onSubmit(): void;
  onClose(): void;
};

/**
 * C4c draws the sheet hugging its fields (about 55% of the phone). With no
 * Who list, booked names or edit scope it fits the 60% snap; otherwise the
 * taller snap leaves room to scroll.
 */
export function sheetHeight(
  p: Pick<ScheduleSheetPresenterProps, "clients" | "withNames" | "scope">,
): "peek" | "tall" {
  return p.clients === null && p.withNames === null && p.scope === null
    ? "peek"
    : "tall";
}

/** C4c "Weekly · Mon and Thu"; "Doesn't repeat". */
function repeatLabel(values: ScheduleValues): string {
  if (values.repeatWeeks <= 1) return t("coach:schedule.noRepeat");
  const days = repeatWeekdays(values);
  return days.length > 0 ? weeklyLabel(days) : t("coach:schedule.weekly");
}

/** C4c "Upper B · from Lean bulk"; a library workout by name. */
function workoutText(w: SessionWorkoutOption | null): string {
  if (!w) return t("coach:words.none");
  return w.from
    ? t("coach:schedule.workoutFrom", { name: w.name, programme: w.from })
    : w.name;
}

function reminderText(m: number): string {
  return m === 0
    ? t("coach:schedule.inviteOnly")
    : t("coach:schedule.inviteReminder", { time: reminderLabel(m) });
}

export function ScheduleSheetPresenter(p: ScheduleSheetPresenterProps) {
  const { edge, wash } = usePalette();
  const t = useT();
  const v = p.values;
  const own = v.kind === "own_training";
  const set = (patch: Partial<ScheduleValues>) =>
    p.onChange({ ...v, ...patch });
  const close = () => p.onChooser(null);
  const pick = (patch: Partial<ScheduleValues>) => {
    set(patch);
    close();
  };
  const day = parseDay(v.date);
  const workout = p.workouts.find((w) => w.id === v.workoutId) ?? null;

  return (
    <>
      <BottomSheet
        visible={p.visible}
        onClose={p.onClose}
        title={p.title}
        accent="trainer"
        height={sheetHeight(p)}
        testID="schedule-sheet"
        footer={
          <View paddingHorizontal={20} paddingTop={6}>
            <Btn
              variant="filled"
              tone="trainer"
              size="lg"
              full
              disabled={p.busy}
              onPress={p.onSubmit}
              testID="schedule-submit"
            >
              {p.busy
                ? t("coach:quickEdit.saving")
                : p.mode === "edit"
                  ? t("coach:schedule.save")
                  : t("coach:schedule.schedule")}
            </Btn>
          </View>
        }
      >
        {p.offline ? (
          <Note testID="schedule-offline">{t("coach:schedule.offline")}</Note>
        ) : null}
        {p.error ? <Note testID="schedule-error">{p.error}</Note> : null}

        <View marginTop={4}>
          <KindTabs
            options={p.kinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            value={v.kind}
            onChange={(kind) =>
              // Your training books no one: drop any ticked clients, or their
              // error would block Schedule.
              set(
                kind === "own_training"
                  ? { kind, clientIds: [], reminderMinutes: 0 }
                  : { kind },
              )
            }
            testID="schedule-kind"
          />
        </View>

        {!own && p.clients ? (
          <View marginTop={12} testID="schedule-who">
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12}
              color="$text2"
              marginBottom={6}
            >
              {t("coach:schedule.who")}
            </Text>
            {p.clients.length === 0 ? (
              <Text fontFamily="$body" fontSize={12.5} color="$text3">
                {t("coach:schedule.noClients")}
              </Text>
            ) : (
              <View flexDirection="row" flexWrap="wrap" gap={8}>
                {p.clients.map((c) => {
                  const on = v.clientIds.includes(c.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() =>
                        set({
                          clientIds: on
                            ? v.clientIds.filter((id) => id !== c.id)
                            : [...v.clientIds, c.id],
                        })
                      }
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={c.name}
                      testID={`schedule-who-${c.id}`}
                    >
                      <View
                        height={34}
                        paddingHorizontal={13}
                        borderRadius={9999}
                        justifyContent="center"
                        borderWidth={1}
                        borderColor={
                          on ? edge("accentTrainer", 0.5) : "$border2"
                        }
                        backgroundColor={
                          on ? wash("accentTrainer", 0.14) : "$surface"
                        }
                      >
                        <Text
                          fontFamily="$body"
                          fontWeight="600"
                          fontSize={13}
                          color={on ? "$text" : "$text2"}
                        >
                          {c.name}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <FieldError
              message={p.errors.clientIds}
              testID="schedule-who-error"
            />
          </View>
        ) : null}

        {p.withNames ? (
          <ValueRow
            label={t("coach:schedule.with")}
            value={p.withNames}
            testID="schedule-with"
          />
        ) : null}

        <View flexDirection="row" gap={8} marginTop={12}>
          <LabeledField label={t("coach:schedule.date")} flex={6}>
            <FieldButton
              onPress={() => p.onDateOpen(true)}
              accessibilityLabel={t("coach:schedule.dateValue", {
                date: day ? longDay(day) : t("coach:schedule.pickDateWord"),
              })}
              testID="schedule-date"
            >
              {day ? longDay(day) : t("coach:schedule.pickDate")}
            </FieldButton>
            <FieldError message={p.errors.date} testID="schedule-date-error" />
          </LabeledField>
          <LabeledField label={t("coach:schedule.time")} flex={4}>
            <FieldButton
              onPress={() => p.onChooser("time")}
              accessibilityLabel={t("coach:schedule.timeValue", {
                time: v.time || t("coach:schedule.pickTimeWord"),
              })}
              testID="schedule-time"
            >
              {v.time || t("coach:schedule.pickTime")}
            </FieldButton>
            <FieldError message={p.errors.time} testID="schedule-time-error" />
          </LabeledField>
        </View>

        <View flexDirection="row" gap={8} marginTop={12}>
          <LabeledField label={t("coach:schedule.length")} flex={4}>
            <FieldButton
              onPress={() => p.onChooser("length")}
              accessibilityLabel={t("coach:schedule.lengthValue", {
                length: lengthLabel(v.durationMin),
              })}
              testID="schedule-length"
            >
              {lengthLabel(v.durationMin)}
            </FieldButton>
            <FieldError
              message={p.errors.durationMin}
              testID="schedule-length-error"
            />
          </LabeledField>
          {v.kind === "in_person" ? (
            <LabeledField label={t("coach:calendar.where")} flex={6}>
              <FieldInput
                value={v.location}
                onChangeText={(location) => set({ location })}
                placeholder={t("coach:schedule.studio")}
                maxLength={LOCATION_MAX}
                accessibilityLabel={t("coach:calendar.where")}
                testID="schedule-where"
              />
              <FieldError
                message={p.errors.location}
                testID="schedule-where-error"
              />
            </LabeledField>
          ) : v.kind === "video" ? (
            <LabeledField label={t("coach:calendar.videoLink")} flex={6}>
              <FieldInput
                value={v.videoUrl}
                onChangeText={(videoUrl) => set({ videoUrl })}
                placeholder={t("coach:schedule.linkStart")}
                maxLength={VIDEO_URL_MAX}
                accessibilityLabel={t("coach:calendar.videoLink")}
                testID="schedule-video"
              />
              <FieldError
                message={p.errors.videoUrl}
                testID="schedule-video-error"
              />
            </LabeledField>
          ) : (
            <View flex={6} />
          )}
        </View>

        <View marginTop={10}>
          <ValueRow
            label={t("coach:calendar.workout")}
            value={workoutText(workout)}
            onPress={() => p.onChooser("workout")}
            testID="schedule-workout"
          />
          <FieldError
            message={p.errors.workoutId}
            testID="schedule-workout-error"
          />

          {p.mode === "create" ? (
            <>
              <ValueRow
                label={t("coach:calendar.repeats")}
                value={repeatLabel(v)}
                onPress={() => p.onChooser("repeat")}
                testID="schedule-repeat"
              />
              <FieldError
                message={p.errors.repeatWeeks}
                testID="schedule-repeat-error"
              />
            </>
          ) : p.scope ? (
            <View marginTop={10}>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={12}
                color="$text2"
                marginBottom={6}
              >
                {t("coach:schedule.change")}
              </Text>
              <SegRow
                label={t("coach:schedule.change")}
                options={[
                  { value: "this", label: t("coach:schedule.thisSession") },
                  { value: "series", label: t("coach:schedule.thisAndLater") },
                ]}
                value={p.scope}
                onChange={p.onScope}
                testID="schedule-scope"
              />
            </View>
          ) : null}

          {!own ? (
            <ValueRow
              label={p.getsLabel}
              value={reminderText(v.reminderMinutes)}
              onPress={() => p.onChooser("reminder")}
              testID="schedule-reminder"
            />
          ) : null}
        </View>
      </BottomSheet>
      <DateCalendarModal
        visible={p.visible && p.dateOpen}
        selectedDate={v.date}
        minimumDate={p.minDate}
        maximumDate={p.maxDate}
        onSelectDate={(date) => {
          set({ date });
          p.onDateOpen(false);
        }}
        onClose={() => p.onDateOpen(false)}
        label={t("coach:schedule.sessionDate")}
        testID="schedule-date-modal"
      />
      <PickerModal
        visible={p.visible && p.chooser === "time"}
        label={t("coach:schedule.time")}
        options={timeOptions(v.time).map((t) => ({ value: t, label: t }))}
        value={normaliseTime(v.time)}
        onPick={(time) => pick({ time })}
        onClose={close}
        testID="schedule-time-options"
      />
      <PickerModal
        visible={p.visible && p.chooser === "length"}
        label={t("coach:schedule.length")}
        options={withCurrent(LENGTH_OPTIONS, v.durationMin).map((m) => ({
          value: String(m),
          label: lengthLabel(m),
        }))}
        value={String(v.durationMin)}
        onPick={(m) => pick({ durationMin: Number(m) })}
        onClose={close}
        testID="schedule-length-options"
      />
      <PickerModal
        visible={p.visible && p.chooser === "workout"}
        label={t("coach:calendar.workout")}
        options={[
          { value: "", label: t("coach:words.none") },
          ...p.workouts.map((w) => ({ value: w.id, label: workoutText(w) })),
        ]}
        value={v.workoutId}
        onPick={(workoutId) => pick({ workoutId })}
        onClose={close}
        testID="schedule-workout-options"
      />
      <RepeatPicker
        visible={p.visible && p.chooser === "repeat"}
        startDay={day ? isoWeekday(day) : null}
        weeks={v.repeatWeeks}
        chosen={v.repeatDays}
        weekOptions={weekOptions(repeatWeekdays(v).length)}
        onChange={(next) => {
          // Fewer weeks when more days would pass 26 sessions.
          const allowed = weekOptions(
            repeatWeekdays({ ...v, repeatDays: next.repeatDays }).length,
          );
          set({
            repeatDays: next.repeatDays,
            repeatWeeks: allowed.includes(next.repeatWeeks)
              ? next.repeatWeeks
              : allowed[allowed.length - 1]!,
          });
        }}
        onClose={close}
        testID="schedule-repeat-options"
      />
      <PickerModal
        visible={p.visible && p.chooser === "reminder"}
        label={p.getsLabel}
        options={withCurrent(REMINDER_OPTIONS, v.reminderMinutes).map((m) => ({
          value: String(m),
          label: reminderText(m),
        }))}
        value={String(v.reminderMinutes)}
        onPick={(m) => pick({ reminderMinutes: Number(m) })}
        onClose={close}
        testID="schedule-reminder-options"
      />
    </>
  );
}

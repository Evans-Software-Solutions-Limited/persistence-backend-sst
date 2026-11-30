import { Pressable, TextInput } from "react-native";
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
  lengthLabel,
  longDay,
  parseDay,
  reminderLabel,
  weekdayName,
} from "@/domain/services/coachCalendar.service";
import {
  ChoiceChips,
  FieldButton,
  FieldInput,
  Note,
  SegRow,
} from "@/ui/presenters/coachForms/kit";
import {
  LENGTH_OPTIONS,
  LOCATION_MAX,
  NOTES_MAX,
  REMINDER_OPTIONS,
  REPEAT_OPTIONS,
  VIDEO_URL_MAX,
  startsAtOf,
  withCurrent,
  type ScheduleValues,
} from "@/ui/forms/scheduleSessionForms";
import { FieldError, KindTabs, LabeledField, ValueRow } from "./calendarKit";

/**
 * <ScheduleSheetPresenter> — "Schedule with Sam" on iPhone (canvas C4c,
 * PER-144 part 2): kind tabs, date and time, length and where, the linked
 * workout, weekly repeat and what the client gets (invite and reminder).
 * From the calendar it adds a "Who" list and Your training; on Edit of a
 * repeating session it asks whether the change is for this session or this
 * and later.
 *
 * Pure: the container owns the react-hook-form and passes values, errors
 * and `onChange` (see `shared/form/controlled.ts`).
 */

export type ScheduleChooser = "length" | "workout" | "repeat" | "reminder";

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

function repeatLabel(n: number, values: ScheduleValues): string {
  if (n === 1) return "Doesn't repeat";
  const start = startsAtOf(values);
  return `Weekly${start ? ` on ${weekdayName(start)}` : ""} · ${n} weeks`;
}

function reminderText(m: number): string {
  return m === 0
    ? "Invite only"
    : `Invite + reminder ${reminderLabel(m)} before`;
}

export function ScheduleSheetPresenter(p: ScheduleSheetPresenterProps) {
  const v = p.values;
  const own = v.kind === "own_training";
  const set = (patch: Partial<ScheduleValues>) =>
    p.onChange({ ...v, ...patch });
  const toggle = (c: ScheduleChooser) =>
    p.onChooser(p.chooser === c ? null : c);
  const day = parseDay(v.date);
  const workoutName =
    p.workouts.find((w) => w.id === v.workoutId)?.name ?? "None";

  return (
    <>
      <BottomSheet
        visible={p.visible}
        onClose={p.onClose}
        title={p.title}
        accent="trainer"
        height="tall"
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
              {p.busy ? "Saving…" : p.mode === "edit" ? "Save" : "Schedule"}
            </Btn>
          </View>
        }
      >
        {p.offline ? (
          <Note testID="schedule-offline">
            {
              "You're offline. This is saved on this phone and sends when you're back."
            }
          </Note>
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
              Who
            </Text>
            {p.clients.length === 0 ? (
              <Text fontFamily="$body" fontSize={12.5} color="$text3">
                No active clients yet.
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
                        borderColor={on ? "rgba(167,139,250,0.5)" : "$border2"}
                        backgroundColor={
                          on ? "rgba(167,139,250,0.14)" : "$surface"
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
          <ValueRow label="With" value={p.withNames} testID="schedule-with" />
        ) : null}

        <View flexDirection="row" gap={8} marginTop={12}>
          <LabeledField label="Date" flex={6}>
            <FieldButton
              onPress={() => p.onDateOpen(true)}
              accessibilityLabel={`Date: ${day ? longDay(day) : "pick a date"}`}
              testID="schedule-date"
            >
              {day ? longDay(day) : "Pick a date"}
            </FieldButton>
            <FieldError message={p.errors.date} testID="schedule-date-error" />
          </LabeledField>
          <LabeledField label="Time" flex={4}>
            <FieldInput
              value={v.time}
              onChangeText={(time) => set({ time })}
              placeholder="07:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              accessibilityLabel="Time"
              testID="schedule-time"
            />
            <FieldError message={p.errors.time} testID="schedule-time-error" />
          </LabeledField>
        </View>

        <View flexDirection="row" gap={8} marginTop={12}>
          <LabeledField label="Length" flex={4}>
            <FieldButton
              onPress={() => toggle("length")}
              accessibilityLabel={`Length: ${lengthLabel(v.durationMin)}`}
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
            <LabeledField label="Where" flex={6}>
              <FieldInput
                value={v.location}
                onChangeText={(location) => set({ location })}
                placeholder="Studio A"
                maxLength={LOCATION_MAX}
                accessibilityLabel="Where"
                testID="schedule-where"
              />
              <FieldError
                message={p.errors.location}
                testID="schedule-where-error"
              />
            </LabeledField>
          ) : v.kind === "video" ? (
            <LabeledField label="Video link" flex={6}>
              <FieldInput
                value={v.videoUrl}
                onChangeText={(videoUrl) => set({ videoUrl })}
                placeholder="https://"
                maxLength={VIDEO_URL_MAX}
                accessibilityLabel="Video link"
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
        {p.chooser === "length" ? (
          <View marginTop={10}>
            <ChoiceChips
              label="Length"
              options={withCurrent(LENGTH_OPTIONS, v.durationMin).map((m) => ({
                value: String(m),
                label: lengthLabel(m),
              }))}
              value={String(v.durationMin)}
              onChange={(m) => {
                set({ durationMin: Number(m) });
                p.onChooser(null);
              }}
              testID="schedule-length-options"
            />
          </View>
        ) : null}

        <View marginTop={10}>
          <ValueRow
            label="Workout"
            value={workoutName}
            onPress={() => toggle("workout")}
            expanded={p.chooser === "workout"}
            testID="schedule-workout"
          />
          {p.chooser === "workout" ? (
            <View marginTop={10} marginBottom={4}>
              <ChoiceChips
                label="Workout"
                options={[
                  { value: "", label: "None" },
                  ...p.workouts.map((w) => ({ value: w.id, label: w.name })),
                ]}
                value={v.workoutId}
                onChange={(workoutId) => {
                  set({ workoutId });
                  p.onChooser(null);
                }}
                testID="schedule-workout-options"
              />
            </View>
          ) : null}
          <FieldError
            message={p.errors.workoutId}
            testID="schedule-workout-error"
          />

          {p.mode === "create" ? (
            <>
              <ValueRow
                label="Repeats"
                value={repeatLabel(v.repeatWeeks, v)}
                onPress={() => toggle("repeat")}
                expanded={p.chooser === "repeat"}
                testID="schedule-repeat"
              />
              {p.chooser === "repeat" ? (
                <View marginTop={10} marginBottom={4}>
                  <ChoiceChips
                    label="Repeats"
                    options={REPEAT_OPTIONS.map((n) => ({
                      value: String(n),
                      label: n === 1 ? "Doesn't repeat" : `${n} weeks`,
                    }))}
                    value={String(v.repeatWeeks)}
                    onChange={(n) => {
                      set({ repeatWeeks: Number(n) });
                      p.onChooser(null);
                    }}
                    testID="schedule-repeat-options"
                  />
                </View>
              ) : null}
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
                Change
              </Text>
              <SegRow
                label="Change"
                options={[
                  { value: "this", label: "This session" },
                  { value: "series", label: "This and later" },
                ]}
                value={p.scope}
                onChange={p.onScope}
                testID="schedule-scope"
              />
            </View>
          ) : null}

          {!own ? (
            <>
              <ValueRow
                label={p.getsLabel}
                value={reminderText(v.reminderMinutes)}
                onPress={() => toggle("reminder")}
                expanded={p.chooser === "reminder"}
                testID="schedule-reminder"
              />
              {p.chooser === "reminder" ? (
                <View marginTop={10} marginBottom={4}>
                  <ChoiceChips
                    label={p.getsLabel}
                    options={withCurrent(
                      REMINDER_OPTIONS,
                      v.reminderMinutes,
                    ).map((m) => ({
                      value: String(m),
                      label: m === 0 ? "Invite only" : reminderLabel(m),
                    }))}
                    value={String(v.reminderMinutes)}
                    onChange={(m) => {
                      set({ reminderMinutes: Number(m) });
                      p.onChooser(null);
                    }}
                    testID="schedule-reminder-options"
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </View>

        <View marginTop={12} gap={6}>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={12}
            color="$text2"
          >
            Notes
          </Text>
          <TextInput
            value={v.notes}
            onChangeText={(notes) => set({ notes })}
            multiline
            maxLength={NOTES_MAX}
            placeholder="Only you see these"
            placeholderTextColor="#5C5C68"
            accessibilityLabel="Notes"
            testID="schedule-notes"
            style={{
              minHeight: 64,
              borderRadius: 12,
              backgroundColor: "#1A1D29",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.10)",
              paddingHorizontal: 14,
              paddingVertical: 10,
              color: "#F4F4F8",
              fontFamily: "Geist",
              fontSize: 14,
              textAlignVertical: "top",
            }}
          />
          <FieldError message={p.errors.notes} testID="schedule-notes-error" />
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
        label="Session date"
        testID="schedule-date-modal"
      />
    </>
  );
}

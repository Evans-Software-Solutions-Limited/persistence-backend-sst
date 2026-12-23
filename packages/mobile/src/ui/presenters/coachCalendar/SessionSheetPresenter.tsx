import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import type {
  AttendeeStatus,
  SessionScope,
} from "@/domain/models/coachCalendar";
import { STATUS_LABEL } from "@/domain/services/coachCalendar.service";
import { Note } from "@/ui/presenters/coachForms/kit";
import { AgendaPillView, ValueRow } from "./calendarKit";
import { useT } from "@/ui/hooks/useT";

/**
 * <SessionSheetPresenter> — a booked session opened from the iPhone
 * calendar (PER-144 part 2; the web's session dialog, #581): when, where,
 * workout, repeat and reminder, and each client's answer. Edit and Cancel
 * show until the session starts; a repeating session cancels this one, or
 * this and later.
 *
 * Pure.
 */

export type SessionSheetPresenterProps = {
  visible: boolean;
  title: string;
  /** Label · value rows, in order (When, Kind, Where, Workout…). */
  rows: { label: string; value: string }[];
  attendees: { id: string; name: string; status: AttendeeStatus }[];
  /** Edit and Cancel are offered (not started, not cancelled). */
  canChange: boolean;
  /** Booked offline: only Cancel (the whole booking) until it sends. */
  waiting: boolean;
  /** Booked offline and being sent: nothing can change until it lands. */
  sending: boolean;
  repeating: boolean;
  confirming: boolean;
  busy: boolean;
  error: string | null;
  onEdit(): void;
  onAskCancel(): void;
  onKeep(): void;
  onCancel(scope: SessionScope): void;
  onClose(): void;
};

export function SessionSheetPresenter(p: SessionSheetPresenterProps) {
  const t = useT();
  const repeating = p.repeating && !p.waiting;
  let footer = null;
  if (p.canChange && !p.sending) {
    footer = p.confirming ? (
      <View paddingHorizontal={20} paddingTop={6} gap={8}>
        {repeating ? (
          <>
            <Btn
              variant="outline"
              tone="error"
              size="lg"
              full
              disabled={p.busy}
              onPress={() => p.onCancel("this")}
              testID="session-cancel-this"
            >
              {t("coach:schedule.cancelThis")}
            </Btn>
            <Btn
              variant="outline"
              tone="error"
              size="lg"
              full
              disabled={p.busy}
              onPress={() => p.onCancel("series")}
              testID="session-cancel-series"
            >
              {t("coach:schedule.cancelLater")}
            </Btn>
          </>
        ) : (
          <Btn
            variant="filled"
            tone="error"
            size="lg"
            full
            disabled={p.busy}
            onPress={() => p.onCancel("this")}
            testID="session-cancel-confirm"
          >
            {p.waiting
              ? t("coach:schedule.cancelBooking")
              : t("coach:schedule.cancelSession")}
          </Btn>
        )}
        <Btn
          variant="ghost"
          tone="trainer"
          size="lg"
          full
          disabled={p.busy}
          onPress={p.onKeep}
          testID="session-keep"
        >
          {t("coach:schedule.keep")}
        </Btn>
      </View>
    ) : (
      <View paddingHorizontal={20} paddingTop={6} flexDirection="row" gap={8}>
        <View flex={1}>
          <Btn
            variant="outline"
            tone="error"
            size="lg"
            full
            disabled={p.busy}
            onPress={p.onAskCancel}
            testID="session-cancel"
          >
            {t("cancel")}
          </Btn>
        </View>
        {p.waiting ? null : (
          <View flex={1}>
            <Btn
              variant="filled"
              tone="trainer"
              size="lg"
              full
              disabled={p.busy}
              onPress={p.onEdit}
              testID="session-edit"
            >
              {t("coach:schedule.edit")}
            </Btn>
          </View>
        )}
      </View>
    );
  }

  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={p.title}
      accent="trainer"
      testID="session-sheet"
      footer={footer ?? undefined}
    >
      {p.error ? <Note testID="session-error">{p.error}</Note> : null}
      {p.waiting ? (
        <Note testID="session-waiting">
          {t("coach:schedule.bookedOffline")}
        </Note>
      ) : null}
      {p.sending ? (
        <Note testID="session-sending">{t("coach:schedule.sending")}</Note>
      ) : null}
      {p.rows.map((r) => (
        <ValueRow
          key={r.label}
          label={r.label}
          value={r.value}
          testID={`session-row-${r.label.toLowerCase().replace(/\s+/g, "-")}`}
        />
      ))}
      {p.attendees.length > 0 ? (
        <View marginTop={16} testID="session-attendees">
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
            marginBottom={4}
          >
            {t("coach:schedule.answers")}
          </Text>
          {p.attendees.map((a) => (
            <View
              key={a.id}
              flexDirection="row"
              alignItems="center"
              paddingVertical={8}
              borderBottomWidth={1}
              borderBottomColor="$border"
              testID={`session-attendee-${a.id}`}
            >
              <Text flex={1} fontFamily="$body" fontSize={14} color="$text">
                {a.name}
              </Text>
              <AgendaPillView kind={a.status} label={STATUS_LABEL[a.status]} />
            </View>
          ))}
        </View>
      ) : null}
    </BottomSheet>
  );
}

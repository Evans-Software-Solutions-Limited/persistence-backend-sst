import { useRef, type ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  type GestureResponderEvent,
} from "react-native";
import type { CalendarTone } from "@/domain/services/coachCalendar.service";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconChevronD, IconChevronR, IconPlus } from "@/ui/components/icons";
import { NoteLine } from "@/ui/presenters/coachNotifications/kit";
import {
  TodayDate,
  TodayShell,
} from "@/ui/presenters/coachNotifications/TodayTabs";
import { Note } from "@/ui/presenters/coachForms/kit";
import { AgendaPillView, useCalendarTones, type PillKind } from "./calendarKit";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <CoachCalendarPresenter> — the coach's calendar on iPhone: canvas C4b, a
 * day agenda under a week strip (PER-144 part 2). PER-195: it is Today's
 * Calendar tab (Queue | Calendar), with no back link, title or week arrows,
 * as drawn. Other weeks are a swipe on the week strip away (VoiceOver:
 * the strip's Next week / Previous week actions); tapping Calendar again
 * comes back to today.
 *
 * Each row: the time in the kind's colour, a colour bar, who or what, and a
 * Done / Next / Cancelled / Declined pill. Forms due close the day and open
 * to show who owes them. The violet + books a session (C4c).
 *
 * Pure. The container owns the data, the week and the selected day.
 */

export type CalendarDayVM = {
  key: string;
  /** "Mon". */
  weekday: string;
  /** "27". */
  date: string;
  selected: boolean;
  today: boolean;
  dots: CalendarTone[];
  /** "Tuesday 28 October, 2 sessions" for screen readers. */
  label: string;
};

export type AgendaRowVM =
  | {
      type: "session";
      key: string;
      time: string;
      tone: CalendarTone;
      title: string;
      subtitle: string;
      pill: PillKind;
      /** Booked offline and not on the server yet. */
      waiting: boolean;
    }
  | {
      type: "forms";
      key: string;
      title: string;
      detail: string;
      late: number;
      expanded: boolean;
      clients: { id: string; name: string; late: boolean }[];
    };

export type CoachCalendarPresenterProps = {
  /** "Tue 28 Oct" (the selected day). */
  dayLabel: string;
  /** "Week 44 · 27 Oct – 2 Nov", for screen readers. */
  weekLabel: string;
  days: CalendarDayVM[];
  rows: AgendaRowVM[];
  /** Offline line, or null. */
  notice: string | null;
  /** A queued edit lost to a change made on another device. */
  conflict: boolean;
  /** Saved / scheduled message, or null. */
  toast: string | null;
  isLoading: boolean;
  loadError: string | null;
  isRefreshing: boolean;
  /** PER-195: the Queue tab. */
  onShowQueue(): void;
  /** PER-195: Calendar tapped while open: back to today. */
  onShowToday(): void;
  onPrevWeek(): void;
  onNextWeek(): void;
  onSelectDay(key: string): void;
  onOpenSession(id: string): void;
  onToggleForms(key: string): void;
  onOpenClient(clientId: string): void;
  onSchedule(): void;
  onRefresh(): void;
  onDismissConflict(): void;
  onDismissToast(): void;
};

/** A horizontal swipe this far (and more across than down) turns the week. */
export const SWIPE_MIN = 40;

/** -1 previous week, 1 next week, 0 not a swipe. */
export function swipeWeek(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

function WeekStrip(p: {
  days: CalendarDayVM[];
  weekLabel: string;
  onSelect(key: string): void;
  onPrevWeek(): void;
  onNextWeek(): void;
}) {
  const t = useT();
  const tones = useCalendarTones();
  const start = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: GestureResponderEvent) => {
    start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const turn = swipeWeek(
      e.nativeEvent.pageX - from.x,
      e.nativeEvent.pageY - from.y,
    );
    if (turn === 1) p.onNextWeek();
    else if (turn === -1) p.onPrevWeek();
  };
  return (
    <View
      flexDirection="row"
      paddingVertical={14}
      accessibilityRole="tablist"
      accessibilityLabel={p.weekLabel}
      accessibilityActions={[
        { name: "nextWeek", label: t("coach:calendar.nextWeek") },
        { name: "previousWeek", label: t("coach:calendar.previousWeek") },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "nextWeek") p.onNextWeek();
        else if (e.nativeEvent.actionName === "previousWeek") p.onPrevWeek();
      }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => {
        start.current = null;
      }}
      testID="calendar-week-strip"
    >
      {p.days.map((d) => (
        <Pressable
          key={d.key}
          style={{ flex: 1 }}
          onPress={() => p.onSelect(d.key)}
          accessibilityRole="tab"
          accessibilityState={{ selected: d.selected }}
          accessibilityLabel={d.label}
          testID={`calendar-day-${d.key}`}
        >
          <View alignItems="center" gap={4}>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={11}
              color="$text3"
            >
              {d.weekday}
            </Text>
            <View
              width={34}
              height={34}
              borderRadius={9999}
              alignItems="center"
              justifyContent="center"
              backgroundColor={d.selected ? "$accentTrainer" : "$surface"}
              outlineStyle="solid"
              outlineWidth={1}
              outlineColor={d.selected ? "$accentTrainerEdge" : "transparent"}
              outlineOffset={-1}
              borderWidth={d.today && !d.selected ? 1 : 0}
              borderColor="$accentTrainerLine"
            >
              <Text
                fontFamily="$mono"
                fontSize={13}
                color={d.selected ? "$accentTrainerInk" : "$text"}
              >
                {d.date}
              </Text>
            </View>
            <View flexDirection="row" gap={2} height={4}>
              {d.dots.map((tone, i) => (
                <View
                  key={`${tone}-${i}`}
                  width={4}
                  height={4}
                  borderRadius={9999}
                  backgroundColor={tones[tone].mark}
                />
              ))}
            </View>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function SessionRow(p: {
  row: Extract<AgendaRowVM, { type: "session" }>;
  onPress(): void;
}) {
  const t = useT();
  const { row } = p;
  const tone = useCalendarTones()[row.tone];
  const faded = row.pill === "cancelled";
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${row.time}, ${row.title}, ${row.subtitle}${
        row.pill ? `, ${t(`coach:calendar.pillWord.${row.pill}`)}` : ""
      }${row.waiting ? t("coach:calendar.rowWaiting") : ""}`}
      testID={`calendar-row-${row.key}`}
    >
      <View
        flexDirection="row"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderBottomColor="$border"
        opacity={faded ? 0.5 : 1}
      >
        <Text
          width={46}
          fontFamily="$mono"
          fontSize={13}
          color={tone.text}
          paddingTop={1}
        >
          {row.time}
        </Text>
        <View width={3} borderRadius={2} backgroundColor={tone.mark} />
        <View flex={1} minWidth={0}>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={14.5}
            color="$text"
            numberOfLines={1}
            textDecorationLine={faded ? "line-through" : "none"}
          >
            {row.title}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            numberOfLines={1}
          >
            {row.waiting
              ? t("coach:calendar.waitingToSend", { subtitle: row.subtitle })
              : row.subtitle}
          </Text>
        </View>
        {row.pill ? (
          <View alignSelf="center">
            <AgendaPillView kind={row.pill} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function FormsRow(p: {
  row: Extract<AgendaRowVM, { type: "forms" }>;
  onToggle(): void;
  onOpenClient(id: string): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const { row } = p;
  return (
    <View borderBottomWidth={1} borderBottomColor="$border">
      <Pressable
        onPress={p.onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: row.expanded }}
        accessibilityLabel={t("coach:calendar.dueRow", {
          title: row.title,
          detail: row.detail,
        })}
        testID={`calendar-forms-${row.key}`}
      >
        <View flexDirection="row" gap={12} paddingVertical={10}>
          <Text
            width={46}
            fontFamily="$mono"
            fontSize={13}
            color="$text3"
            paddingTop={1}
            {...fitWord(t("coach:calendar.due"))}
          >
            {t("coach:calendar.due")}
          </Text>
          <View width={3} borderRadius={2} backgroundColor="$text3" />
          <View flex={1} minWidth={0}>
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={14.5}
              color="$text"
              numberOfLines={1}
            >
              {row.title}
            </Text>
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {row.late > 0
                ? t("coach:calendar.lateCount", {
                    detail: row.detail,
                    number: row.late,
                  })
                : row.detail}
            </Text>
          </View>
          <View alignSelf="center">
            <IconChevronD size={16} color={color.$text3} />
          </View>
        </View>
      </Pressable>
      {row.expanded ? (
        <View paddingLeft={61} paddingBottom={8} gap={2}>
          {row.clients.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => p.onOpenClient(c.id)}
              accessibilityRole="link"
              accessibilityLabel={t(
                c.late
                  ? "coach:calendar.openCheckInsLate"
                  : "coach:calendar.openCheckIns",
                { name: c.name },
              )}
              testID={`calendar-forms-client-${c.id}`}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={8}
                minHeight={36}
              >
                <Text flex={1} fontFamily="$body" fontSize={13} color="$text">
                  {c.name}
                </Text>
                {c.late ? (
                  <Text fontFamily="$body" fontSize={12} color="$emberText">
                    {t("coach:adherence.late")}
                  </Text>
                ) : null}
                <IconChevronR size={14} color={color.$text3} />
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function CoachCalendarPresenter(p: CoachCalendarPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  let body: ReactNode;
  if (p.isLoading) {
    body = (
      <View paddingVertical={60} alignItems="center" testID="calendar-loader">
        <PLogoDrawLoader />
      </View>
    );
  } else if (p.loadError) {
    body = (
      <View paddingTop={24} testID="calendar-error">
        <ErrorState message={p.loadError} onRetry={p.onRefresh} />
      </View>
    );
  } else if (p.rows.length === 0) {
    body = (
      <View
        marginTop={8}
        padding={18}
        borderRadius={14}
        backgroundColor="$surface"
        alignItems="center"
        gap={4}
        testID="calendar-empty"
      >
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={16}
          color="$text"
          testID="calendar-empty-title"
        >
          {t("coach:calendar.nothingBooked")}
        </Text>
        <Text fontFamily="$body" fontSize={12.5} color="$text3">
          {t("coach:calendar.tapToSchedule", { day: p.dayLabel })}
        </Text>
      </View>
    );
  } else {
    body = (
      <View testID="calendar-agenda">
        {p.rows.map((r) =>
          r.type === "session" ? (
            <SessionRow
              key={r.key}
              row={r}
              onPress={() => p.onOpenSession(r.key)}
            />
          ) : (
            <FormsRow
              key={r.key}
              row={r}
              onToggle={() => p.onToggleForms(r.key)}
              onOpenClient={p.onOpenClient}
            />
          ),
        )}
      </View>
    );
  }

  return (
    <TodayShell
      active="calendar"
      onSelect={(view) =>
        view === "queue" ? p.onShowQueue() : p.onShowToday()
      }
      testID="coach-calendar"
    >
      <ScrollView
        testID="calendar-scroll"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 140,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <TodayDate label={p.dayLabel} />
        {p.notice ? (
          <NoteLine text={p.notice} testID="calendar-notice" />
        ) : null}
        {p.conflict ? (
          <Note onDismiss={p.onDismissConflict} testID="calendar-conflict">
            {t("coach:calendar.conflict")}
          </Note>
        ) : null}
        {p.toast ? (
          <Note onDismiss={p.onDismissToast} testID="calendar-toast">
            {p.toast}
          </Note>
        ) : null}
        <WeekStrip
          days={p.days}
          weekLabel={p.weekLabel}
          onSelect={p.onSelectDay}
          onPrevWeek={p.onPrevWeek}
          onNextWeek={p.onNextWeek}
        />
        {body}
      </ScrollView>
      <View position="absolute" right={20} bottom={20}>
        <Pressable
          onPress={p.onSchedule}
          accessibilityRole="button"
          accessibilityLabel={t("coach:schedule.schedule")}
          testID="calendar-schedule"
        >
          <View
            width={56}
            height={56}
            borderRadius={9999}
            backgroundColor="$accentTrainer"
            outlineStyle="solid"
            outlineWidth={1}
            outlineColor="$accentTrainerEdge"
            outlineOffset={-1}
            alignItems="center"
            justifyContent="center"
          >
            <IconPlus size={22} color={color.$accentTrainerInk} />
          </View>
        </Pressable>
      </View>
    </TodayShell>
  );
}

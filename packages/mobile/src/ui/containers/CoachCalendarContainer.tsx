import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import {
  dismissCalendarConflict,
  sessionSyncState,
} from "@/application/commands/coachCalendar.command";
import type { CoachSession, SessionScope } from "@/domain/models/coachCalendar";
import {
  KIND_LABEL,
  addDays,
  agendaForDay,
  bookedAttendees,
  cachedRange,
  canChange,
  clock,
  dayDots,
  dayKey,
  lengthLabel,
  longDay,
  personName,
  rangeCovers,
  reminderLabel,
  sameDay,
  sessionTitle,
  startOfDay,
  weekDays,
  weekStart,
  seriesWeekdays,
  weekTitle,
  weekdayName,
  weeklyLabel,
} from "@/domain/services/coachCalendar.service";
import { suggestedStart } from "@/ui/forms/scheduleSessionForms";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import {
  useCoachCalendar,
  useCoachSessionActions,
} from "@/ui/hooks/useCoachCalendar";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import {
  CoachCalendarPresenter,
  type AgendaRowVM,
  type CalendarDayVM,
} from "@/ui/presenters/coachCalendar/CoachCalendarPresenter";
import { SessionSheetPresenter } from "@/ui/presenters/coachCalendar/SessionSheetPresenter";
import { coachCalendarRoutes } from "./coachCalendar/routes";
import {
  ScheduleSheetContainer,
  type ScheduleTarget,
} from "./coachCalendar/ScheduleSheetContainer";

/** Rows of the session sheet. */
export function sessionRows(
  s: CoachSession,
  series: readonly CoachSession[] = [],
): { label: string; value: string }[] {
  const start = new Date(s.startsAt);
  const end = new Date(s.endsAt);
  const rows = [
    {
      label: "When",
      value: `${longDay(start)} · ${clock(start)}–${clock(end)} · ${lengthLabel(s.durationMin)}`,
    },
    { label: "Kind", value: KIND_LABEL[s.kind] },
  ];
  if (s.location) rows.push({ label: "Where", value: s.location });
  if (s.videoUrl) rows.push({ label: "Video link", value: s.videoUrl });
  rows.push({ label: "Workout", value: s.workout?.name ?? "None" });
  if (s.seriesId) {
    // PER-195: "Weekly · Mon and Thu", from the occurrences the phone holds.
    rows.push({
      label: "Repeats",
      value: weeklyLabel(seriesWeekdays(s, series)),
    });
  }
  if (s.kind !== "own_training") {
    rows.push({
      label: "Reminder",
      value: s.reminderMinutes
        ? `${reminderLabel(s.reminderMinutes)} before`
        : "None",
    });
  }
  if (s.notes) rows.push({ label: "Notes", value: s.notes });
  return rows;
}

/**
 * <CoachCalendarContainer> — the coach's calendar on iPhone (canvas C4b,
 * PER-144 part 2). PER-195: Today's Calendar tab (`CoachTodayTabsContainer`
 * owns which tab is open).
 *
 * Reads `GET /trainers/me/calendar` for the visible week ± 2 weeks
 * cache-first (SQLite, so it opens offline) and reads again when the coach
 * moves to a week the cache doesn't hold. Tapping a session opens it (Edit,
 * Cancel); + books a session (C4c); a forms-due row opens to who owes it.
 */
export function CoachCalendarContainer({
  onShowQueue,
  openSessionId = null,
  now = () => new Date(),
}: {
  /** PER-195: the Queue tab. */
  onShowQueue(): void;
  /** Opens on this session (a row in the queue). */
  openSessionId?: string | null;
  now?: () => Date;
}) {
  const router = useRouter();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const online = useOnlineStatus();
  const [day, setDay] = useState(() => startOfDay(now()));
  const week = weekStart(day);
  const calendar = useCoachCalendar(week);
  const clients = useGetTrainerClients();
  const actions = useCoachSessionActions({
    online,
    onLocalWrite: calendar.reload,
  });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(openSessionId);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [target, setTarget] = useState<ScheduleTarget | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = calendar.refresh;
  // This week from the weeks last browsed or, coming from Today, the weeks
  // around it.
  const shown = cachedRange(calendar.data, week, addDays(week, 7));
  const data = shown ?? calendar.data;
  // A week the cache doesn't hold (with a week either side) reads again.
  const weekKey = dayKey(week);
  const lastWeek = useRef(weekKey);
  useEffect(() => {
    if (lastWeek.current === weekKey) return;
    lastWeek.current = weekKey;
    if (!rangeCovers(calendar.data, addDays(week, -7), addDays(week, 14))) {
      void refresh({ silent: true, waitForInFlight: true });
    }
    // Only a change of week reads again; the cache changing must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey]);
  useRefreshOnFocus(
    useCallback(() => {
      void refresh({ silent: true });
    }, [refresh]),
  );

  const at = now();
  const visible = shown !== null;

  const days: CalendarDayVM[] = weekDays(week).map((d) => {
    const count = visible
      ? (data?.sessions.filter(
          (s) => !s.cancelledAt && sameDay(new Date(s.startsAt), d),
        ).length ?? 0)
      : 0;
    return {
      key: dayKey(d),
      weekday: weekdayName(d),
      date: String(d.getDate()),
      selected: sameDay(d, day),
      today: sameDay(d, at),
      dots: visible ? dayDots(data, d) : [],
      label: `${longDay(d)}, ${count} session${count === 1 ? "" : "s"}`,
    };
  });

  const items = visible ? agendaForDay(data, day, at) : [];
  const rows: AgendaRowVM[] = items.map((item) =>
    item.type === "session"
      ? {
          type: "session",
          key: item.key,
          time: item.time,
          tone: item.tone,
          title: item.title,
          subtitle: item.subtitle,
          pill: item.pill,
          waiting:
            userId !== null &&
            sessionSyncState(storage, userId, item.key) !== "synced",
        }
      : {
          type: "forms",
          key: item.key,
          title: item.title,
          detail: item.detail,
          late: item.late,
          expanded: expanded.has(item.key),
          clients: item.clients,
        },
  );

  const activeClients = useMemo(
    () =>
      (clients.data ?? [])
        .filter((c) => c.status === "active")
        .map((c) => ({ id: c.id, name: personName(c.name) })),
    [clients.data],
  );

  const open = openId
    ? (data?.sessions.find((s) => s.id === openId) ?? null)
    : null;
  const openState =
    open && userId ? sessionSyncState(storage, userId, open.id) : "synced";

  const closeSession = () => {
    setOpenId(null);
    setConfirming(false);
    setSheetError(null);
  };

  const startSave = useCloseAfterSave(openId !== null, closeSession);
  const onCancel = async (scope: SessionScope) => {
    if (!open) return;
    const save = startSave();
    setBusy(true);
    setSheetError(null);
    try {
      const result = await actions.cancel(open, scope);
      if (!result.ok) {
        setSheetError(
          result.error.status === 404
            ? "This session no longer exists."
            : "We couldn't cancel this session. Try again.",
        );
        return;
      }
      if (result.outcome === "busy") {
        setSheetError("This booking is still sending. Try again in a moment.");
        return;
      }
      save.close();
      setToast(
        result.outcome === "dropped"
          ? "Booking removed."
          : result.outcome === "queued"
            ? "Cancelled on this phone. It sends when you're back online."
            : "Session cancelled.",
      );
    } finally {
      setBusy(false);
    }
  };

  const loadFailed = !visible && calendar.error !== null;
  return (
    <>
      <CoachCalendarPresenter
        dayLabel={longDay(day)}
        weekLabel={weekTitle(week)}
        days={days}
        rows={rows}
        notice={
          !online && visible
            ? "You're offline. This is the calendar as last loaded."
            : null
        }
        conflict={calendar.data?.conflict === true}
        toast={toast}
        isLoading={!visible && calendar.error === null}
        loadError={
          loadFailed
            ? online
              ? "Couldn't load the calendar."
              : "You're offline. Connect to load this week."
            : null
        }
        isRefreshing={calendar.isRefreshing}
        onShowQueue={onShowQueue}
        onShowToday={() => setDay(startOfDay(now()))}
        onPrevWeek={() => setDay(addDays(day, -7))}
        onNextWeek={() => setDay(addDays(day, 7))}
        onSelectDay={(key) => {
          const picked = weekDays(week).find((d) => dayKey(d) === key);
          if (picked) setDay(picked);
        }}
        onOpenSession={(id) => {
          setOpenId(id);
          setConfirming(false);
          setSheetError(null);
        }}
        onToggleForms={(key) =>
          setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          })
        }
        onOpenClient={(clientId) =>
          router.push(coachCalendarRoutes.clientCheckIns(clientId) as never)
        }
        onSchedule={() =>
          setTarget({ mode: "create", start: suggestedStart(day, at) })
        }
        onRefresh={() => void refresh()}
        onDismissConflict={() => {
          if (userId) dismissCalendarConflict({ storage, userId });
          calendar.reload();
        }}
        onDismissToast={() => setToast(null)}
      />
      {open ? (
        <SessionSheetPresenter
          visible
          title={sessionTitle(open)}
          rows={sessionRows(open, data?.sessions ?? [])}
          attendees={bookedAttendees(open).map((a) => ({
            id: a.clientId,
            name: personName(a.name),
            status: a.status,
          }))}
          canChange={canChange(open, at)}
          waiting={openState === "waiting"}
          sending={openState === "sending"}
          repeating={open.seriesId !== null}
          confirming={confirming}
          busy={busy}
          error={sheetError}
          onEdit={() => {
            closeSession();
            setTarget({ mode: "edit", session: open });
          }}
          onAskCancel={() => setConfirming(true)}
          onKeep={() => setConfirming(false)}
          onCancel={(scope) => void onCancel(scope)}
          onClose={closeSession}
        />
      ) : null}
      {target ? (
        <ScheduleSheetContainer
          target={target}
          clients={activeClients}
          onClose={() => setTarget(null)}
          onSaved={(message) => {
            setToast(message);
            // A read already out was sent before this write: read again.
            void refresh({ silent: true, waitForInFlight: true });
          }}
          onLocalWrite={calendar.reload}
          now={now}
        />
      ) : null}
    </>
  );
}

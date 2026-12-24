import { useCallback, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import {
  TODAY_VISIBLE_ROWS,
  describeToday,
  filterToday,
  moreSummary,
  shortDate,
  shortTime,
  stripCells,
  todayFilterCounts,
  whoOf,
  whoTarget,
  type TodayFilterId,
} from "@/domain/services/coachNotifications.service";
import {
  addDays,
  cachedRange,
  startOfDay,
} from "@/domain/services/coachCalendar.service";
import {
  describeTodaySession,
  sessionsForToday,
} from "@/domain/services/coachTodaySessions.service";
import { useCoachCalendarToday } from "@/ui/hooks/useCoachCalendar";
import {
  useCoachFeed,
  useCoachNotificationMarks,
  useCoachToday,
} from "@/ui/hooks/useCoachNotifications";
import { computeClientSeatVerdict } from "@/ui/hooks/useFeatureGate";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useMinuteTick } from "@/ui/hooks/useMinuteTick";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import {
  CoachTodayPresenter,
  type TodayRowVM,
} from "@/ui/presenters/coachNotifications/CoachTodayPresenter";
import { routeForTarget } from "./coachNotifications/routes";
import { useT } from "@/ui/hooks/useT";

/**
 * <CoachTodayContainer> — the coach's Today tab on iPhone (canvas C2b,
 * PER-131 part 2), replacing the old client-derived triage home.
 *
 * Reads `GET /trainers/me/today` cache-first (SQLite, so it opens offline),
 * the calendar for today's sessions (PER-247, C4 and C5), and the roster and
 * plan for the Clients cell ("14/20", PER-186). Acting on
 * a row opens the place to act and marks it done; a plain Done only marks it. Done marks are queued, so they work offline too; once
 * one drains the feed reloads, since the server also reads the event.
 */
export function CoachTodayContainer({
  onShowCalendar,
  now = () => new Date(),
}: {
  /** PER-195 (C4b): Today's Calendar tab, on a session when given one. */
  onShowCalendar(sessionId?: string): void;
  now?: () => Date;
}) {
  const t = useT();
  const router = useRouter();
  useMinuteTick();
  const at = now();
  const today = useCoachToday();
  const calendar = useCoachCalendarToday(at);
  const day = startOfDay(at);
  const booking = cachedRange(calendar.data, day, addDays(day, 1));
  // The header's bell reads the feed (TabChrome). It's here only so a pull, a
  // refocus or a done mark refetches it, into the cache the bell watches.
  const feed = useCoachFeed({ enabled: false });
  const clients = useGetTrainerClients();
  const subscription = useMySubscription();
  const online = useOnlineStatus();
  const { markDone } = useCoachNotificationMarks({
    onLocalWrite: today.reload,
  });
  const [filter, setFilter] = useState<TodayFilterId>("all");
  const [showAll, setShowAll] = useState(false);

  const refreshToday = today.refresh;
  const refreshFeed = feed.refresh;
  const refreshClients = clients.refresh;
  const refreshCalendar = calendar.refresh;
  const onRefresh = useCallback(() => {
    void Promise.all([
      refreshToday(),
      refreshFeed(),
      refreshClients(),
      refreshCalendar(),
    ]).catch(() => {});
  }, [refreshToday, refreshFeed, refreshClients, refreshCalendar]);
  const onFocusRefresh = useCallback(() => {
    void Promise.all([
      refreshToday({ silent: true }),
      refreshFeed({ silent: true }),
      refreshClients({ silent: true }),
      refreshCalendar({ silent: true }),
    ]).catch(() => {});
  }, [refreshToday, refreshFeed, refreshClients, refreshCalendar]);
  // Kept-alive tab: refresh on re-entry (skips mount, which fetches anyway).
  useRefreshOnFocus(onFocusRefresh);

  const data = today.data;
  const booked = data ? sessionsForToday(booking, data.schedule, at) : [];
  const queued = data?.counts.total ?? 0;
  // All and Sessions count the rows they list. The coach's own training is
  // listed too, but nobody is waiting on it (Brad, 23 Dec).
  const total = queued + booked.length;
  const needYou =
    queued + booked.filter((s) => s.kind !== "own_training").length;
  const filters = data
    ? todayFilterCounts(data.counts.byKind, total, booked.length)
    : [];
  // A chip whose count drops to 0 disappears: fall back to All rather than
  // show "All clear" over a queue that still has items (as on the web, #578).
  const shown: TodayFilterId = filters.some((f) => f.id === filter)
    ? filter
    : "all";

  const items = useMemo(
    () => (data ? filterToday(data.queue, shown) : []),
    [data, shown],
  );
  // Sessions lead the queue and take its first places.
  const sessions = shown === "all" || shown === "sessions" ? booked : [];
  const sessionRoom = showAll ? sessions.length : TODAY_VISIBLE_ROWS;
  const itemRoom = showAll
    ? items.length
    : Math.max(0, TODAY_VISIBLE_ROWS - sessions.length);
  const visible = items.slice(0, itemRoom);
  const hidden = items.slice(itemRoom);
  const hiddenSessions = Math.max(0, sessions.length - sessionRoom);
  const sessionViews = sessions
    .slice(0, sessionRoom)
    .map((s) => describeTodaySession(s, at));

  const rows: TodayRowVM[] = visible.map((item) => {
    const who = whoOf(item.client, item.facts);
    const view = describeToday(item);
    return {
      eventId: item.eventId,
      name: who.name,
      initials: who.initials,
      label: view.label,
      facts: view.facts,
      time: shortTime(item.occurredAt, at),
      unread: !item.readAt,
      actionLabel: view.action.label,
      canOpenPerson: whoTarget(who) !== null,
    };
  });

  const itemFor = (eventId: string) =>
    data?.queue.find((i) => i.eventId === eventId) ?? null;

  const onAction = (eventId: string) => {
    const item = itemFor(eventId);
    if (!item) return;
    const { action } = describeToday(item);
    if (action.kind === "open") {
      router.push(
        routeForTarget(action.target, t("coach:days.today")) as never,
      );
    }
    // The done mark also sets readAt server-side: reload the feed once it
    // has been sent so the bell's unread count follows (as the web does).
    // A feed fetch already running was issued before the mark landed, so
    // wait for it and fetch again rather than being dropped.
    void markDone(eventId)
      .then(() => refreshFeed({ silent: true, waitForInFlight: true }))
      .catch(() => {});
  };

  const onOpenPerson = (eventId: string) => {
    const item = itemFor(eventId);
    if (!item) return;
    const target = whoTarget(whoOf(item.client, item.facts));
    if (target)
      router.push(routeForTarget(target, t("coach:days.today")) as never);
  };

  const onSessionAction = (id: string) => {
    const action = sessionViews.find((s) => s.id === id)?.action;
    if (action?.kind === "message") {
      const thread = { screen: "thread", clientId: action.clientId } as const;
      router.push(routeForTarget(thread, t("coach:days.today")) as never);
    } else {
      onShowCalendar(id);
    }
  };

  const loadFailed = !data && today.error !== null;
  const activeClients = clients.data
    ? clients.data.filter((c) => c.status === "active").length
    : null;
  // The seat cap the Clients tab shows ("N of M slots used"); none while the
  // plan is loading, lapsed or has no cap.
  const clientLimit =
    activeClients !== null && subscription.data
      ? computeClientSeatVerdict(subscription.data, activeClients).limit
      : null;
  return (
    <CoachTodayPresenter
      dateLabel={shortDate(at)}
      cells={
        data ? stripCells(needYou, activeClients, data.strip, clientLimit) : []
      }
      filters={filters}
      filter={shown}
      sessions={sessionViews}
      rows={rows}
      moreLabel={
        hidden.length + hiddenSessions > 0
          ? moreSummary(hidden, hiddenSessions)
          : null
      }
      notice={!online && data ? t("coach:today.offlineShown") : null}
      isLoading={!data && today.error === null}
      loadError={
        loadFailed
          ? online
            ? t("coach:today.loadFailed")
            : t("coach:today.loadOffline")
          : null
      }
      isRefreshing={today.isRefreshing}
      onRefresh={onRefresh}
      onFilter={(id) => {
        setFilter(id);
        setShowAll(false);
      }}
      onShowMore={() => setShowAll(true)}
      onOpenSession={onShowCalendar}
      onSessionAction={onSessionAction}
      onShowCalendar={() => onShowCalendar()}
      onOpenPerson={onOpenPerson}
      onAction={onAction}
    />
  );
}

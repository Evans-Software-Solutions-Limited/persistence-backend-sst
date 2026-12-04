import { useCallback, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import {
  TODAY_VISIBLE_ROWS,
  describeToday,
  filterToday,
  moreSummary,
  nextSession,
  shortDate,
  shortTime,
  stripCells,
  todayBadge,
  todayFilterCounts,
  whoOf,
  whoTarget,
  type TodayFilterId,
} from "@/domain/services/coachNotifications.service";
import {
  useCoachFeed,
  useCoachNotificationMarks,
  useCoachToday,
} from "@/ui/hooks/useCoachNotifications";
import { computeClientSeatVerdict } from "@/ui/hooks/useFeatureGate";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import {
  CoachTodayPresenter,
  type TodayRowVM,
} from "@/ui/presenters/coachNotifications/CoachTodayPresenter";
import { coachClientRoutes } from "./coachClients/routes";
import { coachCalendarRoutes } from "./coachCalendar/routes";
import {
  coachNotificationRoutes,
  routeForTarget,
} from "./coachNotifications/routes";

/**
 * <CoachTodayContainer> — the coach's Today tab on iPhone (canvas C2b,
 * PER-131 part 2), replacing the old client-derived triage home.
 *
 * Reads `GET /trainers/me/today` cache-first (SQLite, so it opens offline),
 * the feed for the bell's unread count, and the roster and plan for the
 * Clients cell ("14/20", PER-186). Acting on a row opens the place to act and marks it done; a plain
 * Done only marks it. Done marks are queued, so they work offline too; once
 * one drains the feed reloads, since the server also reads the event.
 */
export function CoachTodayContainer({
  now = () => new Date(),
}: {
  now?: () => Date;
}) {
  const router = useRouter();
  const today = useCoachToday();
  const feed = useCoachFeed();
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
  const onRefresh = useCallback(() => {
    void Promise.all([refreshToday(), refreshFeed(), refreshClients()]).catch(
      () => {},
    );
  }, [refreshToday, refreshFeed, refreshClients]);
  const onFocusRefresh = useCallback(() => {
    void Promise.all([
      refreshToday({ silent: true }),
      refreshFeed({ silent: true }),
      refreshClients({ silent: true }),
    ]).catch(() => {});
  }, [refreshToday, refreshFeed, refreshClients]);
  // Kept-alive tab: refresh on re-entry (skips mount, which fetches anyway).
  useRefreshOnFocus(onFocusRefresh);

  const data = today.data;
  const at = now();
  const filters = useMemo(
    () =>
      data ? todayFilterCounts(data.counts.byKind, data.counts.total) : [],
    [data],
  );
  // A chip whose count drops to 0 disappears: fall back to All rather than
  // show "All clear" over a queue that still has items (as on the web, #578).
  const shown: TodayFilterId = filters.some((f) => f.id === filter)
    ? filter
    : "all";

  const items = useMemo(
    () => (data ? filterToday(data.queue, shown) : []),
    [data, shown],
  );
  const visible = showAll ? items : items.slice(0, TODAY_VISIBLE_ROWS);
  const hidden = showAll ? [] : items.slice(TODAY_VISIBLE_ROWS);

  const rows: TodayRowVM[] = visible.map((item) => {
    const who = whoOf(item.client, item.facts);
    const view = describeToday(item);
    return {
      eventId: item.eventId,
      name: who.name,
      initials: who.initials,
      label: view.label,
      tone: view.tone,
      badge: todayBadge(item.kind),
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
      router.push(routeForTarget(action.target, "Today") as never);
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
    if (target) router.push(routeForTarget(target, "Today") as never);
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
        data
          ? stripCells(
              data.counts.total,
              activeClients,
              data.strip,
              clientLimit,
            )
          : []
      }
      next={data ? nextSession(data.schedule, at) : null}
      filters={filters}
      filter={shown}
      rows={rows}
      moreLabel={hidden.length > 0 ? moreSummary(hidden) : null}
      unreadCount={feed.data?.unreadCount ?? 0}
      notice={
        !online && data ? "You're offline. This is Today as last loaded." : null
      }
      isLoading={!data && today.error === null}
      loadError={
        loadFailed
          ? online
            ? "Couldn't load Today."
            : "You're offline. Connect to load Today."
          : null
      }
      isRefreshing={today.isRefreshing}
      onRefresh={onRefresh}
      onFilter={(id) => {
        setFilter(id);
        setShowAll(false);
      }}
      onShowMore={() => setShowAll(true)}
      onOpenNotifications={() =>
        router.push(coachNotificationRoutes.notifications() as never)
      }
      onOpenSearch={() => router.push("/(app)/(tabs)/clients" as never)}
      onOpenNext={() => router.push(coachCalendarRoutes.calendar() as never)}
      onOpenCalendar={() =>
        router.push(coachCalendarRoutes.calendar() as never)
      }
      onInviteClient={() => router.push(coachClientRoutes.add() as never)}
      onOpenPerson={onOpenPerson}
      onAction={onAction}
    />
  );
}

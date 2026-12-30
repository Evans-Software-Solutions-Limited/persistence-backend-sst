import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import type { Notification } from "@/domain/models/notification";
import {
  getNotificationsQuery,
  refreshNotifications,
} from "@/application/notifications/queries/list-notifications.query";
import { groupNotificationsByDate } from "@/application/notifications/grouping";
import { showPopUp } from "@/ui/components/foundation";
import { resolveAndPrimeNotificationRoute } from "@/ui/navigation/notificationRoute";
import { markNotificationReadCommand } from "@/application/notifications/commands/mark-read.command";
import { markAllNotificationsReadCommand } from "@/application/notifications/commands/mark-all-read.command";
import {
  clearNotificationsCommand,
  removeNotificationCommand,
} from "@/application/notifications/commands/remove.command";
import { settlePage } from "@/application/notifications/pending-reads";
import { NotificationsListPresenter } from "@/ui/presenters/NotificationsListPresenter";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useT } from "@/ui/hooks/useT";

/**
 * <NotificationsListContainer> — offline-first list wiring.
 *
 * The SQLite cache is a bounded (100-row LRU) offline fallback; it seeds
 * the first paint, but the VISIBLE list lives in component state and grows
 * with cursor pagination (re-deriving from the cache would cap the view at
 * 100 — Inspector Brad #1).
 *
 * Optimistic-read reconciliation (Inspector Brad #5): a `GET` can race
 * un-flushed mark-read mutations and return rows still unread. Rather than
 * pay the latency of draining the queue before every fetch (the dashboard
 * trade-off), we re-apply locally-pending read state onto every fetched
 * page via `settlePage`, so an optimistic read never flickers back. Removed
 * rows (PER-242) are left out of every page the same way.
 *
 * Liveness (Inspector Brad #6): the list refreshes on screen focus AND on a
 * foreground push receipt, so notifications that arrive while the screen is
 * open (or after navigating away and back) reconcile into the visible list.
 *
 * Spec: specs/09-notifications-social/design.md § NotificationsListPresenter
 *       requirements.md STORY-002
 */

/** Below this many rows the list may not fill the screen, so it can't be scrolled for more. */
const FULL_SCREEN_OF_ROWS = 10;

export function NotificationsListContainer() {
  const t = useT();
  const { api, storage, notifications } = useAdapters();
  const router = useRouter();

  // First paint seeds from the cache (offline-first). `useState` only reads
  // the initializer once — after mount, `items` is owned by state.
  const initial = useMemo(() => getNotificationsQuery(storage), [storage]);
  const [items, setItems] = useState<Notification[]>(initial.notifications);
  const [unreadCount, setUnreadCount] = useState(initial.unreadCount);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const nextCursorRef = useRef<string | null>(null);
  // Bumped on every `reset` (pull-to-refresh / re-anchor). A `loadMore`
  // captures the epoch before awaiting and discards its response if a reset
  // landed meanwhile — otherwise the stale older page would splice in after
  // the fresh page and corrupt the cursor (Inspector Brad #276).
  const loadEpochRef = useRef(0);

  const groups = useMemo(() => groupNotificationsByDate(items), [items]);

  const initialLoadedRef = useRef(false);

  /**
   * Fetch page 1.
   * - `reset` (explicit pull-to-refresh / first load): replace the visible
   *   list with the freshest page and re-anchor the pagination cursor.
   * - `merge` (auto-refresh on focus / push): prepend only genuinely-new
   *   rows (ids not already shown), leaving the already-loaded older pages,
   *   the cursor and the user's scroll position intact. A background event
   *   must not collapse pagination (Inspector Brad #7).
   */
  const loadPageOne = useCallback(
    async (mode: "reset" | "merge"): Promise<number> => {
      if (mode === "reset") setIsRefreshing(true);
      setError(null);
      try {
        const result = await refreshNotifications(api, storage);
        if (!result.ok) {
          setError(new Error(result.error.message));
          return 0;
        }
        const settled = settlePage(result.value, storage);
        const page = settled.notifications;
        if (mode === "reset") {
          // Invalidate any in-flight loadMore so its stale older page can't
          // splice in after this fresh page (Inspector Brad #276).
          loadEpochRef.current += 1;
          nextCursorRef.current = settled.nextCursor;
          setItems(page);
        } else {
          setItems((prev) => {
            const shown = new Map(prev.map((n) => [n.id, n.createdAt]));
            // New here, or a coach message row bumped by a newer message:
            // removing its old copy wouldn't cover the new message.
            const fresh = page.filter(
              (n) => n.createdAt > (shown.get(n.id) ?? ""),
            );
            if (fresh.length === 0) return prev;
            const freshIds = new Set(fresh.map((n) => n.id));
            // Sorted: after a removal, page one also brings in an older row.
            return [...fresh, ...prev.filter((n) => !freshIds.has(n.id))].sort(
              (a, b) => b.createdAt.localeCompare(a.createdAt),
            );
          });
        }
        // Count from the (pending-read-applied) page so a page-2+ mark-read
        // isn't bounced up, and a pending mark-all leaves only post-mark-all
        // arrivals counted.
        setUnreadCount(settled.unreadCount);
        return settled.unreadCount;
      } finally {
        if (mode === "reset") setIsRefreshing(false);
        setIsLoading(false);
      }
    },
    [api, storage],
  );

  // Mark every notification read + clear the OS badge. Used by the header
  // "mark all" action AND by mark-all-on-view (opening the screen). Optimistic
  // on the visible list + cache + a queued PATCH /notifications/all.
  const markAllRead = useCallback(() => {
    markAllNotificationsReadCommand(storage);
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    setUnreadCount(0);
    // Best-effort — setBadgeCountAsync rejects when notification permission
    // is denied; swallow so it doesn't surface as an unhandled rejection on
    // every list open / push (Inspector Brad).
    void notifications.setBadgeCount(0).catch(() => {});
  }, [storage, notifications]);

  // Load page 1, then — per Brad's "viewing the list marks everything read"
  // decision — mark all read if anything is unread (clears the badge).
  const loadAndAcknowledge = useCallback(
    async (mode: "reset" | "merge") => {
      const unread = await loadPageOne(mode);
      if (unread > 0) markAllRead();
    },
    [loadPageOne, markAllRead],
  );

  // Explicit pull-to-refresh → full reset to page 1 (expected for a manual
  // gesture). Returns a promise so the RefreshControl can await it.
  const refresh = useCallback(
    () => loadAndAcknowledge("reset"),
    [loadAndAcknowledge],
  );

  // First focus loads + anchors the cursor; subsequent focuses only merge
  // new rows in, so returning to the screen never resets a paginated list.
  // Either way, opening/returning marks everything read (mark-on-view).
  useFocusEffect(
    useCallback(() => {
      if (initialLoadedRef.current) {
        void loadAndAcknowledge("merge");
      } else {
        initialLoadedRef.current = true;
        void loadAndAcknowledge("reset");
      }
    }, [loadAndAcknowledge]),
  );

  // A push while the screen is open merges new rows in (never a reset) — and
  // since the screen is being viewed, marks them read too.
  useEffect(() => {
    const unsubscribe = notifications.addNotificationReceivedListener(() => {
      void loadAndAcknowledge("merge");
    });
    return unsubscribe;
  }, [notifications, loadAndAcknowledge]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const loadMore = useCallback(async () => {
    let isNothingNew = true;
    // On to the next page while this one adds nothing: every row on it was
    // removed, or is on screen already.
    while (isNothingNew) {
      const cursor = nextCursorRef.current;
      if (!cursor) return;
      // Claim the cursor synchronously BEFORE awaiting. `onEndReached` fires
      // repeatedly across RN versions (threshold cross, content settle, re-
      // scroll); without this guard each repeat fire would re-request the
      // same cursor and append the same page, producing duplicate rows + key
      // collisions (Inspector Brad). Nulling the cursor makes a repeat fire a
      // no-op until the response lands; restore it on failure so a retry can
      // resume.
      nextCursorRef.current = null;
      const epoch = loadEpochRef.current;
      // Fetch the next (older) page straight from the API and APPEND to the
      // visible list. NOT written through the cache (older rows would be
      // pruned by the newest-100 LRU). Re-apply pending reads here too.
      const result = await api.getNotifications({ cursor });
      // A pull-to-refresh (reset) that landed mid-flight bumped the epoch and
      // re-anchored the cursor/list — discard this now-stale older page rather
      // than splicing it after the fresh page (Inspector Brad #276).
      if (loadEpochRef.current !== epoch) return;
      if (!result.ok) {
        nextCursorRef.current = cursor;
        return;
      }
      const settled = settlePage(result.value, storage);
      // A cursor that doesn't move would go round for ever: call it the end.
      nextCursorRef.current =
        settled.nextCursor === cursor ? null : settled.nextCursor;
      const notIn = (list: Notification[]) => {
        const ids = new Set(list.map((n) => n.id));
        return settled.notifications.filter((n) => !ids.has(n.id));
      };
      isNothingNew = notIn(itemsRef.current).length === 0;
      setItems((prev) => [...prev, ...notIn(prev)]);
    }
  }, [api, storage]);

  const onTap = useCallback(
    (notification: Notification) => {
      // Only enqueue a mark-read on an actual unread→read transition —
      // re-tapping an already-read row (to follow its deep link) must not
      // pile up redundant PATCHes in the sync queue (Inspector Brad #9).
      if (notification.readAt === null) {
        markNotificationReadCommand(storage, notification.id);
        const now = new Date().toISOString();
        setItems((prev) =>
          prev.map((n) =>
            n.id === notification.id && n.readAt === null
              ? { ...n, readAt: now }
              : n,
          ),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      // Resolve the deep link (legacy remap + Home fallback for
      // unknown/absent links) via the shared 09.6 resolver; a train-bound
      // link also primes the Training-segment one-shot (M17 Send-brief).
      router.push(
        resolveAndPrimeNotificationRoute(
          notification.deepLink,
          notification.type,
          notification.relatedEntityId,
        ) as never,
      );
    },
    [storage, router],
  );

  const onRemove = useCallback(
    (notification: Notification) => {
      removeNotificationCommand(storage, notification);
      setItems((prev) => prev.filter((n) => n.id !== notification.id));
      if (notification.readAt === null)
        setUnreadCount((c) => Math.max(0, c - 1));
    },
    [storage],
  );

  // Rows were removed until the list no longer fills the screen: bring in older
  // ones, or it would look empty with more to come.
  const itemCountRef = useRef(items.length);
  useEffect(() => {
    const isShorter = items.length < itemCountRef.current;
    itemCountRef.current = items.length;
    if (isShorter && items.length < FULL_SCREEN_OF_ROWS) void loadMore();
    // Every row of the first page was already removed.
    else if (items.length === 0 && !isRefreshing) void loadMore();
  }, [items.length, isRefreshing, loadMore]);

  const onClearAll = useCallback(() => {
    // Fixed now, not on confirm: something can arrive while the question shows.
    const seenAt = items.reduce(
      (newest, n) => (n.createdAt > newest ? n.createdAt : newest),
      "",
    );
    if (seenAt === "") return;
    showPopUp(t("account:notices.clearAllConfirm"), undefined, [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("account:notices.clearAll"),
        style: "destructive",
        onPress: () => {
          clearNotificationsCommand(storage, seenAt);
          // Older pages went too, including one that is on its way.
          loadEpochRef.current += 1;
          nextCursorRef.current = null;
          const isLeft = (n: Notification) => n.createdAt > seenAt;
          setItems((prev) => prev.filter(isLeft));
          const unread = storage.getCachedUnreadCount();
          setUnreadCount(unread);
          void notifications.setBadgeCount(unread).catch(() => {});
        },
      },
    ]);
  }, [items, storage, notifications, t]);

  const onBack = useCallback(() => {
    router.back();
  }, [router]);

  return (
    <NotificationsListPresenter
      groups={groups}
      unreadCount={unreadCount}
      isRefreshing={isRefreshing}
      isLoading={isLoading}
      error={error}
      onTap={onTap}
      onMarkAllRead={markAllRead}
      onRemove={onRemove}
      onClearAll={onClearAll}
      onRefresh={refresh}
      onLoadMore={loadMore}
      onBack={onBack}
    />
  );
}

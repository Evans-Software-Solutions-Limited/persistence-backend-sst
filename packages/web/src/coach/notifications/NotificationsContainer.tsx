import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { t as translate } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { LoadError, Loading } from "../ui/parts";
import { useNotificationsApi } from "./api";
import {
  FEED_TYPES,
  clock,
  describeEvent,
  feedPeople,
  filterFeed,
  groupByClient,
  groupSummary,
  unreadByType,
  whoHref,
  whoOf,
  type FeedTypeId,
} from "./lib";
import {
  NotificationsView,
  type LatestRow,
  type NoteGroup,
} from "./NotificationsView";
import { notificationKeys, useFeed } from "./queries";
import type { CoachEvent, FeedPage } from "./types";
import "./notifications.css";

/**
 * Container for C10e Notifications (PER-131). Loads the latest 200 events
 * (`GET /trainers/me/notifications`); type and client filters work on them
 * in the browser. Read marks go to `POST /trainers/me/notifications/read`
 * (idempotent) and show at once.
 */
export function NotificationsContainer({
  now = () => new Date(),
}: {
  now?: () => Date;
}) {
  const t = useT();
  const api = useNotificationsApi();
  const queryClient = useQueryClient();
  const feed = useFeed();
  const [type, setType] = useState<FeedTypeId>("all");
  const [who, setWho] = useState<string | null>(null);
  const [mode, setMode] = useState<"client" | "latest">("client");
  const [showQuiet, setShowQuiet] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (feed.isPending) return <Loading />;
  if (!feed.data) {
    return (
      <LoadError
        message={
          isCoachApiError(feed.error) && feed.error.offline
            ? t("webCoach:notifications.loadOffline")
            : t("webCoach:notifications.loadFailed")
        }
        onRetry={() => void feed.refetch()}
      />
    );
  }

  const at = now();
  const events = feed.data.data;
  const unreadTotal = feed.data.unreadCount;
  const shown = filterFeed(events, { type, who });
  const counts = unreadByType(events);
  const rowOf = (e: CoachEvent) => ({
    ...describeEvent(e, at),
    id: e.id,
    clientId: e.client?.id ?? null,
    unread: !e.readAt,
  });
  const allGroups: NoteGroup[] = groupByClient(shown).map((g) => ({
    key: g.who.key,
    name: g.who.name,
    initials: g.who.initials,
    summary: groupSummary(g),
    href: whoHref(g.who),
    unread: g.unread,
    rows: g.events.map(rowOf),
  }));
  const latest: LatestRow[] = shown.map((e) => {
    const w = whoOf(e.client, e.payload);
    return { ...rowOf(e), name: w.name, initials: w.initials };
  });

  async function markRead(ids: string[] | "all", key: string) {
    setError(null);
    setBusy(key);
    try {
      await api.markRead(ids);
      const stamp = new Date().toISOString();
      queryClient.setQueryData<FeedPage>(notificationKeys.feed, (old) => {
        if (!old) return old;
        let changed = 0;
        const data = old.data.map((e) => {
          if (e.readAt || (ids !== "all" && !ids.includes(e.id))) return e;
          changed += 1;
          return { ...e, readAt: stamp };
        });
        return {
          ...old,
          data,
          unreadCount:
            ids === "all" ? 0 : Math.max(0, old.unreadCount - changed),
        };
      });
      void queryClient.invalidateQueries({ queryKey: notificationKeys.today });
    } catch (e) {
      setError(
        isCoachApiError(e) && e.offline
          ? translate("webCoach:say.offlineRetry")
          : translate("webCoach:notifications.markFailed"),
      );
    } finally {
      setBusy(null);
    }
  }

  const offlineAsOf =
    isCoachApiError(feed.error) && feed.error.offline
      ? clock(new Date(feed.dataUpdatedAt))
      : null;

  return (
    <NotificationsView
      types={[
        {
          id: "all",
          label: t("webCoach:notifications.all"),
          count: counts.all,
        },
        ...FEED_TYPES.map((f) => ({
          id: f.id,
          label: t(f.labelKey),
          count: counts[f.id],
        })),
      ]}
      type={type}
      people={feedPeople(events).map((w) => ({ key: w.key, name: w.name }))}
      who={who}
      mode={mode}
      groups={allGroups.filter((g) => g.unread > 0)}
      quiet={allGroups.filter((g) => g.unread === 0)}
      showQuiet={showQuiet}
      latest={latest}
      unreadTotal={unreadTotal}
      busy={busy}
      offlineAsOf={offlineAsOf}
      error={error}
      onType={setType}
      onWho={setWho}
      onMode={setMode}
      onShowQuiet={() => setShowQuiet(true)}
      onMarkAll={() => {
        // Trade-off (Inspector Brad, #578): when every unread event is on
        // screen, send their ids, so an event that arrives meanwhile stays
        // unread. When some are older than the 200 loaded, ids alone could
        // never clear them (the badge would stick), so send `{all: true}` and
        // accept that an event arriving in that moment is marked read too.
        const ids = events.filter((e) => !e.readAt).map((e) => e.id);
        if (unreadTotal > ids.length) void markRead("all", "all");
        else if (ids.length > 0) void markRead(ids, "all");
      }}
      onMarkGroup={(key) => {
        const ids = shown
          .filter((e) => !e.readAt && whoOf(e.client, e.payload).key === key)
          .map((e) => e.id);
        if (ids.length > 0) void markRead(ids, key);
      }}
    />
  );
}

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import type {
  CoachEvent,
  CoachEventRemoval,
} from "@/domain/models/coachNotifications";
import {
  FEED_TYPES,
  NO_FEED_FILTER,
  clearTarget,
  clientNote,
  describeEvent,
  feedPeople,
  filterFeed,
  groupByClient,
  groupSummary,
  isFiltered,
  markAllTarget,
  unreadByType,
  whoOf,
  whoTarget,
  type FeedFilter,
  type FeedGroup,
  type FeedTypeId,
} from "@/domain/services/coachNotifications.service";
import { useCoachNotificationsFilter } from "@/state/coach-notifications-filter";
import { showPopUp } from "@/ui/components/foundation";
import {
  useCoachFeed,
  useCoachNotificationMarks,
} from "@/ui/hooks/useCoachNotifications";
import {
  agreedOnly,
  consentWith,
  isLeftAsWritten,
} from "@/domain/services/translationConsent.service";
import { useTranslationConsents } from "@/ui/hooks/useTranslationConsents";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import {
  CoachNotificationsFilterPresenter,
  CoachNotificationsPresenter,
  type NoteGroupVM,
} from "@/ui/presenters/coachNotifications/CoachNotificationsPresenter";
import { routeForTarget } from "./coachNotifications/routes";
import { useLanguage, useT } from "@/ui/hooks/useT";

/** Clients listed in the C10l filter before "+N more clients". */
export const FILTER_PEOPLE_SHOWN = 5;

/** Fewer loaded events than this, and older ones are fetched. */
const FEW_EVENTS = 10;

/**
 * <CoachNotificationsContainer> — the coach's Notifications page on iPhone
 * (canvas C10k / C10l, PER-131 part 2), opened from the bell on Today.
 *
 * Reads the latest 200 events cache-first (SQLite, so it opens offline);
 * type and client filters work on them on the phone. Read marks show at
 * once and are queued (design C D6). The filter stays for the session until
 * the coach resets it. The C10l filter is a bottom sheet over the list
 * (PER-187): it edits a draft, and only "Show N notifications" applies it.
 */
export function CoachNotificationsContainer({
  now = () => new Date(),
}: {
  now?: () => Date;
}) {
  const t = useT();
  const language = useLanguage();
  const router = useRouter();
  const feed = useCoachFeed();
  // PER-246: only events with a client's own words need to know.
  const { data: consents, refresh: refreshConsents } = useTranslationConsents({
    enabled: !!feed.data?.data.some((e) => clientNote(e) !== null),
  });
  const online = useOnlineStatus();
  const { markRead, remove } = useCoachNotificationMarks({
    onLocalWrite: feed.reload,
  });
  const stored = useCoachNotificationsFilter((s) => s.filter);
  const setFilter = useCoachNotificationsFilter((s) => s.setFilter);
  const [showQuiet, setShowQuiet] = useState(false);
  const [draft, setDraft] = useState<FeedFilter | null>(null);
  const [allPeople, setAllPeople] = useState(false);

  const refresh = feed.refresh;
  useRefreshOnFocus(
    useCallback(() => {
      void refresh({ silent: true });
      void refreshConsents({ silent: true });
    }, [refresh, refreshConsents]),
  );

  const events = useMemo(() => feed.data?.data ?? [], [feed.data]);
  /** With more events than are loaded, fetch what moves up into the gap. */
  const takeOff = async (removal: CoachEventRemoval) => {
    const isShort =
      !!removal.older || events.length - removal.ids.length < FEW_EVENTS;
    const hasMore = !!feed.data?.nextCursor;
    await remove(removal);
    if (hasMore && isShort) {
      await refresh({ silent: true, waitForInFlight: true });
    }
  };
  // A person without a name is named in the language on screen.
  // oxlint-disable-next-line react/exhaustive-deps
  const people = useMemo(() => feedPeople(events), [events, language]);

  /** A client no longer in the feed is ignored, never a blank screen. */
  const tidy = useCallback(
    (f: FeedFilter): FeedFilter => ({
      types: f.types,
      who: f.who.filter((k) => people.some((w) => w.key === k)),
    }),
    [people],
  );
  const filter = tidy(stored);
  const at = now();

  const shown = filterFeed(events, filter);
  const counts = unreadByType(events);
  const toVM = (g: FeedGroup): NoteGroupVM => ({
    key: g.who.key,
    name: g.who.name,
    initials: g.who.initials,
    summary: groupSummary(g),
    unread: g.unread,
    canOpen: whoTarget(g.who) !== null,
    rows: g.events.map((e) => {
      const consent = consentWith(consents, "coach", e.client?.id);
      const view = describeEvent(agreedOnly(e, consent), at);
      return {
        id: e.id,
        title: view.title,
        detail: view.detail,
        detailTranslation: view.detailTranslation,
        notTranslated: isLeftAsWritten([clientNote(e)], consent),
        clientName: e.client?.name ?? null,
        tone: view.tone,
        pill: view.pill,
        unread: !e.readAt,
        actionLabel: view.action?.label ?? null,
      };
    }),
  });
  const groups = groupByClient(shown);

  const eventFor = (id: string): CoachEvent | undefined =>
    events.find((e) => e.id === id);

  const named = filter.who
    .map((k) => people.find((w) => w.key === k)?.name)
    .filter((n): n is string => !!n);
  const loadFailed = !feed.data && feed.error !== null;

  // The sheet edits a draft; closed, it shows the applied filter.
  const sheet = draft ?? filter;
  const listed = allPeople ? people : people.slice(0, FILTER_PEOPLE_SHOWN);
  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  return (
    <>
      <CoachNotificationsPresenter
        types={[
          { id: "all", label: t("coach:today.all"), count: counts.all },
          ...FEED_TYPES.map((t) => ({
            id: t.id,
            label: t.label,
            count: counts[t.id],
          })),
        ]}
        type={
          filter.types.length === 0
            ? "all"
            : filter.types.length === 1
              ? filter.types[0]!
              : null
        }
        clientLabel={
          named.length === 0
            ? t("coach:notices.allClients")
            : named.length === 1
              ? named[0]!
              : t("coach:words.clients", { count: named.length })
        }
        groups={groups.filter((g) => g.unread > 0).map(toVM)}
        quiet={groups.filter((g) => g.unread === 0).map(toVM)}
        showQuiet={showQuiet}
        unreadTotal={feed.data?.unreadCount ?? 0}
        notice={!online && feed.data ? t("coach:notices.offline") : null}
        isLoading={!feed.data && feed.error === null}
        loadError={
          loadFailed
            ? online
              ? t("coach:notices.loadFailed")
              : t("coach:notices.loadOffline")
            : null
        }
        isRefreshing={feed.isRefreshing}
        onBack={() => router.back()}
        onOpenFilter={() => {
          setAllPeople(false);
          setDraft(filter);
        }}
        onType={(id) =>
          setFilter({ ...filter, types: id === "all" ? [] : [id] })
        }
        onOpenGroup={(key) => {
          const who = people.find((w) => w.key === key);
          const target = who ? whoTarget(who) : null;
          if (target)
            router.push(routeForTarget(target, t("notifications")) as never);
        }}
        onMarkGroup={(key) => {
          const ids = shown
            .filter((e) => !e.readAt && whoOf(e.client, e.payload).key === key)
            .map((e) => e.id);
          void markRead(ids);
        }}
        onMarkAll={() => {
          const target = feed.data ? markAllTarget(feed.data) : null;
          if (target) void markRead(target);
        }}
        onRemove={(id) => void takeOff({ ids: [id] })}
        onClearAll={() => {
          // Fixed now, not on confirm: something can arrive while it asks.
          const target = feed.data ? clearTarget(feed.data, filter) : null;
          if (!target) return;
          showPopUp(
            isFiltered(filter)
              ? t("coach:notices.clearFilteredConfirm")
              : t("account:notices.clearAllConfirm"),
            undefined,
            [
              { text: t("cancel"), style: "cancel" },
              {
                text: t("account:notices.clearAll"),
                style: "destructive",
                onPress: () => void takeOff(target),
              },
            ],
          );
        }}
        onAction={(id) => {
          const e = eventFor(id);
          const action = e ? describeEvent(e, at).action : null;
          if (action)
            router.push(
              routeForTarget(action.target, t("notifications")) as never,
            );
        }}
        onShowQuiet={() => setShowQuiet(true)}
        onRefresh={() => {
          void refresh();
        }}
      />
      <CoachNotificationsFilterPresenter
        visible={draft !== null}
        types={FEED_TYPES.map((t) => ({
          id: t.id,
          label: t.label,
          on: sheet.types.length === 0 || sheet.types.includes(t.id),
        }))}
        allClients={sheet.who.length === 0}
        people={listed.map((w) => ({
          key: w.key,
          name: w.name,
          initials: w.initials,
          on: sheet.who.includes(w.key),
        }))}
        hiddenPeople={people.length - listed.length}
        matches={filterFeed(events, sheet).length}
        onClose={() => setDraft(null)}
        onReset={() => setDraft(NO_FEED_FILTER)}
        onToggleType={(id) => {
          // "Every type" is shown as every box ticked; unticking one starts
          // from the full list.
          const from =
            sheet.types.length === 0
              ? FEED_TYPES.map((t) => t.id)
              : sheet.types;
          const next = toggle<FeedTypeId>(from, id);
          // No types would read as every type: keep the last one ticked.
          if (next.length === 0) return;
          setDraft({
            ...sheet,
            types: next.length === FEED_TYPES.length ? [] : next,
          });
        }}
        onAllClients={() => setDraft({ ...sheet, who: [] })}
        onTogglePerson={(key) =>
          setDraft({ ...sheet, who: toggle(sheet.who, key) })
        }
        onShowAllPeople={() => setAllPeople(true)}
        onApply={() => {
          setFilter(sheet);
          setDraft(null);
        }}
      />
    </>
  );
}

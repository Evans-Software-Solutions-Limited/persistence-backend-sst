import type { Translate } from "@persistence/i18n";
import { useCallback, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import type { CoachResource } from "@/domain/models/coachResources";
import {
  matchesQuery,
  resourcesOffMessage,
  sharedWithLine,
} from "@/domain/services/coachResources.service";
import {
  useCoachResourceActions,
  useCoachResourceLibrary,
  useCoachResourceShares,
} from "@/ui/hooks/useCoachResources";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import {
  LinkResourceSheetPresenter,
  NameResourceSheetPresenter,
} from "@/ui/presenters/coachResources/ResourceFormSheets";
import {
  ResourcesLibraryPresenter,
  ShareResourceSheetPresenter,
  type ResourceFilter,
} from "@/ui/presenters/coachResources/ResourcesLibraryPresenter";
import { refusalMessage } from "./ClientResourcesContainer";
import { useNewResourceFlow } from "./useNewResourceFlow";
import { useT } from "@/ui/hooks/useT";
import { showPopUp } from "@/ui/components/foundation";

/**
 * Library → Resources on iPhone. Cache-first (works offline); a link made
 * offline waits in the queue. Upload, Share and Delete need a connection
 * (Share falls back to the queue only when the connection drops mid-way).
 * Deleting removes it from every client (Brad, 26 Nov). PER-155: each row
 * says who has it ("Shared with"), cached for offline, names from the
 * cached client list.
 */
export function CoachResourcesLibraryContainer({
  initialQuery = "",
}: {
  /** PER-198: opened from a Library search result, already searched. */
  initialQuery?: string;
} = {}) {
  const t = useT();
  const online = useOnlineStatus();
  const library = useCoachResourceLibrary();
  const clientsQ = useGetTrainerClients();
  const sharesQ = useCoachResourceShares();
  const refreshShares = sharesQ.refresh;
  // The tab stays mounted under Tabs, so sharing or removing from a client's
  // Resources tab (or ending coaching) would leave "Shared with" stale. Read
  // it again, silently, each time the coach comes back. The first focus is
  // skipped: the mount refresh already covers it.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnce.current) {
        focusedOnce.current = true;
        return;
      }
      void refreshShares({ silent: true });
    }, [refreshShares]),
  );
  const reload = library.reload;
  const actions = useCoachResourceActions({ online, onLocalWrite: reload });
  const [filter, setFilter] = useState<ResourceFilter>("all");
  const [query, setQuery] = useState(initialQuery);
  // Worked out when shown, so they follow the language.
  const [notice, setNotice] = useState<{
    text: (t: Translate) => string;
  } | null>(null);
  const [sharing, setSharing] = useState<CoachResource | null>(null);
  const [shareQuery, setShareQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [shareError, setShareError] = useState<{
    text: (t: Translate) => string;
  } | null>(null);

  const all = useMemo(() => library.data ?? [], [library.data]);
  const rows = useMemo(
    () =>
      library.data === null
        ? null
        : all.filter(
            (r) =>
              (filter === "all" || r.kind === filter) && matchesQuery(r, query),
          ),
    [library.data, all, filter, query],
  );
  const counts = useMemo(
    () => ({
      all: all.length,
      file: all.filter((r) => r.kind === "file").length,
      link: all.filter((r) => r.kind === "link").length,
    }),
    [all],
  );
  const clients = useMemo(
    () =>
      (clientsQ.data ?? [])
        .filter((c) => c.status === "active")
        .map((c) => ({ id: c.id, name: c.name })),
    [clientsQ.data],
  );

  const shares = useMemo(
    () =>
      sharesQ.data === null
        ? null
        : new Map(sharesQ.data.map((s) => [s.resourceId, s.clientIds])),
    [sharesQ.data],
  );
  const names = useMemo(
    () => new Map((clientsQ.data ?? []).map((c) => [c.id, c.name])),
    [clientsQ.data],
  );
  const sharedWith = useCallback(
    (r: CoachResource) => {
      if (shares === null) return null;
      const ids = shares.get(r.id) ?? [];
      return {
        text: sharedWithLine(ids, (id) => names.get(id) ?? null),
        shared: ids.length > 0,
      };
    },
    [shares, names],
  );

  const flow = useNewResourceFlow({
    online,
    actions,
    onCreated: (resource) => {
      setFilter("all");
      setQuery("");
      setNotice({
        text: (t) =>
          t("coachTools:resources.addedToLibrary", { title: resource.title }),
      });
    },
  });

  const startSave = useCloseAfterSave(sharing !== null, () => setSharing(null));
  const share = useCallback(async () => {
    if (!sharing || picked.length === 0) return;
    const save = startSave();
    setBusy(true);
    setShareError(null);
    try {
      const result = await actions.assignMany(sharing, picked);
      if (!result.ok) {
        const names = clients
          .filter((c) =>
            "clientIds" in result.refusal
              ? result.refusal.clientIds.includes(c.id)
              : false,
          )
          .map((c) => c.name.split(/\s+/)[0]!);
        const { refusal } = result;
        setShareError({
          text: (t) =>
            refusal.kind === "resources_off"
              ? resourcesOffMessage(names.length === 1 ? names[0]! : null)
              : refusalMessage(refusal, t("coachTools:resources.thatClient")),
        });
        return;
      }
      const n = picked.length;
      setNotice({
        text: (t) =>
          t("coachTools:resources.sharedTitle", {
            title: sharing.title,
            count: n,
          }),
      });
      save.close();
      void refreshShares({ silent: true, waitForInFlight: true });
    } finally {
      setBusy(false);
    }
  }, [actions, sharing, picked, clients, refreshShares, startSave]);

  const onRow = useCallback(
    (resource: CoachResource) => {
      showPopUp(resource.title, undefined, [
        {
          text: t("coachTools:resources.shareWithClients"),
          onPress: () => {
            setPicked([]);
            setShareQuery("");
            setShareError(null);
            setSharing(resource);
          },
        },
        {
          text: t("delete"),
          style: "destructive",
          onPress: () => {
            showPopUp(
              t("coachTools:resources.deleteTitle", { title: resource.title }),
              t("coachTools:resources.deleteBody"),
              [
                { text: t("coachTools:common.keep"), style: "cancel" },
                {
                  text: t("delete"),
                  style: "destructive",
                  onPress: async () => {
                    if (!online) {
                      showPopUp(
                        t("coachTools:resources.offlineTitle"),
                        t("coachTools:resources.deleteOffline"),
                      );
                      return;
                    }
                    const result = await actions.archive(resource);
                    if (!result.ok) {
                      showPopUp(
                        t("coachTools:resources.couldntDelete"),
                        result.message,
                      );
                      return;
                    }
                    setNotice({
                      text: (t) =>
                        t("coachTools:resources.deletedTitle", {
                          title: resource.title,
                        }),
                    });
                    void refreshShares({ silent: true, waitForInFlight: true });
                  },
                },
              ],
            );
          },
        },
        { text: t("cancel"), style: "cancel" },
      ]);
    },
    [actions, online, refreshShares, t],
  );

  return (
    <>
      <ResourcesLibraryPresenter
        rows={rows}
        counts={counts}
        filter={filter}
        onFilter={setFilter}
        query={query}
        onQuery={setQuery}
        offline={!online}
        notice={notice?.text(t) ?? null}
        onDismissNotice={() => setNotice(null)}
        isRefreshing={library.isRefreshing}
        onRefresh={() => {
          void library.refresh();
          void refreshShares();
        }}
        onUpload={() => void flow.startUpload()}
        onLink={flow.startLink}
        onRow={onRow}
        sharedWith={sharedWith}
      />
      <ShareResourceSheetPresenter
        visible={sharing !== null}
        onClose={() => setSharing(null)}
        title={sharing?.title ?? ""}
        clients={clients}
        query={shareQuery}
        onQuery={setShareQuery}
        picked={picked}
        onToggle={(id) =>
          setPicked((s) =>
            s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
          )
        }
        busy={busy}
        error={shareError?.text(t) ?? null}
        onShare={() => void share()}
      />
      <LinkResourceSheetPresenter
        {...flow.linkSheet}
        hint={t("coachTools:resources.libraryHint")}
      />
      <NameResourceSheetPresenter
        {...flow.nameSheet}
        hint={t("coachTools:resources.libraryHint")}
      />
    </>
  );
}

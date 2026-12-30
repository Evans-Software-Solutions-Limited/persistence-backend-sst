import { type Translate, t } from "@persistence/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { refusedAssigns } from "@/application/commands/coachResources.command";
import type {
  AssignRefusal,
  ClientResource,
  CoachResource,
} from "@/domain/models/coachResources";
import {
  pickable,
  resourcesOffMessage,
} from "@/domain/services/coachResources.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import {
  useCoachClientResources,
  useCoachResourceActions,
  useCoachResourceLibrary,
} from "@/ui/hooks/useCoachResources";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { AddResourcesSheetPresenter } from "@/ui/presenters/coachResources/AddResourcesSheetPresenter";
import { ClientResourcesTabPresenter } from "@/ui/presenters/coachResources/ClientResourcesTabPresenter";
import {
  LinkResourceSheetPresenter,
  NameResourceSheetPresenter,
} from "@/ui/presenters/coachResources/ResourceFormSheets";
import { useNewResourceFlow } from "./useNewResourceFlow";
import { useT } from "@/ui/hooks/useT";
import { showPopUp } from "@/ui/components/foundation";

export function firstNameOf(name: string | null): string {
  return name?.trim().split(/\s+/)[0] || t("coachTools:resources.yourClient");
}

/** One line for a refused share. */
export function refusalMessage(
  refusal: AssignRefusal,
  clientFirst: string,
): string {
  switch (refusal.kind) {
    case "resources_off":
      return resourcesOffMessage(clientFirst);
    case "not_your_client":
      return t("coachTools:resources.notYourClient", { name: clientFirst });
    case "not_found":
      return t("coachTools:resources.deleted");
    case "offline":
      return t("coachTools:resources.offlineShare");
    case "other":
      return refusal.message;
  }
}

/**
 * C3.7b/c on iPhone — the client's Resources tab and the "Add resources"
 * sheet. Reads the SQLite cache first (works offline); a share or a link
 * made offline waits in the queue. Upload, Remove need a connection. A share
 * refused with 403 `resources_off` (C3.9 switch) says so at once, or, for a
 * queued one, as a note on the tab.
 */
export function ClientResourcesContainer(p: {
  clientId: string;
  clientName: string | null;
  /** Bumped by the page's pull-to-refresh. */
  refreshKey?: number;
}) {
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const online = useOnlineStatus();
  const { clientName } = p;
  // For text worked out while rendering. A notice works the name out itself,
  // because "your client" (no name yet) is translated too.
  const firstName = firstNameOf(clientName);
  const rows = useCoachClientResources(p.clientId);
  const library = useCoachResourceLibrary();
  const reloadRows = rows.reload;
  const reloadLibrary = library.reload;
  const actions = useCoachResourceActions({
    online,
    onLocalWrite: () => {
      reloadRows();
      reloadLibrary();
    },
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Worked out when shown, so they follow the language.
  const [sheetRefusal, setSheetRefusal] = useState<AssignRefusal | null>(null);
  const [notice, setNotice] = useState<{
    text: (t: Translate) => string;
  } | null>(null);

  const refreshRows = rows.refresh;
  const refreshLibrary = library.refresh;
  useEffect(() => {
    if (p.refreshKey) {
      void refreshRows();
      void refreshLibrary();
    }
  }, [p.refreshKey, refreshRows, refreshLibrary]);

  const assigned = useMemo(() => rows.data ?? [], [rows.data]);
  const candidates = useMemo(
    () => pickable(library.data ?? [], assigned, query),
    [library.data, assigned, query],
  );
  const refused =
    userId !== null &&
    rows.data !== null &&
    refusedAssigns(storage, userId, p.clientId).length > 0;

  const share = useCallback(
    async (resources: CoachResource[]): Promise<boolean> => {
      const result = await actions.assign(p.clientId, resources);
      if (!result.ok) {
        setSheetRefusal(result.refusal);
        return false;
      }
      if (!result.queued) void refreshRows({ silent: true });
      return true;
    },
    [actions, p.clientId, refreshRows],
  );

  const flow = useNewResourceFlow({
    online,
    actions,
    onCreated: (resource) => {
      void (async () => {
        if (await share([resource])) {
          setNotice({
            text: (t) =>
              t("coachTools:resources.addedFor", {
                title: resource.title,
                name: firstNameOf(clientName),
              }),
          });
        } else {
          setOpen(true);
        }
      })();
    },
  });

  const startSave = useCloseAfterSave(open, () => setOpen(false));
  const addSelected = useCallback(async () => {
    const picked = (library.data ?? []).filter((r) => selected.includes(r.id));
    if (picked.length === 0) return;
    const save = startSave();
    setBusy(true);
    setSheetRefusal(null);
    try {
      if (await share(picked)) {
        if (save.isOpen()) setSelected([]);
        save.close();
        setNotice({
          text: (t) =>
            t("coachTools:resources.sharedNumber", {
              count: picked.length,
              name: firstNameOf(clientName),
            }),
        });
      }
    } finally {
      setBusy(false);
    }
  }, [library.data, selected, share, clientName, startSave]);

  const onRow = useCallback(
    (row: ClientResource) => {
      showPopUp(
        t("coachTools:resources.removeTitle", { title: row.resource.title }),
        t("coachTools:resources.removeBody", { name: firstName }),
        [
          { text: t("coachTools:common.keep"), style: "cancel" },
          {
            text: t("coachTools:common.remove"),
            style: "destructive",
            onPress: async () => {
              if (!online) {
                showPopUp(
                  t("coachTools:resources.offlineTitle"),
                  t("coachTools:resources.removeOffline"),
                );
                return;
              }
              const result = await actions.remove(p.clientId, row);
              if (!result.ok) {
                showPopUp(
                  t("coachTools:resources.couldntRemove"),
                  result.message,
                );
                return;
              }
              setNotice({
                text: (t) =>
                  t("coachTools:resources.removed", {
                    title: row.resource.title,
                    name: firstNameOf(clientName),
                  }),
              });
            },
          },
        ],
      );
    },
    [actions, clientName, firstName, online, p.clientId, t],
  );

  const hint = t("coachTools:resources.addHint", { name: firstName });

  return (
    <>
      <ClientResourcesTabPresenter
        firstName={firstName}
        rows={rows.data}
        offline={!online}
        refused={refused}
        notice={notice?.text(t) ?? null}
        onAdd={() => {
          setSheetRefusal(null);
          setQuery("");
          setOpen(true);
        }}
        onRow={onRow}
        onDismissRefused={() => actions.dismissRefused(p.clientId)}
        onDismissNotice={() => setNotice(null)}
      />
      <AddResourcesSheetPresenter
        visible={open}
        onClose={() => setOpen(false)}
        firstName={firstName}
        candidates={candidates}
        libraryCount={library.data?.length ?? 0}
        query={query}
        onQuery={setQuery}
        selected={selected}
        onToggle={(id) =>
          setSelected((s) =>
            s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
          )
        }
        busy={busy || flow.busy}
        offline={!online}
        error={sheetRefusal && refusalMessage(sheetRefusal, firstName)}
        onUpload={() => {
          setOpen(false);
          void flow.startUpload();
        }}
        onLink={() => {
          setOpen(false);
          flow.startLink();
        }}
        onAdd={() => void addSelected()}
      />
      <LinkResourceSheetPresenter {...flow.linkSheet} hint={hint} />
      <NameResourceSheetPresenter {...flow.nameSheet} hint={hint} />
    </>
  );
}

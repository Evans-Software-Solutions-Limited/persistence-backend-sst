import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import type { CoachResource } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
  useRoster,
} from "../hooks/coachQueries";
import { clockTime } from "../lib/people";
import {
  countByKind,
  filterLibrary,
  resourceError,
  type LinkFormValues,
  type ResourceFilter,
  type UploadFormValues,
} from "../lib/resources";
import { LoadError, Loading } from "../ui/parts";
import { ReplaceResourceDialog } from "./ReplaceResourceDialog";
import { LinkDialog, UploadDialog } from "./ResourceForms";
import { ResourcesLibrary, ShareDialog } from "./ResourcesLibrary";
import { useNewResource } from "./useNewResource";

/**
 * Library → Resources (C5b) on the web: the coach's files and links, adding
 * new ones, sharing one with several clients at once, and deleting (which
 * removes it from every client). PER-155: the Shared with column reads
 * `GET /trainers/me/resources/shared-with`, names from the roster. Sharing with a client who has Resources
 * switched off answers 403 `resources_off`, and nothing is shared.
 */
export function ResourcesLibraryContainer() {
  const t = useT();
  const api = useCoachApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const roster = useRoster();
  const libraryQ = useQuery({
    queryKey: coachKeys.resources,
    queryFn: () => api.resources(),
    networkMode: COACH_NETWORK_MODE,
  });
  // PER-155: who has each resource now (the Shared with column).
  const sharesQ = useQuery({
    queryKey: coachKeys.resourceShares,
    queryFn: () => api.resourceShares(),
    networkMode: COACH_NETWORK_MODE,
  });
  const { addLink, upload } = useNewResource();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ResourceFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<
    "upload" | "link" | "share" | "replace" | null
  >(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareQuery, setShareQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [shareError, setShareError] = useState<string | null>(null);
  // Replace: the resource the dialog was opened for, by id.
  const [replaceId, setReplaceId] = useState<string | null>(null);
  // Replace file: the media each upload key made, by key.
  const uploadedMedia = useRef(new Map<string, string>());

  const library = useMemo(() => libraryQ.data ?? [], [libraryQ.data]);
  const rows = useMemo(
    () => filterLibrary(library, query, filter),
    [library, query, filter],
  );
  const selected = library.find((r) => r.id === selectedId) ?? rows[0] ?? null;
  // The Replace dialog's resource: pinned, found in the whole library (not
  // the filtered rows), and never a fallback to another resource.
  const replaceTarget = replaceId
    ? (library.find((r) => r.id === replaceId) ?? null)
    : null;
  const clients = useMemo(
    () => (roster.data?.data ?? []).filter((c) => c.status === "active"),
    [roster.data],
  );
  const shares = useMemo(
    () =>
      sharesQ.data
        ? Object.fromEntries(
            sharesQ.data.map((s) => [s.resourceId, s.clientIds] as const),
          )
        : null,
    [sharesQ.data],
  );
  // PER-211: who opened each one; null when the API doesn't say (pre-PER-211).
  const opened = useMemo(() => {
    if (!sharesQ.data) return null;
    const out: Record<string, readonly string[]> = {};
    for (const s of sharesQ.data) {
      if (!s.openedClientIds) return null;
      out[s.resourceId] = s.openedClientIds;
    }
    return out;
  }, [sharesQ.data]);
  const names = useMemo(
    () => new Map((roster.data?.data ?? []).map((c) => [c.id, c.name])),
    [roster.data],
  );

  function added(resource: CoachResource) {
    setDialog(null);
    setSelectedId(resource.id);
    setFilter("all");
    setQuery("");
    setError(null);
    setNotice(t("webCoachTools:resources.added", { title: resource.title }));
  }

  async function share() {
    if (!selected || picked.length === 0) return;
    setBusy(true);
    setShareError(null);
    try {
      await api.assignResources([selected.id], picked, newIdempotencyKey());
      for (const id of picked) {
        void queryClient.invalidateQueries({
          queryKey: coachKeys.clientResources(id),
        });
      }
      void queryClient.invalidateQueries({
        queryKey: coachKeys.resourceShares,
      });
      const n = picked.length;
      setNotice(
        t("webCoachTools:resources.sharedToClients", {
          count: n,
          title: selected.title,
        }),
      );
      setDialog(null);
      setPicked([]);
    } catch (e) {
      const names = clientNames(e);
      setShareError(
        resourceError(
          e,
          names.length === 1 ? names[0]! : null,
          t("webCoachTools:resources.shareFailed"),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  /** The first names of the clients a 403 names (`clientIds`). */
  function clientNames(e: unknown): string[] {
    const ids = (e as { body?: { clientIds?: unknown } } | null)?.body
      ?.clientIds;
    if (!Array.isArray(ids)) return [];
    return clients
      .filter((c) => ids.includes(c.id))
      .map((c) => c.name.split(/\s+/)[0]!);
  }

  /** The saved resource replaces the old one in the cached library. */
  function replaced(resource: CoachResource) {
    queryClient.setQueryData<CoachResource[]>(coachKeys.resources, (old) =>
      old?.map((r) => (r.id === resource.id ? resource : r)),
    );
    // Clients' tabs show the resource's file and name.
    void queryClient.invalidateQueries({
      queryKey: ["coach", "client-resources"],
    });
    setDialog(null);
    setError(null);
    setNotice(t("webCoachTools:resources.replaced", { title: resource.title }));
  }

  /**
   * Save a replacement. On a 409 the server sends the resource as it is now:
   * cache it, so the dialog's next try sends the current revision (Inspector
   * Brad, #651), then rethrow for the dialog's banner. A 404 means it was
   * deleted elsewhere: drop it and close.
   */
  async function saveReplacement(
    target: CoachResource,
    patch: { title: string; url?: string; mediaId?: string },
  ) {
    try {
      replaced(
        await api.updateResource(target.id, {
          ...patch,
          expectedRevision: target.revision,
        }),
      );
    } catch (e) {
      if (isCoachApiError(e) && e.code === "resource_not_found") {
        // Deleted elsewhere (404): drop it from the library and close,
        // rather than replace anything else (#651).
        queryClient.setQueryData<CoachResource[]>(coachKeys.resources, (old) =>
          old?.filter((r) => r.id !== target.id),
        );
        setDialog(null);
        // An earlier "Replaced …" notice would contradict this (#651).
        setNotice(null);
        setError(
          t("webCoachTools:resources.deletedElsewhere", {
            title: target.title,
          }),
        );
        return;
      }
      if (isCoachApiError(e) && e.code === "revision_conflict") {
        // The server sends the resource as it is now (`current`).
        const current = e.body!.current as CoachResource;
        queryClient.setQueryData<CoachResource[]>(coachKeys.resources, (old) =>
          old?.map((r) => (r.id === current.id ? current : r)),
        );
      }
      throw e;
    }
  }

  async function replaceFile(
    target: CoachResource,
    values: UploadFormValues,
    uploadKey: string,
  ) {
    const file = values.file!;
    // One upload per chosen file: a retry after the PATCH failed reuses it
    // instead of uploading again (Inspector Brad, #651).
    let mediaId = uploadedMedia.current.get(uploadKey);
    if (!mediaId) {
      const media = await api.createResourceUpload(
        file.type,
        file.size,
        uploadKey,
      );
      if (media.upload) await api.putUpload(media.upload, file);
      mediaId = media.mediaId;
      uploadedMedia.current.set(uploadKey, mediaId);
    }
    await saveReplacement(target, { title: values.title.trim(), mediaId });
  }

  async function replaceLink(target: CoachResource, values: LinkFormValues) {
    await saveReplacement(target, {
      title: values.title.trim(),
      url: values.url.trim(),
    });
  }

  async function remove() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.archiveResource(selected.id);
      queryClient.setQueryData<CoachResource[]>(coachKeys.resources, (old) =>
        old?.filter((r) => r.id !== selected.id),
      );
      // Every client who had it loses it (Brad, 26 Nov).
      void queryClient.invalidateQueries({
        queryKey: ["coach", "client-resources"],
      });
      void queryClient.invalidateQueries({
        queryKey: coachKeys.resourceShares,
      });
      setNotice(
        t("webCoachTools:resources.deleted", { title: selected.title }),
      );
      setSelectedId(null);
    } catch (e) {
      setError(
        resourceError(e, null, t("webCoachTools:resources.deleteFailed")),
      );
    } finally {
      setConfirmDelete(false);
      setBusy(false);
    }
  }

  if (libraryQ.isPending) return <Loading />;
  if (!libraryQ.data) {
    return (
      <LoadError
        message={
          online
            ? t("webCoachTools:resources.loadFailed")
            : t("webCoachTools:resources.loadOffline")
        }
        onRetry={() => libraryQ.refetch()}
      />
    );
  }

  return (
    <>
      <ResourcesLibrary
        rows={rows}
        counts={countByKind(library)}
        filter={filter}
        query={query}
        selected={selected}
        busy={busy}
        offlineAsOf={online ? null : clockTime(libraryQ.dataUpdatedAt)}
        offline={!online}
        notice={notice}
        error={error}
        confirmDelete={confirmDelete}
        shares={shares}
        nameOf={(id) => names.get(id) ?? null}
        onQuery={setQuery}
        onFilter={setFilter}
        onSelect={setSelectedId}
        onAddLink={() => setDialog("link")}
        onUpload={() => setDialog("upload")}
        onShare={() => {
          setPicked([]);
          setShareQuery("");
          setShareError(null);
          setDialog("share");
        }}
        onAskDelete={() => setConfirmDelete(true)}
        onCancelDelete={() => setConfirmDelete(false)}
        onConfirmDelete={() => void remove()}
        opened={opened}
        onReplace={() => {
          // Pin the resource by id: a refresh (say, after a 409) can change
          // the filtered rows, and the dialog must never retarget (#651).
          setSelectedId(selected!.id);
          setReplaceId(selected!.id);
          setDialog("replace");
        }}
      />
      {dialog === "replace" && replaceTarget && (
        <ReplaceResourceDialog
          resource={replaceTarget}
          offline={!online}
          onReplaceFile={(values, uploadKey) =>
            replaceFile(replaceTarget, values, uploadKey)
          }
          onReplaceLink={(values) => replaceLink(replaceTarget, values)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "link" && (
        <LinkDialog
          onClose={() => setDialog(null)}
          onSave={async (values, keys) => added(await addLink(values, keys))}
        />
      )}
      {dialog === "upload" && (
        <UploadDialog
          offline={!online}
          onClose={() => setDialog(null)}
          onSave={async (values, keys) => added(await upload(values, keys))}
        />
      )}
      {dialog === "share" && selected && (
        <ShareDialog
          title={selected.title}
          clients={clients}
          query={shareQuery}
          picked={picked}
          busy={busy}
          error={shareError}
          onQuery={setShareQuery}
          onToggle={(id) =>
            setPicked((s) =>
              s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
            )
          }
          onShare={() => void share()}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

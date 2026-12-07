import type { CoachResource, RosterClient } from "../api/types";
import { LibraryTabs } from "../forms/FormsLibrary";
import "../library/library.css";
import {
  hostOf,
  resourceMeta,
  sharedWithFull,
  sharedWithLabel,
  typeLabel,
  type ResourceFilter,
} from "../lib/resources";
import { initials } from "../lib/people";
import {
  IconCheck,
  IconLink,
  IconSearch,
  IconTrash,
  IconUpload,
  IconX,
} from "../ui/icons";
import { Avatar, Dialog, Notice, OfflineBanner } from "../ui/parts";
import { ResourceIcon } from "./ClientResourcesTab";

const FILTERS: { key: ResourceFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "file", label: "Files" },
  { key: "link", label: "Links" },
];

/**
 * Library → Resources (C5b): search, All · Files · Links, the list with who
 * each resource is shared with (PER-155) and how many of them opened it
 * (PER-211), and the selected resource beside it: a preview tile, Opened and
 * Not opened, Share (bulk, to any clients) and Replace file. Delete (removes
 * it from every client, Brad 26 Nov) stays as a quiet link under them.
 */
export interface ResourcesLibraryProps {
  rows: CoachResource[];
  counts: Record<ResourceFilter, number>;
  filter: ResourceFilter;
  query: string;
  selected: CoachResource | null;
  busy: boolean;
  offlineAsOf: string | null;
  offline: boolean;
  notice: string | null;
  error: string | null;
  confirmDelete: boolean;
  /**
   * PER-155: the clients who have each resource now, by resource id (absent
   * = nobody). Null while it loads or when it couldn't load.
   */
  shares: Record<string, readonly string[]> | null;
  /** A client's name from the roster, for the Shared with column. */
  nameOf: (clientId: string) => string | null;
  onQuery: (q: string) => void;
  onFilter: (f: ResourceFilter) => void;
  onSelect: (id: string) => void;
  onAddLink: () => void;
  onUpload: () => void;
  onShare: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  /**
   * PER-211: which clients opened each resource, by resource id. Null while
   * it loads, or from an API that doesn't say.
   */
  opened?: Record<string, readonly string[]> | null;
  /** PER-211 C5b "Replace file" (a link: Replace link). */
  onReplace?: () => void;
}

export function ResourcesLibrary(p: ResourcesLibraryProps) {
  return (
    <>
      <LibraryTabs current="resources" />
      <header
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: 1, minWidth: 200 }}>
          <p className="eb" style={{ margin: 0 }}>
            Library
          </p>
          <h1 className="h1">Resources</h1>
        </div>
        <label
          className="search-field"
          style={{ width: 280, maxWidth: "100%" }}
        >
          <IconSearch size={16} />
          <span className="sr-only">Search resources</span>
          <input
            type="search"
            className="fld"
            placeholder="Search resources"
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
          />
        </label>
        <button type="button" className="btn ghost sm" onClick={p.onAddLink}>
          <IconLink size={16} />
          Add link
        </button>
        <button type="button" className="btn v sm" onClick={p.onUpload}>
          <IconUpload size={16} />
          Upload
        </button>
      </header>
      {p.offlineAsOf !== null && (
        <OfflineBanner subject="your resources" asOf={p.offlineAsOf} />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="chips" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`chip${p.filter === f.key ? " on" : ""}`}
            aria-pressed={p.filter === f.key}
            onClick={() => p.onFilter(f.key)}
          >
            {f.label} <b className="mono">{p.counts[f.key]}</b>
          </button>
        ))}
      </div>
      <div className="resources-lib">
        <div style={{ minWidth: 0 }}>
          <div className="res-head" aria-hidden="true">
            <span />
            <span className="eb">Name</span>
            <span className="eb">Type</span>
            <span className="eb">Shared with</span>
            <span className="eb">Opens</span>
          </div>
          {p.rows.length === 0 && (
            <p className="hint">
              {p.counts.all === 0
                ? "No resources yet. Upload a PDF or image, or add a link, then share it with your clients."
                : "Nothing matches."}
            </p>
          )}
          {p.rows.map((r) => (
            <button
              key={r.id}
              type="button"
              className="res-row"
              aria-current={p.selected?.id === r.id ? "true" : undefined}
              onClick={() => p.onSelect(r.id)}
            >
              <ResourceIcon resource={r} />
              <b>{r.title}</b>
              <span>{resourceMeta(r)}</span>
              <SharedWithCell ids={idsOf(p, r.id)} nameOf={p.nameOf} />
              <span className="res-opens">
                {opensLabel(idsOf(p, r.id), openedOf(p, r.id))}
              </span>
            </button>
          ))}
        </div>
        {p.selected ? (
          <Detail {...p} selected={p.selected} />
        ) : (
          <p className="sub">Pick a resource to share it or see its details.</p>
        )}
      </div>
      {p.confirmDelete && p.selected && (
        <Dialog
          title={`Delete ${p.selected.title}?`}
          onClose={p.onCancelDelete}
        >
          <p className="sub">
            It's removed from your Library and from every client who has it.
          </p>
          <div
            style={{
              display: "flex",
              gap: 8,
              justifyContent: "flex-end",
              marginTop: 16,
            }}
          >
            <button
              type="button"
              className="btn sm ghost"
              onClick={p.onCancelDelete}
            >
              Keep
            </button>
            <button
              type="button"
              className="btn dang sm"
              disabled={p.busy}
              onClick={p.onConfirmDelete}
            >
              Delete
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** C5b side panel: preview tile, title, Shared with, Opened, Not opened. */
function Detail(p: ResourcesLibraryProps & { selected: CoachResource }) {
  const r = p.selected;
  const ids = idsOf(p, r.id);
  const opened = openedOf(p, r.id);
  const notOpened =
    ids && opened ? ids.filter((id) => !opened.includes(id)) : [];
  return (
    <section aria-label={r.title} className="sec-block res-detail">
      <span
        className="res-tile"
        role="img"
        aria-label={`${typeLabel(r)} preview`}
      >
        {resourceMeta(r)}
      </span>
      <h2 className="h2" style={{ fontSize: 19, margin: "16px 0 8px" }}>
        {r.title}
      </h2>
      {r.url && (
        <div className="kv">
          <span>Link</span>
          <a href={r.url} target="_blank" rel="noreferrer">
            {hostOf(r.url)}
          </a>
        </div>
      )}
      <div className="kv">
        <span>Shared with</span>
        <b>{ids === null ? "—" : sharedWithFull(ids, p.nameOf)}</b>
      </div>
      {ids !== null && ids.length > 0 && opened !== null && (
        <div className="kv">
          <span>Opened</span>
          <b className="mono">
            {opened.length} of{" "}
            {ids.length === 1 ? "1 client" : `${ids.length} clients`}
          </b>
        </div>
      )}
      {notOpened.length > 0 && (
        <div className="kv">
          <span>Not opened</span>
          <b className="res-warn">{sharedWithFull(notOpened, p.nameOf)}</b>
        </div>
      )}
      <div className="lib-half" style={{ marginTop: 16 }}>
        <button
          type="button"
          className="btn v sm"
          disabled={p.busy}
          onClick={p.onShare}
        >
          Share
        </button>
        {p.onReplace && (
          <button
            type="button"
            className="btn sm ghost"
            disabled={p.busy}
            onClick={p.onReplace}
          >
            {r.kind === "link" ? "Replace link" : "Replace file"}
          </button>
        )}
      </div>
      <button
        type="button"
        className="lk quiet"
        disabled={p.busy}
        onClick={p.onAskDelete}
        style={{ marginTop: 4 }}
      >
        <IconTrash size={14} />
        Delete from Library
      </button>
      {p.offline && (
        <span className="hint" style={{ display: "block", marginTop: 8 }}>
          Sharing, replacing and deleting need a connection.
        </span>
      )}
    </section>
  );
}

/** Null while the shares load; otherwise this resource's client ids. */
function idsOf(
  p: Pick<ResourcesLibraryProps, "shares">,
  resourceId: string,
): readonly string[] | null {
  return p.shares === null ? null : (p.shares[resourceId] ?? []);
}

/**
 * C5b Opens column: "4 of 5" clients have opened it. The API stamps each
 * client's first open only, so it counts clients, not opens. "—" while it
 * loads, when nobody has it, or when the API doesn't say.
 */
function opensLabel(
  ids: readonly string[] | null,
  opened: readonly string[] | null,
): string {
  if (ids === null || opened === null || ids.length === 0) return "—";
  return `${opened.length} of ${ids.length}`;
}

/** PER-211: who opened it; null while loading or when the API doesn't say. */
function openedOf(
  p: Pick<ResourcesLibraryProps, "shares" | "opened">,
  resourceId: string,
): readonly string[] | null {
  if (p.shares === null || !p.opened) return null;
  return p.opened[resourceId] ?? [];
}

/** C5b "Shared with" cell: names, then "+N" (PER-155). */
function SharedWithCell({
  ids,
  nameOf,
}: {
  ids: readonly string[] | null;
  nameOf: (clientId: string) => string | null;
}) {
  if (ids === null) return <span className="shared-with">—</span>;
  return (
    <span
      className={`shared-with${ids.length === 0 ? " none" : ""}`}
      title={ids.length > 1 ? sharedWithFull(ids, nameOf) : undefined}
    >
      {sharedWithLabel(ids, nameOf)}
    </span>
  );
}

/** Share one resource with several clients at once (C5b bulk sharing). */
export function ShareDialog({
  title,
  clients,
  query,
  picked,
  busy,
  error,
  onQuery,
  onToggle,
  onShare,
  onClose,
}: {
  title: string;
  clients: RosterClient[];
  query: string;
  picked: string[];
  busy: boolean;
  error: string | null;
  onQuery: (q: string) => void;
  onToggle: (clientId: string) => void;
  onShare: () => void;
  onClose: () => void;
}) {
  const shown = clients.filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const n = picked.length;
  return (
    <Dialog title={`Share ${title}`} onClose={onClose}>
      <button
        type="button"
        className="ibtn"
        aria-label="Close"
        onClick={onClose}
        style={{ position: "absolute", top: 16, right: 16 }}
      >
        <IconX size={16} />
      </button>
      {error && <Notice tone="error">{error}</Notice>}
      <label className="search-field" style={{ margin: "12px 0 4px" }}>
        <IconSearch size={16} />
        <span className="sr-only">Search clients</span>
        <input
          type="search"
          className="fld"
          placeholder="Search clients"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      {clients.length === 0 && (
        <p className="hint">You have no active clients to share with yet.</p>
      )}
      {shown.map((c) => (
        <label key={c.id} className="row" style={{ cursor: "pointer" }}>
          <Avatar initials={c.initials || initials(c.name)} seed={c.id} />
          <span className="tx">
            <span className="n">{c.name}</span>
          </span>
          <input
            type="checkbox"
            className="pick"
            checked={picked.includes(c.id)}
            disabled={busy}
            onChange={() => onToggle(c.id)}
          />
        </label>
      ))}
      <div
        style={{
          display: "flex",
          gap: 8,
          justifyContent: "flex-end",
          marginTop: 16,
        }}
      >
        <button type="button" className="btn sm ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={n === 0 || busy}
          onClick={onShare}
        >
          {busy ? (
            "Sharing…"
          ) : n === 0 ? (
            "Share"
          ) : (
            <>
              <IconCheck size={16} />
              {`Share with ${n === 1 ? "1 client" : `${n} clients`}`}
            </>
          )}
        </button>
      </div>
    </Dialog>
  );
}

import { t } from "@persistence/i18n";
import { useT } from "@/lib/useT";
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

const FILTERS = [
  { key: "all", textKey: "webCoachTools:resources.all" },
  { key: "file", textKey: "webCoachTools:resources.files" },
  { key: "link", textKey: "webCoachTools:resources.links" },
] as const;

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
  const t = useT();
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
            {t("webCoachTools:resources.library")}
          </p>
          <h1 className="h1">{t("webCoachTools:say.resources")}</h1>
        </div>
        <label
          className="search-field"
          style={{ width: 280, maxWidth: "100%" }}
        >
          <IconSearch size={16} />
          <span className="sr-only">{t("webCoachTools:resources.search")}</span>
          <input
            type="search"
            className="fld"
            placeholder={t("webCoachTools:resources.search")}
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
          />
        </label>
        <button type="button" className="btn ghost sm" onClick={p.onAddLink}>
          <IconLink size={16} />
          {t("webCoachTools:resources.addLink")}
        </button>
        <button type="button" className="btn v sm" onClick={p.onUpload}>
          <IconUpload size={16} />
          {t("webCoachTools:resources.upload")}
        </button>
      </header>
      {p.offlineAsOf !== null && (
        <OfflineBanner
          subject={t("webCoachTools:resources.offlineSubject")}
          asOf={p.offlineAsOf}
        />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div
        className="chips"
        role="group"
        aria-label={t("webCoachTools:resources.show")}
      >
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`chip${p.filter === f.key ? " on" : ""}`}
            aria-pressed={p.filter === f.key}
            onClick={() => p.onFilter(f.key)}
          >
            {t(f.textKey)} <b className="mono">{p.counts[f.key]}</b>
          </button>
        ))}
      </div>
      <div className="resources-lib">
        <div style={{ minWidth: 0 }}>
          <div className="res-head" aria-hidden="true">
            <span />
            <span className="eb">{t("webCoachTools:resources.name")}</span>
            <span className="eb">{t("webCoachTools:resources.type")}</span>
            <span className="eb">
              {t("webCoachTools:resources.sharedWith")}
            </span>
            <span className="eb">{t("webCoachTools:resources.opens")}</span>
          </div>
          {p.rows.length === 0 && (
            <p className="hint">
              {p.counts.all === 0
                ? t("webCoachTools:resources.empty")
                : t("webCoachTools:resources.noMatch")}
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
          <p className="sub">{t("webCoachTools:resources.pickOne")}</p>
        )}
      </div>
      {p.confirmDelete && p.selected && (
        <Dialog
          title={t("webCoachTools:resources.deleteTitle", {
            title: p.selected.title,
          })}
          onClose={p.onCancelDelete}
        >
          <p className="sub">{t("webCoachTools:resources.deleteBody")}</p>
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
              {t("webCoachTools:resources.keep")}
            </button>
            <button
              type="button"
              className="btn dang sm"
              disabled={p.busy}
              onClick={p.onConfirmDelete}
            >
              {t("common:delete")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** C5b side panel: preview tile, title, Shared with, Opened, Not opened. */
function Detail(p: ResourcesLibraryProps & { selected: CoachResource }) {
  const t = useT();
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
        aria-label={t("webCoachTools:resources.preview", {
          type: typeLabel(r),
        })}
      >
        {resourceMeta(r)}
      </span>
      <h2 className="h2" style={{ fontSize: 19, margin: "16px 0 8px" }}>
        {r.title}
      </h2>
      {r.url && (
        <div className="kv">
          <span>{t("webCoachTools:resources.link")}</span>
          <a href={r.url} target="_blank" rel="noreferrer">
            {hostOf(r.url)}
          </a>
        </div>
      )}
      <div className="kv">
        <span>{t("webCoachTools:resources.sharedWith")}</span>
        <b>{ids === null ? "—" : sharedWithFull(ids, p.nameOf)}</b>
      </div>
      {ids !== null && ids.length > 0 && opened !== null && (
        <div className="kv">
          <span>{t("webCoachTools:resources.opened")}</span>
          <b className="mono">
            {t("webCoachTools:resources.openedOf", {
              opened: opened.length,
              count: ids.length,
            })}
          </b>
        </div>
      )}
      {notOpened.length > 0 && (
        <div className="kv">
          <span>{t("webCoachTools:resources.notOpened")}</span>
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
          {t("webCoachTools:resources.share")}
        </button>
        {p.onReplace && (
          <button
            type="button"
            className="btn sm ghost"
            disabled={p.busy}
            onClick={p.onReplace}
          >
            {r.kind === "link"
              ? t("webCoachTools:resources.replaceLink")
              : t("webCoachTools:resources.replaceFile")}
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
        {t("webCoachTools:resources.deleteFromLibrary")}
      </button>
      {p.offline && (
        <span className="hint" style={{ display: "block", marginTop: 8 }}>
          {t("webCoachTools:resources.needConnection")}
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
  return t("webCoachTools:resources.openedRatio", {
    opened: opened.length,
    total: ids.length,
  });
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
  const t = useT();
  const shown = clients.filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const n = picked.length;
  return (
    <Dialog
      title={t("webCoachTools:resources.shareTitle", { title })}
      onClose={onClose}
    >
      <button
        type="button"
        className="ibtn"
        aria-label={t("common:close")}
        onClick={onClose}
        style={{ position: "absolute", top: 16, right: 16 }}
      >
        <IconX size={16} />
      </button>
      {error && <Notice tone="error">{error}</Notice>}
      <label className="search-field" style={{ margin: "12px 0 4px" }}>
        <IconSearch size={16} />
        <span className="sr-only">
          {t("webCoachTools:resources.searchClients")}
        </span>
        <input
          type="search"
          className="fld"
          placeholder={t("webCoachTools:resources.searchClients")}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      {clients.length === 0 && (
        <p className="hint">{t("webCoachTools:resources.noClients")}</p>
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
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={n === 0 || busy}
          onClick={onShare}
        >
          {busy ? (
            t("webCoachTools:resources.sharing")
          ) : n === 0 ? (
            t("webCoachTools:resources.share")
          ) : (
            <>
              <IconCheck size={16} />
              {t("webCoachTools:resources.shareWithCount", { count: n })}
            </>
          )}
        </button>
      </div>
    </Dialog>
  );
}

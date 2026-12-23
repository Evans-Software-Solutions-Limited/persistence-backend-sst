import { useRef } from "react";
import { useT } from "@/lib/useT";
import type { ClientResource, CoachResource } from "../api/types";
import { openedLabel, resourceMeta, sharedLine } from "../lib/resources";
import {
  IconCheck,
  IconChevron,
  IconForm,
  IconImage,
  IconLink,
  IconPlus,
  IconSearch,
  IconUpload,
} from "../ui/icons";
import { Dialog, Notice, OfflineBanner } from "../ui/parts";

/** The row icon for a resource: link, image or document. */
export function ResourceIcon({
  resource,
}: {
  resource: Pick<CoachResource, "kind" | "mime">;
}) {
  if (resource.kind === "link") return <IconLink size={20} />;
  if (resource.mime?.startsWith("image/")) return <IconImage size={20} />;
  return <IconForm size={20} />;
}

/**
 * Client → Resources (C3.7a): what the client has, with opened / not opened,
 * and "Add resources for {name}" beside it: search the library, tick several,
 * Upload new or Link, then "Add N for {name}".
 */
export interface ClientResourcesTabProps {
  clientFirst: string;
  assigned: ClientResource[];
  /** Library resources the client doesn't have yet, after the search. */
  candidates: CoachResource[];
  libraryCount: number;
  query: string;
  selected: string[];
  /** C3.9: Resources switched off for this client (PER-150). */
  resourcesOff: boolean;
  busy: boolean;
  offlineAsOf: string | null;
  offline: boolean;
  notice: string | null;
  error: string | null;
  confirmRemove: ClientResource | null;
  onQuery: (q: string) => void;
  onToggle: (resourceId: string) => void;
  onAdd: () => void;
  onUpload: () => void;
  onLink: () => void;
  onAskRemove: (cr: ClientResource) => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
}

export function ClientResourcesTab(p: ClientResourcesTabProps) {
  const t = useT();
  const search = useRef<HTMLInputElement>(null);
  const n = p.selected.length;
  return (
    <>
      {p.offlineAsOf !== null && (
        <OfflineBanner
          subject={t("webCoachTools:clientResources.offlineSubject", {
            name: p.clientFirst,
          })}
          asOf={p.offlineAsOf}
        />
      )}
      {p.resourcesOff && (
        <Notice tone="info">
          {t("webCoachTools:clientResources.off", { name: p.clientFirst })}
        </Notice>
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="resources-grid">
        <section
          aria-label={t("webCoachTools:clientResources.sectionLabel", {
            name: p.clientFirst,
          })}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span className="eb" style={{ flex: 1 }}>
              {t("webCoachTools:clientResources.has", {
                name: p.clientFirst,
                number: p.assigned.length,
              })}
            </span>
            <button
              type="button"
              className="btn v sm"
              onClick={() => search.current?.focus()}
            >
              <IconPlus size={16} />
              {t("webCoachTools:clientResources.addResources")}
            </button>
          </div>
          {p.assigned.length === 0 && (
            <p className="hint">
              {t("webCoachTools:clientResources.nothingShared", {
                name: p.clientFirst,
              })}
            </p>
          )}
          {/* C3.7a: a neutral "Opened", an amber "Not opened" and a chevron;
              the row opens the item, where the coach can remove it. */}
          {p.assigned.map((cr) => (
            <button
              key={cr.assignmentId}
              type="button"
              className="row"
              disabled={p.busy}
              onClick={() => p.onAskRemove(cr)}
            >
              <ResourceIcon resource={cr.resource} />
              <span className="tx">
                <span className="n">{cr.resource.title}</span>
                <span className="s">{sharedLine(cr)}</span>
              </span>
              <span
                className={`pl ${cr.openedAt ? "res-opened" : "warn"}`}
                style={{ flex: "none" }}
              >
                {openedLabel(cr)}
              </span>
              <IconChevron size={16} />
            </button>
          ))}
        </section>

        <section
          aria-label={t("webCoachTools:clientResources.addFor", {
            name: p.clientFirst,
          })}
          className="sec-block"
        >
          <p className="eb" style={{ margin: "0 0 10px" }}>
            {t("webCoachTools:clientResources.addFor", {
              name: p.clientFirst,
            })}
          </p>
          <label className="search-field">
            <IconSearch size={16} />
            <span className="sr-only">
              {t("webCoachTools:clientResources.searchLabel")}
            </span>
            <input
              ref={search}
              type="search"
              className="fld"
              placeholder={t("webCoachTools:clientResources.searchCount", {
                count: p.libraryCount,
              })}
              value={p.query}
              onChange={(e) => p.onQuery(e.target.value)}
            />
          </label>
          {p.candidates.length === 0 && (
            <p className="hint">
              {p.libraryCount === 0
                ? t("webCoachTools:clientResources.libraryEmpty")
                : p.query.trim()
                  ? t("webCoachTools:clientResources.noMatch")
                  : t("webCoachTools:clientResources.hasEverything", {
                      name: p.clientFirst,
                    })}
            </p>
          )}
          {p.candidates.map((r) => {
            const on = p.selected.includes(r.id);
            return (
              <label key={r.id} className="row" style={{ cursor: "pointer" }}>
                <ResourceIcon resource={r} />
                <span className="tx">
                  <span className="n">{r.title}</span>
                  <span className="s">{resourceMeta(r)}</span>
                </span>
                <span className="pick-wrap">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={p.busy}
                    onChange={() => p.onToggle(r.id)}
                  />
                  <span className="pick-box" aria-hidden="true">
                    <IconCheck size={16} />
                  </span>
                </span>
              </label>
            );
          })}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onUpload}
              disabled={p.busy}
            >
              <IconUpload size={16} />
              {t("webCoachTools:clientResources.uploadNew")}
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onLink}
              disabled={p.busy}
            >
              <IconLink size={16} />
              {t("webCoachTools:clientResources.link")}
            </button>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              className="btn v sm"
              disabled={n === 0 || p.busy}
              onClick={p.onAdd}
            >
              {n === 0
                ? t("webCoachTools:clientResources.addName", {
                    name: p.clientFirst,
                  })
                : t("webCoachTools:clientResources.addNumber", {
                    number: n,
                    name: p.clientFirst,
                  })}
            </button>
          </div>
          <span className="hint" style={{ display: "block", marginTop: 10 }}>
            {t("webCoachTools:clientResources.uploadsHint")}
          </span>
          {p.offline && (
            <span className="hint" style={{ display: "block", marginTop: 4 }}>
              {t("webCoachTools:clientResources.needConnection")}
            </span>
          )}
        </section>
      </div>
      {p.confirmRemove && (
        <Dialog
          title={p.confirmRemove.resource.title}
          onClose={p.onCancelRemove}
        >
          <p className="sub">
            {sharedLine(p.confirmRemove)} · {openedLabel(p.confirmRemove)}
          </p>
          <p className="sub">
            {t("webCoachTools:clientResources.removeBody", {
              name: p.clientFirst,
            })}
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
              onClick={p.onCancelRemove}
            >
              {t("webCoachTools:resources.keep")}
            </button>
            <button
              type="button"
              className="btn dang sm"
              disabled={p.busy}
              onClick={p.onConfirmRemove}
            >
              {t("webCoachTools:clientResources.removeFrom", {
                name: p.clientFirst,
              })}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

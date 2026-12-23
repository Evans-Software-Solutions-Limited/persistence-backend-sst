import { useState } from "react";
import { useT } from "@/lib/useT";
import { LibraryTabs } from "../forms/FormsLibrary";
import {
  IconChevron,
  IconCopy,
  IconMore,
  IconPlus,
  IconSearch,
  IconUserPlus,
} from "../ui/icons";
import { Dialog, LoadError, Notice, OfflineBanner } from "../ui/parts";
import { editedLabel, lengthLabel, type ProgrammeFilter } from "./programmes";
import type { ProgramSummary } from "./types";
import "./library.css";

export interface DeleteAsk {
  programme: ProgramSummary;
  /** S11: "Sam Patel and 4 others are on this programme." */
  blockedBy: string | null;
}

export interface ProgrammesLibraryProps {
  /** null = first load (S4). */
  all: ProgramSummary[] | null;
  shown: ProgramSummary[];
  filter: ProgrammeFilter;
  query: string;
  counts: { active: number; drafts: number };
  offlineAsOf: string | null;
  loadError: string | null;
  error: string | null;
  deleteAsk: DeleteAsk | null;
  deleting: boolean;
  onFilter: (f: ProgrammeFilter) => void;
  onQuery: (q: string) => void;
  onClear: () => void;
  onRetry: () => void;
  onNew: () => void;
  onOpen: (id: string) => void;
  onAssign: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** A copy is being made: Duplicate waits for it. */
  duplicating: boolean;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  /** C12a tab counts: every workout, every programme (null while loading). */
  workoutCount?: number | null;
}

/** C12a Library → Programmes, with S1, S3–S6, S11 and S12. */
export function ProgrammesLibrary(p: ProgrammesLibraryProps) {
  const t = useT();
  const offline = p.offlineAsOf !== null;
  return (
    <>
      <LibraryTabs
        current="programmes"
        counts={{
          workouts: p.workoutCount ?? null,
          programmes: p.all ? p.all.length : null,
        }}
      />
      <header className="lib-head">
        <div>
          <h1 className="h1">{t("webCoachTools:say.programmes")}</h1>
          <span className="sub">{t("webCoachTools:programmes.intro")}</span>
        </div>
        {p.all && p.all.length > 0 && (
          <label
            className="search-field"
            style={{ width: 260, maxWidth: "100%" }}
          >
            <IconSearch size={16} />
            <span className="sr-only">
              {t("webCoachTools:programmes.search")}
            </span>
            <input
              type="search"
              className="fld"
              placeholder={t("webCoachTools:programmes.search")}
              value={p.query}
              onChange={(e) => p.onQuery(e.target.value)}
            />
          </label>
        )}
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNew}
          disabled={offline}
        >
          <IconPlus size={16} />
          {t("webCoachTools:programmes.new")}
        </button>
      </header>
      {offline && (
        <OfflineBanner
          subject={t("webCoachTools:programmes.bannerSubject")}
          asOf={p.offlineAsOf}
        />
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <Body {...p} />
      {p.deleteAsk && <DeleteDialog {...p} ask={p.deleteAsk} />}
    </>
  );
}

function Body(p: ProgrammesLibraryProps) {
  const t = useT();
  if (p.all === null) {
    if (p.loadError) {
      return <LoadError message={p.loadError} onRetry={p.onRetry} />;
    }
    return (
      <div role="status" aria-label={t("webCoachTools:programmes.loadingList")}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="lib-skel" />
        ))}
      </div>
    );
  }
  if (p.all.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">{t("webCoachTools:programmes.noneYet")}</h2>
        <span className="sub">{t("webCoachTools:programmes.noneYetHint")}</span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNew}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          {t("webCoachTools:programmes.new")}
        </button>
      </div>
    );
  }
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          className="seg"
          role="radiogroup"
          aria-label={t("webCoachTools:programmes.show")}
        >
          <button
            type="button"
            role="radio"
            aria-checked={p.filter === "active"}
            onClick={() => p.onFilter("active")}
          >
            {t("webCoachTools:programmes.activeTab", {
              number: p.counts.active,
            })}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={p.filter === "drafts"}
            onClick={() => p.onFilter("drafts")}
          >
            {t("webCoachTools:programmes.draftsTab", {
              number: p.counts.drafts,
            })}
          </button>
        </div>
        <span className="hint">{t("webCoachTools:programmes.activeHint")}</span>
      </div>
      {p.shown.length === 0 ? (
        <div className="lib-empty">
          <h2 className="h2">{t("webCoachTools:programmes.nothingHere")}</h2>
          <span className="sub">{t("webCoachTools:programmes.noMatch")}</span>
          <button type="button" className="btn ghost sm" onClick={p.onClear}>
            {t("webCoachTools:programmes.clearSearch")}
          </button>
        </div>
      ) : (
        <div className="lib-table-wrap">
          <table className="roster">
            <thead>
              <tr>
                <th>{t("webCoachTools:programmes.name")}</th>
                <th>{t("webCoachTools:programmes.length")}</th>
                <th>{t("webCoachTools:say.workouts")}</th>
                <th>{t("webCoachTools:say.clients")}</th>
                <th>{t("webCoachTools:programmes.updated")}</th>
                <th>
                  <span className="sr-only">
                    {t("webCoachTools:programmes.actions")}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {p.shown.map((prog) => (
                <Row key={prog.id} prog={prog} {...p} />
              ))}
            </tbody>
          </table>
          <p className="hint lib-foot">
            {t("webCoachTools:programmes.tableHint")}
          </p>
        </div>
      )}
    </>
  );
}

function Row(p: ProgrammesLibraryProps & { prog: ProgramSummary }) {
  const t = useT();
  const [menu, setMenu] = useState(false);
  const offline = p.offlineAsOf !== null;
  const prog = p.prog;
  return (
    <tr className="lib-row" onClick={() => p.onOpen(prog.id)}>
      <td>
        <button
          type="button"
          className="lib-name"
          onClick={(e) => {
            e.stopPropagation();
            p.onOpen(prog.id);
          }}
        >
          {prog.name}
        </button>
      </td>
      <td className="lib-len">{lengthLabel(prog)}</td>
      <td className="mono">{prog.workoutCount}</td>
      <td className={`mono lib-on${prog.activeClientCount ? "" : " none"}`}>
        {prog.activeClientCount}
      </td>
      <td className="lib-upd">
        {editedLabel(prog.updatedAt ?? prog.createdAt)}
      </td>
      <td className="lib-actions-cell" onClick={(e) => e.stopPropagation()}>
        <span className="lib-chev" aria-hidden="true">
          <IconChevron size={16} />
        </span>
        <div className="lib-actions">
          <button
            type="button"
            className="lib-round"
            onClick={() => p.onAssign(prog.id)}
            disabled={offline}
            aria-label={t("webCoachTools:programmes.assignNamed", {
              name: prog.name,
            })}
            title={t("webCoachTools:programmes.assign")}
          >
            <IconUserPlus size={16} />
          </button>
          <button
            type="button"
            className="lib-round"
            onClick={() => p.onDuplicate(prog.id)}
            disabled={offline || p.duplicating}
            aria-label={t("webCoachTools:programmes.duplicateNamed", {
              name: prog.name,
            })}
            title={t("webCoachTools:programmes.duplicate")}
          >
            <IconCopy size={16} />
          </button>
          <div className="lib-menu">
            <button
              type="button"
              className="lib-round"
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-label={t("webCoachTools:programmes.moreNamed", {
                name: prog.name,
              })}
              title={t("webCoachTools:programmes.more")}
              onClick={() => setMenu(!menu)}
              disabled={offline}
            >
              <IconMore size={16} />
            </button>
            {menu && (
              <div
                role="menu"
                onKeyDown={(e) => e.key === "Escape" && setMenu(false)}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    p.onOpen(prog.id);
                  }}
                >
                  {t("webCoachTools:programmes.open")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    setMenu(false);
                    p.onAskDelete(prog.id);
                  }}
                >
                  {t("common:delete")}
                </button>
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}

function DeleteDialog(p: ProgrammesLibraryProps & { ask: DeleteAsk }) {
  const t = useT();
  const prog = p.ask.programme;
  if (p.ask.blockedBy !== null) {
    return (
      <Dialog
        title={t("webCoachTools:programmes.removeFirstTitle")}
        onClose={p.onCancelDelete}
      >
        <p className="sub" style={{ margin: 0 }}>
          {p.ask.blockedBy} {t("webCoachTools:programmes.removeFirst")}
        </p>
        <div className="footer-bar">
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => p.onOpen(prog.id)}
          >
            {t("webCoachTools:programmes.openProgramme")}
          </button>
          <button type="button" className="btn v sm" onClick={p.onCancelDelete}>
            {t("webCoachTools:programmes.gotIt")}
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      title={t("webCoachTools:programmes.deleteTitle", { name: prog.name })}
      onClose={p.onCancelDelete}
    >
      <p className="sub" style={{ margin: 0 }}>
        {t("webCoachTools:programmes.deleteBody")}
      </p>
      <div className="footer-bar">
        <button
          type="button"
          className="btn ghost sm"
          onClick={p.onCancelDelete}
        >
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn dang sm"
          onClick={p.onConfirmDelete}
          disabled={p.deleting}
        >
          {p.deleting
            ? t("webCoachTools:programmes.deleting")
            : t("common:delete")}
        </button>
      </div>
    </Dialog>
  );
}

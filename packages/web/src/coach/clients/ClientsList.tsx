import { Fragment, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import type { AdherenceByArea } from "../api/types";
import type { InviteState } from "../lib/setup";
import { firstName } from "../lib/people";
import {
  IconChat,
  IconChevronDown,
  IconClock,
  IconPlus,
  IconSearch,
} from "../ui/icons";
import { Avatar, Notice, OfflineBanner } from "../ui/parts";
import { AdherenceCell } from "./Adherence";
import { Slot } from "./frame";
import {
  CLIENT_FILTERS,
  seatsEyebrow,
  type CheckInLine,
  type ClientFilter,
  type SortDir,
} from "./roster";

/**
 * Clients (C8a). PER-202 / PER-226: the "14 OF 20 SEATS" eyebrow, search,
 * filter chips with counts, and the table (Client ↑ · Programmes · Check-in
 * · Active · Adherence). Adherence is one line per tracked area, each in its
 * own colour, never a blended score (PER-127). Invited clients (C11e) follow
 * the table.
 *
 * PER-151 (C8a): clicking an active row opens the client; its expand control
 * opens the row's card below it, one row at a time.
 */

/**
 * PER-151: what other tickets put in an expanded client row (C8a). An empty
 * slot shows its titled section with a neutral line; a filled one replaces
 * that section, heading included.
 */
export interface ClientRowSlots {
  /** PER-128: the AI weekly summary (headline and area lines). */
  aiSummary?: ReactNode;
  /** PER-142: the small Worked map, top muscles and "+N more". */
  muscles?: ReactNode;
  /** PER-202: THIS WEEK, the Mon–Sun day circles. */
  thisWeek?: ReactNode;
  /** PER-127: the "Next session" and "Weight" lines. */
  facts?: ReactNode;
}

export interface InvitedRow {
  profileId: string;
  name: string;
  initials: string;
  goal: string | null;
  state: InviteState;
}

export interface ActiveRow {
  clientId: string;
  name: string;
  initials: string;
  /** PER-202: every live programme's line, newest first ("Lean bulk · wk 6/12"). */
  programmes: string[];
  lastActive: string | null;
  /** PER-127: the roster's per-area adherence (absent from older servers). */
  adherenceByArea?: AdherenceByArea | null;
  /** PER-226: the check-in line, or null with nothing to show. */
  checkIn?: CheckInLine | null;
}

export interface ClientsListViewProps {
  invited: InvitedRow[];
  /** The active rows to show: already filtered, searched and sorted. */
  active: ActiveRow[];
  /** Every active client, for the eyebrow (defaults to `active.length`). */
  activeCount?: number;
  /** PER-202: the plan's client cap, for "14 OF 20 SEATS". */
  seatLimit?: number | null;
  busyId: string | null;
  error: string | null;
  offlineAsOf: string | null;
  onResend: (profileId: string) => void;
  /** PER-226: the search field. */
  query?: string;
  onQuery?: (query: string) => void;
  /** PER-226: the selected chip, and every chip's count. */
  filter?: ClientFilter;
  onFilter?: (filter: ClientFilter) => void;
  counts?: Record<ClientFilter, number>;
  /** PER-202: the Client column's sort direction. */
  sortDir?: SortDir;
  onSort?: () => void;
  /** PER-151: the active row whose area is open, if any. */
  expandedId?: string | null;
  onToggleExpand?: (clientId: string) => void;
  /** PER-151: open the client's page (a click anywhere on the row). */
  onOpen?: (clientId: string) => void;
  /** PER-151: the expanded area's slots for a client. */
  rowSlots?: (clientId: string) => ClientRowSlots;
}

/** Clicks on the row's own link or button do their own thing. */
function fromControl(e: MouseEvent) {
  return (e.target as HTMLElement).closest("a, button") !== null;
}

export function InviteStatePill({ state }: { state: InviteState }) {
  const t = useT();
  if (state === "expired") {
    return (
      <span className="pl plE" style={{ flex: "none" }}>
        <IconClock size={14} />
        {t("webCoach:clients.codeExpired")}
      </span>
    );
  }
  return (
    <span
      className="pl"
      style={{
        background: "rgba(255,255,255,.06)",
        color: "var(--ink-2)",
        flex: "none",
      }}
    >
      <IconClock size={14} />
      {t("webCoach:clients.invited")}
    </span>
  );
}

export function ClientsListView({
  invited,
  active,
  activeCount = active.length,
  seatLimit = null,
  busyId,
  error,
  offlineAsOf,
  onResend,
  query = "",
  onQuery,
  filter = "all",
  onFilter,
  counts,
  sortDir = "asc",
  onSort,
  expandedId = null,
  onToggleExpand,
  onOpen,
  rowSlots,
}: ClientsListViewProps) {
  const t = useT();
  const offline = offlineAsOf !== null;
  return (
    <>
      <header className="cl-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="eb">{seatsEyebrow(activeCount, seatLimit)}</p>
          <h1 className="h1">{t("webCoach:say.clients")}</h1>
        </div>
        {activeCount > 0 && (
          <label className="search-field cl-search">
            <IconSearch size={16} />
            <span className="sr-only">{t("webCoach:clients.search")}</span>
            <input
              type="search"
              className="fld"
              placeholder={t("webCoach:clients.search")}
              value={query}
              onChange={(e) => onQuery?.(e.target.value)}
            />
          </label>
        )}
        <Link to="/coach/clients/new" className="btn v">
          <IconPlus size={16} />
          {t("webCoach:clients.add")}
        </Link>
      </header>
      {offline && (
        <OfflineBanner
          subject={t("webCoach:clients.yourClients")}
          asOf={offlineAsOf}
        />
      )}
      {error && <Notice tone="error">{error}</Notice>}

      {activeCount > 0 && counts && (
        <div
          className="chips"
          role="group"
          aria-label={t("webCoach:clients.filterLabel")}
        >
          {CLIENT_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip${filter === f.id ? " on" : ""}`}
              aria-pressed={filter === f.id}
              onClick={() => onFilter?.(f.id)}
            >
              {t(f.labelKey)}
              <span className="chip-n">{counts[f.id]}</span>
            </button>
          ))}
        </div>
      )}

      <section aria-label={t("webCoach:clients.activeSection")}>
        {activeCount === 0 ? (
          <p className="sub">{t("webCoach:clients.noneActive")}</p>
        ) : (
          <table className="roster">
            <thead>
              <tr>
                <th
                  scope="col"
                  aria-sort={sortDir === "asc" ? "ascending" : "descending"}
                >
                  <button
                    type="button"
                    className="roster-sort"
                    onClick={() => onSort?.()}
                  >
                    {t("webCoach:say.client")}{" "}
                    <span aria-hidden="true">
                      {sortDir === "asc" ? "↑" : "↓"}
                    </span>
                  </button>
                </th>
                <th scope="col">{t("webCoach:say.programmes")}</th>
                <th scope="col">{t("webCoach:say.checkIn")}</th>
                <th scope="col">{t("webCoach:clients.columnActive")}</th>
                <th scope="col">{t("webCoach:clients.columnAdherence")}</th>
                <th scope="col">
                  <span className="sr-only">
                    {t("webCoach:clients.columnMore")}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {active.length === 0 && (
                <tr>
                  <td colSpan={6} className="hint roster-none">
                    {t("webCoach:clients.noMatch")}
                  </td>
                </tr>
              )}
              {active.map((r) => {
                const open = expandedId === r.clientId;
                const areaId = `client-row-${r.clientId}`;
                return (
                  <Fragment key={r.clientId}>
                    <tr
                      className={`roster-row${open ? " open" : ""}`}
                      onClick={(e) => {
                        if (!fromControl(e)) onOpen?.(r.clientId);
                      }}
                    >
                      <td>
                        <Link
                          to={`/coach/clients/${r.clientId}`}
                          className="who"
                        >
                          <Avatar
                            initials={r.initials}
                            size={36}
                            seed={r.name}
                          />
                          {r.name}
                        </Link>
                      </td>
                      <td>
                        <ProgrammeLines lines={r.programmes} />
                      </td>
                      <td>
                        <CheckInCell line={r.checkIn ?? null} />
                      </td>
                      <td className="mono">{r.lastActive ?? "–"}</td>
                      <td>
                        <AdherenceCell byArea={r.adherenceByArea} />
                      </td>
                      <td style={{ width: 44 }}>
                        <button
                          type="button"
                          className={`ibtn roster-x${open ? " on" : ""}`}
                          aria-expanded={open}
                          aria-controls={areaId}
                          aria-label={
                            open
                              ? t("webCoach:clients.hideMore", { name: r.name })
                              : t("webCoach:clients.showMore", { name: r.name })
                          }
                          onClick={() => onToggleExpand?.(r.clientId)}
                        >
                          <IconChevronDown size={16} />
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="roster-area">
                        <td colSpan={6} id={areaId}>
                          <ExpandedRow
                            clientId={r.clientId}
                            name={r.name}
                            slots={rowSlots?.(r.clientId) ?? {}}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {invited.length > 0 && (
        <section aria-labelledby="invited-h">
          <div
            className="divider"
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              paddingTop: 14,
            }}
          >
            <h2
              id="invited-h"
              className="st"
              style={{ margin: 0, flex: "none" }}
            >
              {t("webCoach:clients.invited")}
            </h2>
            <span
              className="mono"
              style={{ fontSize: 12, color: "var(--muted)" }}
            >
              {invited.length}
            </span>
          </div>
          {invited.map((r) => (
            <div className="row" key={r.profileId}>
              <Avatar initials={r.initials} size={36} seed={r.name} />
              <Link
                to={`/coach/clients/invited/${r.profileId}`}
                className="tx"
                style={{ textDecoration: "none" }}
              >
                <span className="n">{r.name}</span>
                {r.goal && <span className="s">{r.goal}</span>}
              </Link>
              <InviteStatePill state={r.state} />
              <button
                type="button"
                className="act"
                style={{ height: 34, marginLeft: 8 }}
                disabled={offline || busyId === r.profileId}
                onClick={() => onResend(r.profileId)}
              >
                {busyId === r.profileId
                  ? t("webCoach:say.sending")
                  : r.state === "none"
                    ? t("webCoach:say.send")
                    : t("webCoach:clients.resend")}
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

/** Up to two programme lines, then "+N"; "No programme" without one. */
const MAX_PROGRAMME_LINES = 2;

function ProgrammeLines({ lines }: { lines: string[] }) {
  const t = useT();
  if (lines.length === 0)
    return <span className="hint">{t("webCoach:say.noProgramme")}</span>;
  const shown = lines.slice(0, MAX_PROGRAMME_LINES);
  const more = lines.length - shown.length;
  return (
    <span className="progs">
      {shown.map((l, i) => (
        <span key={`${i}-${l}`} className={i === 0 ? "p1" : "p2"}>
          {l}
          {more > 0 && i === shown.length - 1 && (
            <span
              className="progs-more"
              aria-label={t("webCoach:clients.andMore", { count: more })}
            >{` +${more}`}</span>
          )}
        </span>
      ))}
    </span>
  );
}

/** "Sun · to review" in violet, "Overdue 3 d" in red, "–" with none. */
function CheckInCell({ line }: { line: CheckInLine | null }) {
  if (!line) return <span className="hint">–</span>;
  return (
    <span className="ci" data-tone={line.tone}>
      {line.day ? `${line.day} · ${line.text}` : line.text}
    </span>
  );
}

/**
 * C8a expanded row: a raised card. The AI weekly summary on the left; on the
 * right THIS WEEK's day circles, the small muscle map, Next session and
 * Weight, then Open and Message.
 */
function ExpandedRow({
  clientId,
  name,
  slots,
}: {
  clientId: string;
  name: string;
  slots: ClientRowSlots;
}) {
  const t = useT();
  return (
    <div className="roster-card" data-frame="client-row-area">
      <div className="rc-main">
        <Slot
          id="row-ai-summary"
          title={t("webCoach:aiSummary.title")}
          content={slots.aiSummary}
        />
      </div>
      <div className="rc-side">
        {slots.thisWeek}
        <Slot
          id="row-muscles"
          title={t("webCoach:training.musclesHit")}
          content={slots.muscles}
        />
        {slots.facts}
        <div className="rc-actions">
          <Link className="btn v" to={`/coach/clients/${clientId}`}>
            {t("webCoach:clients.open", { name: firstName(name) })}
          </Link>
          {/* PER-136: the same Messages tab link the client header uses. */}
          <Link
            className="btn ghost"
            to={`/coach/clients/${clientId}/messages`}
          >
            <IconChat size={16} />
            {t("webCoach:clients.message")}
          </Link>
        </div>
      </div>
    </div>
  );
}

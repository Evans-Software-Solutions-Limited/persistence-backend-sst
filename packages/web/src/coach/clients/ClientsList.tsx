import { Fragment, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router";
import type { AdherenceByArea } from "../api/types";
import type { InviteState } from "../lib/setup";
import { firstName } from "../lib/people";
import { IconChat, IconChevronDown, IconClock, IconPlus } from "../ui/icons";
import { Avatar, Notice, OfflineBanner } from "../ui/parts";
import { AdherenceCell } from "./Adherence";
import { Slot } from "./frame";

/**
 * Clients (C11e on C8): Invited above Active. Active rows keep the C8 columns
 * the web has data for (client, programme, last active) and, from PER-127,
 * per-area Adherence (one line per tracked area, never a blended score).
 *
 * PER-151 (C8a): clicking an active row opens the client; its expand control
 * opens the row's area below it, one row at a time.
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
  /** PER-127: "This week", each tracked area's line. */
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
  programLabel: string | null;
  lastActive: string | null;
  /** PER-127: the roster's per-area adherence (absent from older servers). */
  adherenceByArea?: AdherenceByArea | null;
}

export interface ClientsListViewProps {
  invited: InvitedRow[];
  active: ActiveRow[];
  busyId: string | null;
  error: string | null;
  offlineAsOf: string | null;
  onResend: (profileId: string) => void;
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
  if (state === "expired") {
    return (
      <span className="pl plE" style={{ flex: "none" }}>
        <IconClock size={14} />
        Code expired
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
      Invited
    </span>
  );
}

export function ClientsListView({
  invited,
  active,
  busyId,
  error,
  offlineAsOf,
  onResend,
  expandedId = null,
  onToggleExpand,
  onOpen,
  rowSlots,
}: ClientsListViewProps) {
  const offline = offlineAsOf !== null;
  return (
    <>
      <header
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: 1 }}>
          <h1 className="h1">Clients</h1>
          <span className="sub">
            {active.length} active · {invited.length} invited
          </span>
        </div>
        <Link to="/coach/clients/new" className="btn v sm">
          <IconPlus size={16} />
          Add client
        </Link>
      </header>
      {offline && <OfflineBanner subject="your clients" asOf={offlineAsOf} />}
      {error && <Notice tone="error">{error}</Notice>}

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
              Invited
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
                  ? "Sending…"
                  : r.state === "none"
                    ? "Send"
                    : "Resend"}
              </button>
            </div>
          ))}
        </section>
      )}

      <section aria-labelledby="active-h">
        <div
          className="divider"
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            paddingTop: 14,
            marginTop: invited.length > 0 ? 4 : 0,
          }}
        >
          <h2 id="active-h" className="st" style={{ margin: 0, flex: "none" }}>
            Active
          </h2>
          <span
            className="mono"
            style={{ fontSize: 12, color: "var(--muted)" }}
          >
            {active.length}
          </span>
        </div>
        {active.length === 0 ? (
          <p className="sub">
            No active clients yet. Add a client and they appear here once they
            accept.
          </p>
        ) : (
          <table className="roster">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Programmes</th>
                <th scope="col">Active</th>
                <th scope="col">Adherence</th>
                <th scope="col">
                  <span className="sr-only">More</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {active.map((r) => {
                const open = expandedId === r.clientId;
                const areaId = `client-row-${r.clientId}`;
                return (
                  <Fragment key={r.clientId}>
                    <tr
                      className="roster-row"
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
                      <td>{r.programLabel ?? "No programme"}</td>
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
                          aria-label={`${open ? "Hide" : "Show"} more for ${r.name}`}
                          onClick={() => onToggleExpand?.(r.clientId)}
                        >
                          <IconChevronDown size={16} />
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="roster-area">
                        <td colSpan={5} id={areaId}>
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
    </>
  );
}

/**
 * C8a expanded row: AI summary and muscles side by side, then This week and
 * the Next session / Weight lines (PER-127), then Open and Message.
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
  return (
    <div data-frame="client-row-area">
      <div className="grid-2">
        <div>
          <Slot
            id="row-ai-summary"
            title="AI weekly summary"
            content={slots.aiSummary}
          />
        </div>
        <div>
          <Slot
            id="row-muscles"
            title="Muscles hit · last 7 days"
            content={slots.muscles}
          />
        </div>
      </div>
      {slots.thisWeek}
      {slots.facts}
      <div className="footer-bar" style={{ marginTop: 12 }}>
        <Link className="btn v sm" to={`/coach/clients/${clientId}`}>
          Open {firstName(name)}
        </Link>
        {/* PER-136: the same Messages tab link the client header uses. */}
        <Link
          className="btn ghost sm"
          to={`/coach/clients/${clientId}/messages`}
        >
          <IconChat size={16} />
          Message
        </Link>
      </div>
    </div>
  );
}

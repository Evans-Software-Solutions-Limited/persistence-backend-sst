import { useTranslatedText } from "../ui/useTranslatedText";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { Avatar, Notice, OfflineBanner } from "../ui/parts";
import { Dropdown } from "./Dropdown";
import { PillIcon, RowIcon, UsersIcon } from "./icons";
import type { EventView, FeedTone, FeedTypeId } from "./lib";

/**
 * C10e · Notifications (web): what clients finished or still owe, filtered by
 * type and client, grouped by client so the coach reviews one person at a
 * time. Clients with nothing new collapse into one line.
 */

export interface NoteRow extends EventView {
  id: string;
  clientId: string | null;
  unread: boolean;
}

export interface NoteGroup {
  key: string;
  name: string;
  initials: string;
  summary: string;
  href: string | null;
  unread: number;
  rows: NoteRow[];
}

export interface LatestRow extends NoteRow {
  name: string;
  initials: string;
}

export interface NotificationsViewProps {
  types: { id: FeedTypeId; label: string; count: number }[];
  type: FeedTypeId;
  people: { key: string; name: string }[];
  who: string | null;
  mode: "client" | "latest";
  groups: NoteGroup[];
  quiet: NoteGroup[];
  showQuiet: boolean;
  latest: LatestRow[];
  unreadTotal: number;
  busy: string | null;
  offlineAsOf: string | null;
  error: string | null;
  onType: (id: FeedTypeId) => void;
  onWho: (key: string | null) => void;
  onMode: (mode: "client" | "latest") => void;
  onShowQuiet: () => void;
  onMarkAll: () => void;
  onMarkGroup: (key: string) => void;
}

/** C10e pills: green for done and trained, amber for outstanding. */
const PILL: Record<FeedTone, string> = {
  done: "pl ok",
  trained: "pl ok",
  outstanding: "pl warn",
  record: "pl nt-gold",
  info: "pl idle",
};

/** A row shows its action while there is one, else its status pill (C10e). */
function EventRow({ row, name }: { row: NoteRow; name?: string }) {
  const t = useT();
  const {
    texts: [detail],
    line,
  } = useTranslatedText(
    [
      {
        original: row.detail,
        translation: row.detailTranslation,
        typed: row.typed,
      },
    ],
    row.clientId,
  );
  return (
    <li className={`nt-erow${row.unread ? " unread" : ""}`}>
      <RowIcon icon={row.icon} />
      <span className="nt-qtx">
        <span className="nt-qtop">
          {name && <b className="nt-name">{name}</b>}
          <span className="nt-etitle">{row.title}</span>
          {row.unread && (
            <span className="sr-only">{t("webCoach:notifications.isNew")}</span>
          )}
        </span>
        {detail && <span className="nt-facts">{detail}</span>}
        {line}
      </span>
      {row.action ? (
        <Link to={row.action.href} className="act nt-act">
          {row.action.label}
        </Link>
      ) : (
        row.pill && (
          <span className={`${PILL[row.tone]} nt-pill`}>
            <PillIcon tone={row.tone} />
            {row.pill}
          </span>
        )
      )}
    </li>
  );
}

function Group({
  g,
  disabled,
  onMark,
}: {
  g: NoteGroup;
  disabled: boolean;
  onMark?: () => void;
}) {
  const t = useT();
  return (
    <section className="nt-group" aria-label={g.name}>
      <div className="nt-ghead">
        <Avatar initials={g.initials} size={38} seed={g.name} />
        <span className="nt-qtx">
          <b className="nt-name">{g.name}</b>
          <span className="nt-facts">{g.summary}</span>
        </span>
        {g.href && (
          <Link to={g.href} className="lk">
            {t("webCoach:notifications.openClient")}
          </Link>
        )}
        {g.unread > 0 && onMark && (
          <button
            type="button"
            className="lk quiet nt-mark"
            disabled={disabled}
            onClick={onMark}
            aria-label={t("webCoach:notifications.markNameRead", {
              name: g.name,
            })}
          >
            {t("webCoach:notifications.markRead")}
          </button>
        )}
      </div>
      <ul className="nt-list">
        {g.rows.map((r) => (
          <EventRow key={r.id} row={r} />
        ))}
      </ul>
    </section>
  );
}

export function NotificationsView(p: NotificationsViewProps) {
  const t = useT();
  const offline = p.offlineAsOf !== null;
  const nothing =
    p.mode === "client"
      ? p.groups.length === 0 && p.quiet.length === 0
      : p.latest.length === 0;
  return (
    <>
      <header className="nt-head">
        <div style={{ flex: 1 }}>
          <h1 className="h1">{t("webCoach:notifications.title")}</h1>
          <span className="sub">{t("webCoach:notifications.intro")}</span>
        </div>
        <button
          type="button"
          className="btn sm ghost"
          disabled={offline || p.unreadTotal === 0 || p.busy !== null}
          onClick={p.onMarkAll}
        >
          {t("webCoach:notifications.markAllRead")}
        </button>
      </header>
      {offline && (
        <OfflineBanner
          subject={t("webCoach:notifications.subject")}
          asOf={p.offlineAsOf}
        />
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}

      <div className="nt-filters">
        <div
          className="nt-chips"
          role="group"
          aria-label={t("webCoach:notifications.type")}
        >
          {p.types.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip${p.type === f.id ? " on" : ""}`}
              aria-pressed={p.type === f.id}
              onClick={() => p.onType(f.id)}
            >
              {f.label} <b className="mono">{f.count}</b>
            </button>
          ))}
        </div>
        <Dropdown
          id="nt-who"
          label={t("webCoach:say.client")}
          className="nt-dd-filter"
          leading={<UsersIcon />}
          value={p.who ?? ""}
          options={[
            { value: "", label: t("webCoach:notifications.allClients") },
            ...p.people.map((w) => ({ value: w.key, label: w.name })),
          ]}
          onChange={(v) => p.onWho(v || null)}
        />
        <div
          className="seg"
          role="group"
          aria-label={t("webCoach:notifications.order")}
        >
          <button
            type="button"
            aria-pressed={p.mode === "client"}
            onClick={() => p.onMode("client")}
          >
            {t("webCoach:notifications.byClient")}
          </button>
          <button
            type="button"
            aria-pressed={p.mode === "latest"}
            onClick={() => p.onMode("latest")}
          >
            {t("webCoach:notifications.latest")}
          </button>
        </div>
      </div>

      {nothing && (
        <div className="nt-empty" role="status">
          <b>{t("webCoach:notifications.none")}</b>
          <span>{t("webCoach:notifications.noneHint")}</span>
        </div>
      )}

      {p.mode === "client" ? (
        <>
          {p.groups.map((g) => (
            <Group
              key={g.key}
              g={g}
              disabled={offline || p.busy !== null}
              onMark={() => p.onMarkGroup(g.key)}
            />
          ))}
          {p.quiet.length > 0 &&
            (p.showQuiet ? (
              p.quiet.map((g) => <Group key={g.key} g={g} disabled />)
            ) : (
              <button type="button" className="more" onClick={p.onShowQuiet}>
                {t("webCoach:notifications.showQuiet", {
                  count: p.quiet.length,
                })}
              </button>
            ))}
        </>
      ) : (
        <ul className="nt-list">
          {p.latest.map((r) => (
            <EventRow key={r.id} row={r} name={r.name} />
          ))}
        </ul>
      )}
    </>
  );
}

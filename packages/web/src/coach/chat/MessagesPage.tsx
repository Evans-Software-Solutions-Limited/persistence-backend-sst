import { useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { useT } from "@/lib/useT";
import type { ChatChannel, RosterClient } from "../api/types";
import type { Translate } from "@persistence/i18n";
import { useRoster } from "../hooks/coachQueries";
import { initials } from "../lib/people";
import { Avatar, Loading } from "../ui/parts";
import {
  linkLabel,
  listTime,
  previewOf,
  sharedItems,
  type ChatMessage,
} from "./chatModel";
import { useChat } from "./ChatProvider";
import { ClientWeekPanelContainer } from "./ClientWeekPanel";
import { ThreadPane } from "./ThreadPane";

export type InboxFilter = "all" | "unread";

const nameOf = (c: ChatChannel, t: Translate) =>
  c.otherParty.name?.trim() || t("webCoachTools:chat.yourClientName");

/** "Shared in this chat" (C6a right, C3.6a right): links and photos. */
export function SharedPanel({
  title,
  messages,
}: {
  title: string;
  messages: readonly ChatMessage[];
}) {
  const t = useT();
  const [now] = useState(() => new Date());
  const items = sharedItems(messages);
  return (
    <div>
      <p className="eb" style={{ marginBottom: 8 }}>
        {title}
      </p>
      {items.length === 0 ? (
        <p className="hint">{t("webCoachTools:chat.nothingShared")}</p>
      ) : (
        items.map((i) => (
          <div key={i.key} className="row">
            <span>
              <b style={{ display: "block", fontWeight: 500 }}>
                {i.attachment.type === "link"
                  ? i.attachment.link.title
                  : t("webCoachTools:chat.photo")}
              </b>
              <span className="hint">
                {i.attachment.type === "link"
                  ? linkLabel(i.attachment.link.kind)
                  : t("webCoachTools:chat.photo")}{" "}
                · {listTime(i.createdAt, now)}
              </span>
            </span>
          </div>
        ))
      )}
    </div>
  );
}

/**
 * Messages (C6a, PER-136): the inbox (search, All / Unread), the open
 * thread, and the client alongside: their week (PER-224), then what's been
 * shared. A thread whose coaching ended stays, read-only (C9d), without the
 * week.
 */
export function MessagesPage() {
  const t = useT();
  const { channelId } = useParams();
  const chat = useChat();
  const roster = useRoster();
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [query, setQuery] = useState("");
  const [now] = useState(() => new Date());

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chat.channels
      .map((c) => {
        const s = chat.summaries[c.channelId];
        const last = s?.lastMessage ?? null;
        return {
          c,
          name: nameOf(c, t),
          preview: previewOf(last, chat.me ?? ""),
          at: last?.createdAt ?? "",
          unread: s?.unread ?? 0,
        };
      })
      .filter((r) => filter === "all" || r.unread > 0)
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.preview.toLowerCase().includes(q),
      )
      .sort((a, b) => b.at.localeCompare(a.at) || a.name.localeCompare(b.name));
    // `t` changes with the language, and the previews follow it too.
  }, [chat.channels, chat.summaries, chat.me, filter, query, t]);

  if (chat.channelsLoading) return <Loading />;
  if (!channelId && chat.channels.length > 0) {
    const first = rows[0]?.c ?? chat.channels[0]!;
    return <Navigate to={`/coach/messages/${first.channelId}`} replace />;
  }
  const open = chat.channels.find((c) => c.channelId === channelId) ?? null;
  const client: RosterClient | undefined = open
    ? roster.data?.data.find((r) => r.id === open.otherParty.id)
    : undefined;
  const unreadCount = chat.channels.filter(
    (c) => (chat.summaries[c.channelId]?.unread ?? 0) > 0,
  ).length;

  return (
    <div className="chat-page">
      <section
        className="chat-inbox"
        aria-label={t("webCoachTools:chat.conversations")}
      >
        <h1 className="h1" style={{ fontSize: 28 }}>
          {t("webCoachTools:say.messages")}
        </h1>
        <label className="chat-search">
          <span className="sr-only">{t("webCoachTools:chat.search")}</span>
          <input
            value={query}
            placeholder={t("webCoachTools:chat.search")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div
          className="chat-chips"
          role="tablist"
          aria-label={t("webCoachTools:chat.show")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            className={filter === "all" ? "chip on" : "chip"}
            onClick={() => setFilter("all")}
          >
            {t("webCoachTools:chat.all")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "unread"}
            className={filter === "unread" ? "chip on" : "chip"}
            onClick={() => setFilter("unread")}
          >
            {t("webCoachTools:chat.unread")}{" "}
            {unreadCount > 0 && <b className="mono">{unreadCount}</b>}
          </button>
        </div>
        {chat.channels.length === 0 ? (
          <p className="hint">{t("webCoachTools:chat.noConversations")}</p>
        ) : rows.length === 0 ? (
          <p className="hint">
            {filter === "unread"
              ? t("webCoachTools:chat.caughtUp")
              : t("webCoachTools:chat.noMatches")}
          </p>
        ) : (
          rows.map((r) => (
            <Link
              key={r.c.channelId}
              to={`/coach/messages/${r.c.channelId}`}
              className={
                r.c.channelId === channelId
                  ? "chat-row-link on"
                  : "chat-row-link"
              }
              aria-current={r.c.channelId === channelId ? "page" : undefined}
            >
              <Avatar initials={initials(r.name)} size={40} seed={r.name} />
              <span className="chat-row-body">
                <span className="chat-row-top">
                  <b style={{ fontWeight: r.unread > 0 ? 700 : 600 }}>
                    {r.name}
                  </b>
                  <span className="mono hint">
                    {listTime(r.at || null, now)}
                  </span>
                </span>
                <span className="chat-row-top">
                  <span
                    className={
                      r.unread > 0 ? "chat-preview bold" : "chat-preview"
                    }
                  >
                    {r.c.state === "frozen"
                      ? t("webCoachTools:chat.endedPreview", {
                          preview: r.preview,
                        })
                      : r.preview}
                  </span>
                  {r.unread > 0 && (
                    <span
                      className="chat-count mono"
                      aria-label={t("webCoachTools:chat.unreadCount", {
                        count: r.unread,
                      })}
                    >
                      {r.unread}
                    </span>
                  )}
                </span>
              </span>
            </Link>
          ))
        )}
      </section>
      {open ? (
        <>
          <section
            className="chat-center"
            aria-label={t("webCoachTools:chat.conversationWith", {
              name: nameOf(open, t),
            })}
          >
            <header className="chat-head">
              <Avatar
                initials={initials(nameOf(open, t))}
                size={40}
                seed={nameOf(open, t)}
              />
              <span style={{ flex: 1 }}>
                <b style={{ display: "block", fontSize: 16 }}>
                  {nameOf(open, t)}
                </b>
                <span className="hint">
                  {open.state === "frozen"
                    ? t("webCoachTools:chat.coachingEnded")
                    : (client?.programLabel ?? "")}
                </span>
              </span>
              {open.state === "active" && (
                <Link
                  className="btn ghost sm"
                  to={`/coach/clients/${open.otherParty.id}/messages`}
                >
                  {t("webCoachTools:chat.openClient")}
                </Link>
              )}
            </header>
            <ThreadPane key={open.channelId} channel={open} quickReplies />
          </section>
          <aside
            className="chat-side"
            aria-label={t("webCoachTools:chat.alongside")}
          >
            {open.state === "active" && client?.status === "active" && (
              <ClientWeekPanelContainer key={client.id} client={client} />
            )}
            <SharedPanel
              title={t("webCoachTools:chat.sharedInChat")}
              messages={chat.messages[open.channelId] ?? []}
            />
          </aside>
        </>
      ) : (
        channelId && (
          <p className="hint">{t("webCoachTools:chat.unavailable")}</p>
        )
      )}
    </div>
  );
}

/** The client's Messages tab (C3.6a): their thread, and what's shared. */
export function ClientMessagesTab({ client }: { client: RosterClient }) {
  const t = useT();
  const chat = useChat();
  if (chat.channelsLoading) return <Loading />;
  const channel = chat.channels.find((c) => c.otherParty.id === client.id);
  if (!channel) {
    return (
      <p className="hint" role="status">
        {chat.status === "not_configured"
          ? t("webCoachTools:chat.notConfigured")
          : t("webCoachTools:chat.opensWhenReady", { name: client.name })}
      </p>
    );
  }
  return (
    <div className="chat-tab">
      <ThreadPane channel={channel} />
      <aside className="chat-side">
        <SharedPanel
          title={t("webCoachTools:chat.sharedWith", {
            name: client.name.split(" ")[0]!,
          })}
          messages={chat.messages[channel.channelId] ?? []}
        />
      </aside>
    </div>
  );
}

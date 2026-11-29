import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { IconForm, IconPlus, IconSend, IconX } from "../ui/icons";
import {
  clockTime,
  isReadByOther,
  linkHref,
  linkLabel,
  type ChatLink,
  type ChatMessage,
  type PendingMessage,
} from "./chatModel";

/**
 * One conversation (C6a centre, C3.6a; PER-136): bubbles (the coach's in
 * violet), photos, link cards, read state, then the composer. Messages not
 * yet confirmed show "Sending…"; a refused one says why with Retry and
 * Delete. A frozen thread (coaching ended, C9d) is read-only.
 */
export interface ThreadViewProps {
  me: string;
  messages: readonly ChatMessage[];
  pending: readonly PendingMessage[];
  otherLastReadAt: string | null;
  loading: boolean;
  /** Read-only line (frozen thread); hides the composer. */
  readOnly: string | null;
  /** Offline / unavailable line above the composer. */
  notice: string | null;
  composer: {
    text: string;
    placeholder: string;
    link: ChatLink | null;
    photo: string | null;
    error: string | null;
    disabled: boolean;
    onText(text: string): void;
    onPhoto(file: File): void;
    onPickLink(): void;
    onRemoveLink(): void;
    onRemovePhoto(): void;
    onSend(): void;
  };
  onRetry(id: string): void;
  onDiscard(id: string): void;
}

function LinkCard({ link }: { link: ChatLink }) {
  const href = linkHref(link);
  const body = (
    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <IconForm size={16} />
      <span>
        <b style={{ display: "block", fontSize: 13 }}>{link.title}</b>
        <span style={{ fontSize: 11, opacity: 0.8 }}>
          {linkLabel(link.kind)}
        </span>
      </span>
    </span>
  );
  return href ? (
    <Link
      to={href}
      className="chat-link"
      aria-label={`${linkLabel(link.kind)}: ${link.title}`}
    >
      {body}
    </Link>
  ) : (
    <span className="chat-link">{body}</span>
  );
}

function Bubble({
  m,
  own,
  status,
}: {
  m: ChatMessage;
  own: boolean;
  status: string;
}) {
  if (m.system) {
    return <div className="chat-system">{m.text}</div>;
  }
  return (
    <div
      className={own ? "chat-bubble own" : "chat-bubble"}
      data-testid={`msg-${m.id}`}
    >
      {m.attachments.map((a, i) =>
        a.type === "image" ? (
          a.url ? (
            <img key={i} src={a.url} alt="Photo" className="chat-photo" />
          ) : (
            <span key={i} className="chat-link">
              Photo
            </span>
          )
        ) : (
          <LinkCard key={i} link={a.link} />
        ),
      )}
      {m.text && <span className="chat-text">{m.text}</span>}
      <span className="mono chat-time">{status}</span>
    </div>
  );
}

export function ThreadView(p: ThreadViewProps) {
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const count = p.messages.length + p.pending.length;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [count]);
  const c = p.composer;
  return (
    <div className="chat-thread">
      <div className="chat-list" aria-live="polite">
        {count === 0 && (
          <p className="hint" style={{ textAlign: "center" }}>
            {p.loading ? "Loading messages…" : "No messages yet. Say hello."}
          </p>
        )}
        {p.messages.map((m) => {
          const own = m.userId === p.me;
          const time = clockTime(m.createdAt);
          return (
            <Bubble
              key={m.id}
              m={m}
              own={own}
              status={
                own && isReadByOther(m, p.otherLastReadAt)
                  ? `${time} · read`
                  : time
              }
            />
          );
        })}
        {p.pending.map((x) => (
          <div key={x.message.id} className="chat-pending">
            <Bubble
              m={x.message}
              own
              status={
                x.status === "sending" ? "Sending…" : (x.error ?? "Not sent.")
              }
            />
            {x.status === "failed" && (
              <span className="chat-actions">
                <button
                  type="button"
                  className="lk"
                  onClick={() => p.onRetry(x.message.id)}
                >
                  Retry
                </button>
                <button
                  type="button"
                  className="lk quiet"
                  onClick={() => p.onDiscard(x.message.id)}
                >
                  Delete
                </button>
              </span>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      {p.readOnly ? (
        <p className="chat-readonly" role="status">
          {p.readOnly}
        </p>
      ) : (
        <form
          className="chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            c.onSend();
          }}
        >
          {p.notice && (
            <p className="hint" role="status">
              {p.notice}
            </p>
          )}
          {(c.link || c.photo) && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {c.photo && (
                <span className="chip">
                  Photo · {c.photo}
                  <button
                    type="button"
                    className="ibtn"
                    aria-label="Remove photo"
                    onClick={c.onRemovePhoto}
                  >
                    <IconX size={14} />
                  </button>
                </span>
              )}
              {c.link && (
                <span className="chip">
                  {linkLabel(c.link.kind)} · {c.link.title}
                  <button
                    type="button"
                    className="ibtn"
                    aria-label="Remove link"
                    onClick={c.onRemoveLink}
                  >
                    <IconX size={14} />
                  </button>
                </span>
              )}
            </div>
          )}
          {c.error && (
            <p className="err" role="alert">
              {c.error}
            </p>
          )}
          <div className="chat-row">
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              aria-label="Photo file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) c.onPhoto(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="ibtn"
              aria-label="Add a photo"
              onClick={() => file.current?.click()}
            >
              <IconPlus />
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={c.onPickLink}
            >
              Send a workout, plan or form
            </button>
            <label style={{ flex: 1, display: "flex" }}>
              <span className="sr-only">{c.placeholder}</span>
              <input
                className="chat-input"
                value={c.text}
                placeholder={c.placeholder}
                maxLength={2100}
                onChange={(e) => c.onText(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="btn v sm"
              disabled={c.disabled}
              aria-label="Send"
            >
              <IconSend size={16} />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

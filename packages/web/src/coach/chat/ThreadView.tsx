import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { IconForm, IconLanguage, IconPlus, IconSend, IconX } from "../ui/icons";
import {
  clockTime,
  isReadByOther,
  linkHref,
  linkLabel,
  type ChatLink,
  type ChatMessage,
  type LinkKind,
  type PendingMessage,
  leaveDraft,
  QUICK_TEXT_REPLIES,
} from "./chatModel";
import type {
  MessageTranslation,
  TranslationLines,
} from "./useTranslationLines";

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
    /** Open the link picker; `only` limits it to one kind. */
    onPickLink(only?: LinkKind): void;
    onRemoveLink(): void;
    onRemovePhoto(): void;
    onSend(): void;
    /**
     * C6a quick replies above the composer (Messages only; the client's
     * Messages tab, C3.6a, has none). `resourcesHref` is where "Send a
     * resource" goes.
     */
    quickReplies?: { resourcesHref: string } | null;
  };
  onRetry(id: string): void;
  onDiscard(id: string): void;
  /** PER-246: the lines under translated messages. Absent: there are none. */
  translations?: TranslationLines;
}

function LinkCard({ link }: { link: ChatLink }) {
  // Renders again when the language changes.
  useT();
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

/**
 * W1: the quiet line under a message's text, "Translated from German · Show
 * original", or "Couldn’t translate yet · Try again" under the original.
 */
function TranslationLine({
  line,
  onToggleOriginal,
  onTryAgain,
}: {
  line: MessageTranslation;
  onToggleOriginal(): void;
  onTryAgain(): void;
}) {
  const t = useT();
  const failed = line.kind === "failed";
  return (
    <span className="chat-translation">
      <IconLanguage size={14} />
      <span>
        {failed
          ? t("webCoachTools:chat.translation.failed")
          : line.showsOriginal
            ? t(
                `webCoachTools:chat.translation.original.${line.from ?? "other"}`,
              )
            : t(`webCoachTools:chat.translation.from.${line.from ?? "other"}`)}
      </span>
      <span aria-hidden="true" className="dot">
        ·
      </span>
      <button
        type="button"
        disabled={failed && line.asking}
        onClick={failed ? onTryAgain : onToggleOriginal}
      >
        {failed
          ? t("common:tryAgain")
          : line.showsOriginal
            ? t("webCoachTools:chat.translation.showTranslation")
            : t("webCoachTools:chat.translation.showOriginal")}
      </button>
    </span>
  );
}

function Bubble({
  m,
  own,
  status,
  translations,
}: {
  m: ChatMessage;
  own: boolean;
  status: string;
  translations?: TranslationLines;
}) {
  const t = useT();
  const line = translations?.byId.get(m.id);
  const text =
    line?.kind === "translated" && !line.showsOriginal ? line.text : m.text;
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
            <img
              key={i}
              src={a.url}
              alt={t("webCoachTools:chat.photo")}
              className="chat-photo"
            />
          ) : (
            <span key={i} className="chat-link">
              {t("webCoachTools:chat.photo")}
            </span>
          )
        ) : (
          <LinkCard key={i} link={a.link} />
        ),
      )}
      {text && <span className="chat-text">{text}</span>}
      {line && translations && (
        <TranslationLine
          line={line}
          onToggleOriginal={() => translations.onToggleOriginal(m.id)}
          onTryAgain={() => translations.onTryAgain(m.id)}
        />
      )}
      <span className="mono chat-time">{status}</span>
    </div>
  );
}

export function ThreadView(p: ThreadViewProps) {
  const t = useT();
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [attaching, setAttaching] = useState(false);
  // The Attach menu closes when a click or focus lands outside the row.
  useEffect(() => {
    if (!attaching) return;
    const close = (e: Event) => {
      if (!row.current?.contains(e.target as Node)) setAttaching(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, [attaching]);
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
            {p.loading
              ? t("webCoachTools:chat.loadingMessages")
              : t("webCoachTools:chat.sayHello")}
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
              translations={p.translations}
              status={
                own && isReadByOther(m, p.otherLastReadAt)
                  ? t("webCoachTools:chat.read", { time })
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
                x.status === "sending"
                  ? t("webCoachTools:say.sending")
                  : (x.error ?? t("webCoachTools:chat.notSent"))
              }
            />
            {x.status === "failed" && (
              <span className="chat-actions">
                <button
                  type="button"
                  className="lk"
                  onClick={() => p.onRetry(x.message.id)}
                >
                  {t("common:retry")}
                </button>
                <button
                  type="button"
                  className="lk quiet"
                  onClick={() => p.onDiscard(x.message.id)}
                >
                  {t("common:delete")}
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
                  {t("webCoachTools:chat.photo")} · {c.photo}
                  <button
                    type="button"
                    className="ibtn"
                    aria-label={t("webCoachTools:chat.removePhoto")}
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
                    aria-label={t("webCoachTools:chat.removeLink")}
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
          {c.quickReplies && (
            <div
              className="chat-quick"
              aria-label={t("webCoachTools:chat.quickReplies")}
            >
              {QUICK_TEXT_REPLIES.map((key) => {
                const reply = t(key);
                return (
                  <button
                    key={key}
                    type="button"
                    className="chip"
                    onClick={() => {
                      // Never wipe what the coach typed: the reply goes first.
                      c.onText(c.text.trim() ? `${reply} ${c.text}` : reply);
                      input.current?.focus();
                    }}
                  >
                    {reply}
                  </button>
                );
              })}
              <button
                type="button"
                className="chip"
                onClick={() => c.onPickLink("workout")}
              >
                {t("webCoachTools:chat.send.workout")}
              </button>
              <Link
                className="chip"
                to={c.quickReplies.resourcesHref}
                onClick={(e) => {
                  // Leaving unmounts the thread, so ask before a draft goes.
                  // A modifier or non-left click opens a new tab instead
                  // (React Router leaves it to the browser): nothing is lost.
                  const leaves =
                    e.button === 0 &&
                    !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
                  const draft = leaves && (c.text.trim() || c.photo || c.link);
                  if (draft && !window.confirm(leaveDraft())) {
                    e.preventDefault();
                  }
                }}
              >
                {t("webCoachTools:chat.sendResource")}
              </Link>
            </div>
          )}
          <div
            ref={row}
            className="chat-row"
            onKeyDown={(e) => {
              if (e.key === "Escape") setAttaching(false);
            }}
          >
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              aria-label={t("webCoachTools:chat.photoFile")}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) c.onPhoto(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="ibtn"
              aria-label={t("webCoachTools:chat.attach")}
              aria-haspopup="menu"
              aria-expanded={attaching}
              onClick={() => setAttaching((open) => !open)}
            >
              <IconPlus />
            </button>
            {attaching && (
              <div
                className="chat-attach"
                role="menu"
                aria-label={t("webCoachTools:chat.attach")}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAttaching(false);
                    file.current?.click();
                  }}
                >
                  {t("webCoachTools:chat.photo")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAttaching(false);
                    c.onPickLink();
                  }}
                >
                  {t("webCoachTools:chat.attachOther")}
                </button>
              </div>
            )}
            <label className="chat-field">
              <span className="sr-only">{c.placeholder}</span>
              <input
                ref={input}
                className="chat-input"
                value={c.text}
                placeholder={c.placeholder}
                maxLength={2100}
                onChange={(e) => c.onText(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="ibtn chat-send"
              disabled={c.disabled}
              aria-label={t("webCoachTools:say.send")}
            >
              <IconSend size={16} />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

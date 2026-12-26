import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router";
import type { WorkoutLink } from "../clients/workout/openClientWorkout";
import { useT } from "@/lib/useT";
import { IconDumbbell, IconForm, IconPlus, IconSend, IconX } from "../ui/icons";
import { NotTranslatedLine, TranslationLine } from "../ui/TranslationLine";
import {
  workoutLine,
  type ChatLink,
  type ExerciseNameOf,
  type LinkKind,
} from "./chatLink";
import {
  clockTime,
  isReadByOther,
  linkHref,
  linkLabel,
  type ChatMessage,
  type PendingMessage,
  leaveDraft,
  QUICK_TEXT_REPLIES,
  WORKOUT_TEXT_REPLIES,
  workoutQuestion,
} from "./chatModel";
import type { TranslationLines } from "./useTranslationLines";

/**
 * One conversation (C6a centre, C3.6a; PER-136): bubbles (the coach's in
 * violet), photos, link cards, read state, then the composer. Messages not
 * yet confirmed show "Sending…"; a refused one says why with Retry and
 * Delete. A frozen thread (coaching ended, C9d) is read-only.
 */
/**
 * Where a client's workout goes (PER-262): "Change this workout" opens the
 * editor; a finished one opens itself.
 */
export type WorkoutGoTo = { kind: "change" | "open" } & WorkoutLink;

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
  /** An exercise's name in the coach's language. */
  exerciseNameOf: ExerciseNameOf;
  /** `words` is the message as the coach is reading it. */
  workoutGoTo(
    m: ChatMessage,
    link: ChatLink,
    words: string,
  ): WorkoutGoTo | null;
}

/** A workout's tile, name and line, in a message and above the box. */
function WorkoutBody({
  link,
  nameOf,
}: {
  link: ChatLink;
  nameOf: ExerciseNameOf;
}) {
  const line = workoutLine(link, nameOf);
  return (
    <>
      <span className="chat-workout-tile" aria-hidden="true">
        <IconDumbbell size={16} />
      </span>
      <span className="chat-workout-text">
        <b>{link.title}</b>
        {line && <span>{line}</span>}
      </span>
    </>
  );
}

const isWorkout = (link: ChatLink) =>
  link.kind === "workout" || link.kind === "finished_workout";

function LinkCard({
  link,
  nameOf,
  asked,
  open,
  onLeave,
}: {
  link: ChatLink;
  nameOf: ExerciseNameOf;
  /** The client sent it: always the workout card. */
  asked: boolean;
  /** A finished workout to open. */
  open: WorkoutLink | null;
  onLeave(e: MouseEvent): void;
}) {
  const t = useT();
  // A plain "Send a workout" keeps the card it has always had.
  if (isWorkout(link) && (asked || workoutLine(link, nameOf))) {
    const body = <WorkoutBody link={link} nameOf={nameOf} />;
    return open ? (
      <Link
        to={open.to}
        state={open.state}
        className="chat-workout"
        aria-label={t("webCoachTools:chat.workout.open", {
          workout: link.title,
        })}
        onClick={onLeave}
      >
        {body}
      </Link>
    ) : (
      <span className="chat-workout">{body}</span>
    );
  }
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

const openOnly = (g: WorkoutGoTo | null | undefined) =>
  g?.kind === "open" ? g : null;

function Bubble({
  m,
  own,
  status,
  translations,
  nameOf,
  goTo,
  onLeave,
}: {
  m: ChatMessage;
  own: boolean;
  status: string;
  translations?: TranslationLines;
  nameOf: ExerciseNameOf;
  goTo?: ThreadViewProps["workoutGoTo"];
  onLeave(e: MouseEvent): void;
}) {
  const t = useT();
  const line = translations?.byId.get(m.id);
  const text =
    line?.kind === "translated" && !line.showsOriginal ? line.text : m.text;
  if (m.system) {
    return <div className="chat-system">{m.text}</div>;
  }
  const change = m.attachments
    .map((a) => (a.type === "link" ? goTo?.(m, a.link, text) : null))
    .find((g) => g?.kind === "change");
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
          <LinkCard
            key={i}
            link={a.link}
            nameOf={nameOf}
            asked={!own}
            open={openOnly(goTo?.(m, a.link, text))}
            onLeave={onLeave}
          />
        ),
      )}
      {text && <span className="chat-text">{text}</span>}
      {line?.kind === "off" && <NotTranslatedLine />}
      {line && line.kind !== "off" && translations && (
        <TranslationLine
          line={line}
          onToggleOriginal={() => translations.onToggleOriginal(m.id)}
          onTryAgain={() => translations.onTryAgain(m.id)}
        />
      )}
      {change && (
        <Link
          to={change.to}
          state={change.state}
          className="btn v sm chat-change"
          onClick={onLeave}
        >
          {t("webCoachTools:chat.workout.changeThis")}
        </Link>
      )}
      <span className="mono chat-time">{status}</span>
    </div>
  );
}

export function ThreadView(p: ThreadViewProps) {
  const t = useT();
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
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
  const hasDraft = Boolean(c.text.trim() || c.photo || c.link);
  // Leaving unmounts the thread, so ask before a draft goes. A modifier or
  // non-left click opens a new tab instead (React Router leaves it to the
  // browser): nothing is lost.
  const askBeforeLeaving = (e: MouseEvent) => {
    const leaves =
      e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
    if (leaves && hasDraft && !window.confirm(leaveDraft())) e.preventDefault();
  };
  const newest = p.messages.at(-1);
  const asked = newest ? workoutQuestion(newest, p.me) !== null : false;
  // C13k: a changed workout sits in a row of its own above the box.
  const changed = c.link?.changes ? c.link : null;
  return (
    <div className="chat-thread">
      {p.translations?.notOn && (
        <p className="hint chat-not-on">
          {t("webCoachTools:chat.translation.notOn")}
        </p>
      )}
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
              nameOf={p.exerciseNameOf}
              goTo={p.workoutGoTo}
              onLeave={askBeforeLeaving}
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
              nameOf={p.exerciseNameOf}
              onLeave={askBeforeLeaving}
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
          {((c.link && !changed) || c.photo) && (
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
              {c.link && !changed && (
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
          {c.quickReplies && !changed && (
            <div
              className="chat-quick"
              aria-label={t("webCoachTools:chat.quickReplies")}
            >
              {(asked ? WORKOUT_TEXT_REPLIES : QUICK_TEXT_REPLIES).map(
                (key) => {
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
                },
              )}
              <button
                type="button"
                className="chip"
                onClick={() => c.onPickLink("workout")}
              >
                {t("webCoachTools:chat.send.workout")}
              </button>
              {!asked && (
                <Link
                  className="chip"
                  to={c.quickReplies.resourcesHref}
                  onClick={askBeforeLeaving}
                >
                  {t("webCoachTools:chat.sendResource")}
                </Link>
              )}
            </div>
          )}
          {changed && (
            <div className="chat-attached">
              <WorkoutBody link={changed} nameOf={p.exerciseNameOf} />
              <button
                type="button"
                className="ibtn"
                aria-label={t("webCoachTools:chat.workout.remove")}
                onClick={c.onRemoveLink}
              >
                <IconX size={16} />
              </button>
            </div>
          )}
          <div
            ref={row}
            className={changed ? "chat-row joined" : "chat-row"}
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
              {/* Grows with a longer message; Enter still sends. */}
              <textarea
                ref={input}
                rows={1}
                className="chat-input"
                value={c.text}
                placeholder={c.placeholder}
                maxLength={2100}
                onChange={(e) => c.onText(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key !== "Enter" ||
                    e.shiftKey ||
                    e.nativeEvent.isComposing
                  )
                    return;
                  e.preventDefault();
                  if (!c.disabled) e.currentTarget.form?.requestSubmit();
                }}
              />
            </label>
            <button
              type="submit"
              className={hasDraft ? "ibtn chat-send on" : "ibtn chat-send"}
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

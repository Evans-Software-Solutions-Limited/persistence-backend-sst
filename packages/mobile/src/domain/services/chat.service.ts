/**
 * Pure rules for coach–client messages (PER-136, APP-E1). No I/O: the
 * commands feed in what Stream and the cache hold, and the screens render
 * what comes out.
 */
import type { MyCoach } from "@/domain/models/myCoaching";
import {
  CHAT_MESSAGE_LIMIT,
  CHAT_TEXT_MAX,
  type ChatAttachment,
  type ChatChannel,
  type ChatLink,
  type ChatLinkKind,
  type ChatMessage,
  type ChatOutboxItem,
  type ChatParty,
  type ChatThread,
  type ChatTranslation,
} from "@/domain/models/chat";
import {
  isPrivateLink,
  linkFields,
  linkFromAttachment,
} from "@/domain/services/chatLink.service";
import { t, translator } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";

/** The translation on a Stream message if our server made it, else null. */
export type TranslationCheck = (
  message: { id: string; text: string },
  raw: unknown,
) => ChatTranslation | null;

/** The attachment type our link cards travel as in Stream. */
export const LINK_ATTACHMENT_TYPE = "persistence_link";

const LINK_LABEL: Record<ChatLinkKind, string> = {
  get meal_plan() {
    return t("together:chat.kind.plan");
  },
  get workout() {
    return t("together:chat.kind.workout");
  },
  get form() {
    return t("together:chat.kind.form");
  },
  get finished_workout() {
    return t("together:chat.kind.workout");
  },
};

export function linkKindLabel(kind: ChatLinkKind): string {
  return LINK_LABEL[kind];
}

/** The display name for the other person ("Your client" / "Your coach"). */
export function partyName(party: ChatParty, fallback: string): string {
  return party.name?.trim() || fallback;
}

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * The composer's prompt: "Message Priya", or "Message your coach" /
 * "Message your client" when the other person has no name yet (never
 * "Message Your" from the first word of the fallback).
 */
export function messagePrompt(
  party: ChatParty | null | undefined,
  role: "coach" | "athlete",
): string {
  const name = party?.name?.trim();
  if (name) return t("together:chat.new.to", { name: firstNameOf(name) });
  return role === "coach"
    ? t("together:chat.new.toClient")
    : t("together:chat.new.toCoach");
}

/** Coach: the "Priya’s week" button; "Client’s week" with no name. */
export function clientWeekLabel(party: ChatParty | null | undefined): string {
  const name = party?.name?.trim();
  return name
    ? t("together:chat.week", { name: firstNameOf(name) })
    : t("together:chat.weekUnnamed");
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    parts.length > 1
      ? `${parts[0]![0]}${parts[parts.length - 1]![0]}`
      : (parts[0]?.slice(0, 2) ?? "");
  return letters.toUpperCase() || "?";
}

// ─── Stream wire → our model ────────────────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const str = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;

function toIso(v: unknown): string | null {
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : v.toISOString();
  }
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function attachmentFrom(raw: unknown): ChatAttachment | null {
  if (!isRecord(raw)) return null;
  if (raw.type === "image") {
    const url = str(raw.image_url) ?? str(raw.asset_url) ?? str(raw.thumb_url);
    return url ? { type: "image", url } : null;
  }
  if (raw.type === LINK_ATTACHMENT_TYPE) {
    const link = linkFromAttachment(raw);
    return link && { type: "link", link };
  }
  return null;
}

/**
 * A Stream message (from the API or a websocket event) as our model. Deleted
 * messages, replies in threads and anything without an id or a sender are
 * left out (null).
 */
export function fromStreamMessage(
  raw: unknown,
  channelId: string,
  /** Gives back a translation only if it is ours. None: translation is off. */
  check: TranslationCheck | null = null,
): ChatMessage | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const user = isRecord(raw.user) ? raw.user : null;
  const userId = str(user?.id) ?? str(raw.user_id);
  const createdAt = toIso(raw.created_at);
  if (!id || !userId || !createdAt) return null;
  if (raw.type === "deleted" || raw.deleted_at) return null;
  if (str(raw.parent_id) && raw.show_in_channel !== true) return null;
  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments
        .map(attachmentFrom)
        .filter((a): a is ChatAttachment => a !== null)
    : [];
  const text = typeof raw.text === "string" ? raw.text : "";
  const translation = check?.({ id, text }, raw.translation) ?? null;
  return {
    id,
    channelId,
    userId,
    text,
    createdAt,
    attachments,
    ...(raw.type === "system" ? { system: true } : {}),
    ...(check
      ? { senderLanguage: user?.reads_german === true ? "de" : "en" }
      : {}),
    ...(translation ? { translation } : {}),
  };
}

/**
 * The Stream attachments for a message we send. A link from PER-262 goes
 * first, because the push template can only look at the first attachment.
 */
export function toStreamAttachments(
  link: ChatLink | null,
  imageUrl: string | null,
): Record<string, unknown>[] {
  const image = imageUrl ? [{ type: "image", image_url: imageUrl }] : [];
  if (!link) return image;
  const card = { type: LINK_ATTACHMENT_TYPE, ...linkFields(link) };
  return isPrivateLink(link) ? [card, ...image] : [...image, card];
}

// ─── Messages and the outbox ────────────────────────────────────────────────

const byTime = (a: { createdAt: string }, b: { createdAt: string }) =>
  a.createdAt.localeCompare(b.createdAt);

/**
 * Cached plus incoming messages, one per id (incoming wins), oldest first,
 * trimmed to the last `CHAT_MESSAGE_LIMIT`.
 */
export function mergeMessages(
  cached: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
  limit = CHAT_MESSAGE_LIMIT,
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of cached) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  const all = [...byId.values()].sort(byTime);
  return all.slice(Math.max(0, all.length - limit));
}

/**
 * A message that changed after it was sent (PER-246: its translation was
 * saved, or its text edited). It replaces the copy we hold and nothing else:
 * one we don't hold isn't added, and nothing becomes unread.
 */
export function replaceMessage(
  messages: readonly ChatMessage[],
  changed: ChatMessage,
): ChatMessage[] {
  return messages.map((m) => (m.id === changed.id ? changed : m));
}

export type TimelineStatus = "sent" | "pending" | "sending" | "failed";

export type TimelineItem = {
  message: ChatMessage;
  status: TimelineStatus;
  /** The outbox item behind a message not yet sent. */
  outbox: ChatOutboxItem | null;
  /** For own sent messages: the other person has read it. */
  read: boolean;
};

/** An outbox item shown as a message (its photo from the phone). */
export function outboxAsMessage(item: ChatOutboxItem): ChatMessage {
  const attachments: ChatAttachment[] = [];
  const image = item.uploadedImageUrl ?? item.localImageUri;
  if (image) attachments.push({ type: "image", url: image });
  if (item.link) attachments.push({ type: "link", link: item.link });
  return {
    id: item.id,
    channelId: item.channelId,
    userId: item.userId,
    text: item.text,
    createdAt: item.createdAt,
    attachments,
  };
}

export function isReadByOther(
  message: ChatMessage,
  otherLastReadAt: string | null,
): boolean {
  if (!otherLastReadAt) return false;
  return (
    new Date(otherLastReadAt).getTime() >= new Date(message.createdAt).getTime()
  );
}

/**
 * The thread as shown: Stream's messages, then this phone's unsent ones.
 * An outbox item that Stream already has (same id) shows once, as sent.
 */
export function timeline(
  messages: readonly ChatMessage[],
  outbox: readonly ChatOutboxItem[],
  channelId: string,
  myId: string,
  otherLastReadAt: string | null,
): TimelineItem[] {
  const ids = new Set(messages.map((m) => m.id));
  const sent: TimelineItem[] = messages.map((m) => ({
    message: m,
    status: "sent",
    outbox: null,
    read: m.userId === myId && isReadByOther(m, otherLastReadAt),
  }));
  const waiting: TimelineItem[] = outbox
    .filter((o) => o.channelId === channelId && !ids.has(o.id))
    .sort(byTime)
    .map((o) => ({
      message: outboxAsMessage(o),
      status: o.status,
      outbox: o,
      read: false,
    }));
  return [...sent, ...waiting];
}

/** Outbox items ready to send, oldest first. */
export function sendableOutbox(
  outbox: readonly ChatOutboxItem[],
): ChatOutboxItem[] {
  return outbox.filter((o) => o.status !== "failed").sort(byTime);
}

export type SendErrorKind = "duplicate" | "refused" | "retry";

/**
 * How a failed send is handled:
 * - `duplicate`: Stream already has a message with this id (an earlier send
 *   landed), so it counts as sent.
 * - `refused`: the thread is frozen, gone or not ours; it won't succeed by
 *   retrying, so the item waits for Retry or Delete.
 * - `retry`: no connection or a server hiccup; it stays queued.
 */
export function classifySendError(err: {
  status?: number | null;
  code?: number | string | null;
  message?: string | null;
}): SendErrorKind {
  const message = err.message ?? "";
  if (/already exists/i.test(message)) return "duplicate";
  const status = err.status ?? null;
  if (status === null || status === 0) return "retry";
  if (status === 429 || status >= 500) return "retry";
  if (/frozen/i.test(message)) return "refused";
  if (status >= 400) return "refused";
  return "retry";
}

const REFUSALS = ["ended", "retry"] as const;
const refusalInEnglish = (why: (typeof REFUSALS)[number]) =>
  translator("en")(`together:chat.refused.${why}`);

/**
 * Why a send was refused, saved with the message. It stays saved in English;
 * `refusedText` puts it in the reader's language under the message.
 */
export function refusedCopy(message: string | null | undefined): string {
  return refusalInEnglish(
    message && /frozen/i.test(message) ? "ended" : "retry",
  );
}

/** A saved refusal, in the language on screen. */
export function refusedText(saved: string): string {
  const why = REFUSALS.find((r) => refusalInEnglish(r) === saved);
  return why ? t(`together:chat.refused.${why}`) : saved;
}

// ─── Threads and the inbox ──────────────────────────────────────────────────

/** Stream's per-channel summary, as the transport reports it. */
export type ThreadSummary = {
  channelId: string;
  lastMessage: ChatMessage | null;
  unread: number;
  otherLastReadAt: string | null;
};

/**
 * The cached threads matched to the server's channel list. Threads the
 * server no longer lists are dropped (an athlete's ended coaching: access
 * stops at once), and their ids are returned so their messages and outbox
 * go too.
 */
export function reconcileThreads(
  cached: readonly ChatThread[],
  channels: readonly ChatChannel[],
): { threads: ChatThread[]; removed: string[] } {
  const byId = new Map(cached.map((t) => [t.channelId, t]));
  const listed = new Set(channels.map((c) => c.channelId));
  const threads = channels.map((c): ChatThread => {
    const hit = byId.get(c.channelId);
    return {
      ...c,
      lastMessage: hit?.lastMessage ?? null,
      unread: hit?.unread ?? 0,
      otherLastReadAt: hit?.otherLastReadAt ?? null,
    };
  });
  const removed = cached
    .map((t) => t.channelId)
    .filter((id) => !listed.has(id));
  return { threads, removed };
}

/** Stream's summaries laid over the threads (unknown channels ignored). */
export function applySummaries(
  threads: readonly ChatThread[],
  summaries: readonly ThreadSummary[],
): ChatThread[] {
  const byId = new Map(summaries.map((s) => [s.channelId, s]));
  return threads.map((t) => {
    const s = byId.get(t.channelId);
    if (!s) return t;
    return {
      ...t,
      lastMessage: s.lastMessage ?? t.lastMessage,
      unread: s.unread,
      otherLastReadAt: s.otherLastReadAt ?? t.otherLastReadAt,
    };
  });
}

/** A new message in a thread: last message, and unread unless it's open. */
export function applyIncoming(
  thread: ChatThread,
  message: ChatMessage,
  myId: string,
  isOpen: boolean,
): ChatThread {
  const newer =
    !thread.lastMessage || thread.lastMessage.createdAt <= message.createdAt;
  const fromOther = message.userId !== myId && !message.system;
  const repeat = thread.lastMessage?.id === message.id;
  return {
    ...thread,
    lastMessage: newer ? message : thread.lastMessage,
    unread: fromOther && !isOpen && !repeat ? thread.unread + 1 : thread.unread,
  };
}

/**
 * One line under the name in the inbox. `photoCaption` (the coach inbox,
 * C6c) puts "Photo · " in front of a photo's caption; elsewhere a caption
 * shows on its own.
 */
export function previewOf(
  message: ChatMessage | null,
  myId: string,
  opts: { photoCaption?: boolean } = {},
): string {
  if (!message) return t("together:chat.preview.none");
  const own = message.userId === myId;
  const text = message.text.trim();
  let body = text;
  if (!body) {
    const link = message.attachments.find((a) => a.type === "link");
    const image = message.attachments.some((a) => a.type === "image");
    body =
      link && link.type === "link"
        ? `${linkKindLabel(link.link.kind)} · ${link.link.title}`
        : image
          ? t("together:chat.photo")
          : t("together:chat.preview.message");
  } else if (
    opts.photoCaption &&
    message.attachments.some((a) => a.type === "image")
  ) {
    body = t("together:chat.preview.photo", { caption: text });
  }
  return own ? t("together:chat.preview.own", { message: body }) : body;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "11:40", "Yest.", "Mon", "28 Oct" (C6 inbox). */
export function listTime(iso: string | null, now: Date): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const startOf = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (days === 1) return t("together:chat.yesterday");
  if (days < 7)
    return d.toLocaleDateString(displayLocale("en-US"), { weekday: "short" });
  const locale = displayLocale();
  // English keeps "28 Oct" and "3 Sep"; en-GB would write "3 Sept".
  return locale
    ? d.toLocaleDateString(locale, { day: "numeric", month: "short" })
    : `${d.getDate()} ${d.toLocaleDateString("en-US", { month: "short" })}`;
}

/** "11:52" under a bubble. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export type InboxFilter = "all" | "unread";

export type InboxRow = {
  channelId: string;
  relationshipId: string;
  otherPartyId: string;
  name: string;
  initials: string;
  preview: string;
  time: string;
  unread: number;
  frozen: boolean;
  /** This phone has messages waiting to send in it. */
  waiting: boolean;
};

/**
 * The inbox (C6a/c): newest activity first, unread in bold. Searches the
 * name and the last message; the Unread chip keeps only unread threads.
 */
export function inboxRows(
  threads: readonly ChatThread[],
  outbox: readonly ChatOutboxItem[],
  myId: string,
  opts: { filter: InboxFilter; query: string; now: Date; fallbackName: string },
): InboxRow[] {
  const q = opts.query.trim().toLowerCase();
  const rows = threads.map((t) => {
    const mine = outbox.filter((o) => o.channelId === t.channelId).sort(byTime);
    const lastOut = mine[mine.length - 1];
    const last =
      lastOut && (!t.lastMessage || lastOut.createdAt > t.lastMessage.createdAt)
        ? outboxAsMessage(lastOut)
        : t.lastMessage;
    const name = partyName(t.otherParty, opts.fallbackName);
    return {
      row: {
        channelId: t.channelId,
        relationshipId: t.relationshipId,
        otherPartyId: t.otherParty.id,
        name,
        initials: initialsOf(name),
        preview: previewOf(last, myId, { photoCaption: true }),
        time: listTime(last?.createdAt ?? null, opts.now),
        unread: t.unread,
        frozen: t.state === "frozen",
        waiting: mine.length > 0,
      },
      at: last?.createdAt ?? "",
    };
  });
  return rows
    .filter(({ row }) => opts.filter === "all" || row.unread > 0)
    .filter(
      ({ row }) =>
        !q ||
        row.name.toLowerCase().includes(q) ||
        row.preview.toLowerCase().includes(q),
    )
    .sort(
      (a, b) =>
        b.at.localeCompare(a.at) || a.row.name.localeCompare(b.row.name),
    )
    .map(({ row }) => row);
}

/** Threads with something unread (the Messages badge, C2). */
export function unreadThreadCount(threads: readonly ChatThread[]): number {
  return threads.filter((t) => t.unread > 0).length;
}

/**
 * PER-242: the unread messages an athlete has from the coaches they have now,
 * shown on Train and on its Plan tab. A thread they can't open from Plan (the
 * coaching ended, or that coach turned Messages off) isn't counted, so the
 * number can always be cleared.
 */
export function unreadFromCoaches(
  threads: readonly ChatThread[],
  coaches: readonly MyCoach[],
): number {
  const open = new Set(
    coaches
      .filter((c) => c.features?.messages !== false)
      .map((c) => c.trainerId),
  );
  return threads
    .filter((t) => open.has(t.otherParty.id))
    .reduce((n, t) => n + t.unread, 0);
}

export type ComposerAccess = { canSend: boolean; notice: string | null };

/**
 * Whether the composer shows. A frozen thread is read-only for the coach
 * (C9d); the athlete never sees one (it isn't listed).
 */
export function composerAccess(thread: ChatThread | null): ComposerAccess {
  if (!thread) {
    return {
      canSend: false,
      notice: t("together:chat.unavailable"),
    };
  }
  if (thread.state === "frozen") {
    return {
      canSend: false,
      notice: t("together:chat.coachingEnded"),
    };
  }
  return { canSend: true, notice: null };
}

/** A draft worth sending: some text, a photo or a link, within the limit. */
export function isSendable(draft: {
  text: string;
  link: ChatLink | null;
  imageUri: string | null;
}): boolean {
  const text = draft.text.trim();
  if (text.length > CHAT_TEXT_MAX) return false;
  return text.length > 0 || draft.link !== null || draft.imageUri !== null;
}

/** Links and photos shared in a thread, newest first (C6a / C3.6a side). */
export function sharedItems(
  messages: readonly ChatMessage[],
): { messageId: string; attachment: ChatAttachment; createdAt: string }[] {
  return messages
    .flatMap((m) =>
      m.attachments.map((a) => ({
        messageId: m.id,
        attachment: a,
        createdAt: m.createdAt,
      })),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ─── Coach iPhone inbox and thread (C6c / C6d, PER-192) ─────────────────────

/**
 * C6d quick replies. These two fill the message box so the coach can edit
 * before sending; the row adds "Send a workout" (the workout picker). The
 * same two as coach web (PER-207).
 */
export const quickTextReplies = () => [
  t("together:chat.quick.moved"),
  t("together:chat.quick.seeYou"),
];

/** The two that answer a client's question about a workout (C14i). */
export const workoutQuestionReplies = () => [
  t("together:chat.workout.good"),
  t("together:chat.workout.look"),
];

/**
 * The message box after a quick reply: the reply alone when the box is
 * empty (spaces count as empty), otherwise the reply in front of what the
 * coach has typed, so nothing typed is lost.
 */
export function withQuickReply(current: string, reply: string): string {
  const typed = current.trim();
  return typed ? `${reply} ${typed}` : reply;
}

export type AvatarTone = { bg: string; fg: string };

/** The C6c avatar tints: blue, violet, green, orange and grey. */
export const AVATAR_TONES: readonly AvatarTone[] = [
  { bg: "rgba(96,165,250,0.16)", fg: "#93C5FD" },
  { bg: "rgba(167,139,250,0.16)", fg: "#C4B5FD" },
  { bg: "rgba(52,211,153,0.14)", fg: "#6EE7B7" },
  { bg: "rgba(251,146,60,0.14)", fg: "#FDBA74" },
  { bg: "#232735", fg: "#C2C2CE" },
];

/** One person always gets the same tint (a small hash of their id). */
export function avatarTone(id: string): AvatarTone {
  return AVATAR_TONES[avatarToneIndex(id)]!;
}

/** Which of the five tints a person gets, for `useAvatarTones()`. */
export function avatarToneIndex(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % AVATAR_TONES.length;
}

export type NewMessageTarget = {
  channelId: string;
  otherPartyId: string;
  name: string;
  initials: string;
};

/**
 * C6c "New message" (+): the clients the coach can write to now. Every
 * coaching relationship already has its own thread, so this lists the
 * active ones by name. A thread whose coaching ended is read-only (C9d)
 * and isn't offered.
 */
export function newMessageTargets(
  threads: readonly ChatThread[],
  fallbackName: string,
): NewMessageTarget[] {
  return threads
    .filter((t) => t.state === "active")
    .map((t) => {
      const name = partyName(t.otherParty, fallbackName);
      return {
        channelId: t.channelId,
        otherPartyId: t.otherParty.id,
        name,
        initials: initialsOf(name),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

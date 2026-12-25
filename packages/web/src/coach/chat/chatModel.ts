/**
 * Coach–client messages on the web (PER-136, canvas C6a / C3.6a). Pure
 * rules: Stream's wire shapes in, what the screens show out. The phone app
 * has the same rules (packages/mobile chat.service.ts).
 */
import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import { weekdayName } from "../lib/schedule";
import { linkFields, linkFromAttachment, type ChatLink } from "./chatLink";

export const CHAT_CHANNEL_TYPE = "coaching";
export const CHAT_TEXT_MAX = 2000;
export const CHAT_MESSAGE_LIMIT = 100;
export const LINK_ATTACHMENT_TYPE = "persistence_link";

export type ChatAttachment =
  | { type: "image"; url: string }
  | { type: "link"; link: ChatLink };

/**
 * Our translation of a message for the person reading it (PER-246). Only ever
 * set once its signature has been checked.
 */
export interface ChatTranslation {
  /** `not_needed` and `too_long` have no `text`: only the original shows. */
  status: "translated" | "not_needed" | "too_long";
  /** The language it is for. */
  language: string;
  /** What the message was written in, when known. */
  sourceLanguage: string | null;
  text: string | null;
}

export interface ChatMessage {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
  attachments: ChatAttachment[];
  system?: boolean;
  /**
   * The sender's app language (PER-246). Missing on a message read while
   * translation was off: nobody knows whether it needs translating.
   */
  senderLanguage?: "de" | "en";
  translation?: ChatTranslation;
}

/** Stream's read state and last message for one channel. */
export interface ThreadSummary {
  channelId: string;
  lastMessage: ChatMessage | null;
  unread: number;
  otherLastReadAt: string | null;
}

/** A message sent from this page that Stream hasn't confirmed. */
export interface PendingMessage {
  message: ChatMessage;
  status: "sending" | "failed";
  error: string | null;
  /** What to resend (same id: Stream keeps one message per id). */
  link: ChatLink | null;
  imageUrl: string | null;
}

const LINK_LABEL = {
  meal_plan: "webCoachTools:say.mealPlan",
  workout: "webCoachTools:say.workout",
  form: "webCoachTools:chat.formLink",
  finished_workout: "webCoachTools:say.workout",
} as const satisfies Record<ChatLink["kind"], string>;

export const linkLabel = (kind: ChatLink["kind"]) => t(LINK_LABEL[kind]);

/**
 * C6a quick replies (PER-207). These two fill the message box so the coach
 * can edit before sending; the composer adds "Send a workout" (the workout
 * picker) and "Send a resource" (the client's Resources tab, where
 * resources are shared). The text goes to the client as the coach sees it,
 * so it is in the coach's language.
 */
export const QUICK_TEXT_REPLIES = [
  "webCoachTools:chat.quickMoved",
  "webCoachTools:chat.quickSee",
] as const;

/** The two for a client's question about a workout (C13j). */
export const WORKOUT_TEXT_REPLIES = [
  "webCoachTools:chat.workout.good",
  "webCoachTools:chat.workout.look",
] as const;

/** What a client asks about in this message, if it is about a workout. */
export function workoutQuestion(m: ChatMessage, me: string): ChatLink | null {
  if (m.userId === me) return null;
  for (const a of m.attachments) {
    if (a.type === "link" && a.link.kind === "workout") return a.link;
  }
  return null;
}

/** Asked before "Send a resource" leaves a thread with an unsent draft. */
export const leaveDraft = () => t("webCoachTools:chat.leaveDraft");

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
    const url = str(raw.image_url) ?? str(raw.thumb_url);
    return url ? { type: "image", url } : null;
  }
  if (raw.type === LINK_ATTACHMENT_TYPE) {
    const link = linkFromAttachment(raw);
    return link && { type: "link", link };
  }
  return null;
}

/** A Stream message as ours; deleted, thread replies and broken ones: null. */
export function fromStreamMessage(raw: unknown): ChatMessage | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const user = isRecord(raw.user) ? raw.user : null;
  const userId = str(user?.id) ?? str(raw.user_id);
  const createdAt = toIso(raw.created_at);
  if (!id || !userId || !createdAt) return null;
  if (raw.type === "deleted" || raw.deleted_at) return null;
  if (str(raw.parent_id) && raw.show_in_channel !== true) return null;
  return {
    id,
    userId,
    text: typeof raw.text === "string" ? raw.text : "",
    createdAt,
    attachments: Array.isArray(raw.attachments)
      ? raw.attachments
          .map(attachmentFrom)
          .filter((a): a is ChatAttachment => a !== null)
      : [],
    ...(raw.type === "system" ? { system: true } : {}),
  };
}

export function toStreamAttachments(
  link: ChatLink | null,
  imageUrl: string | null,
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  if (imageUrl) out.push({ type: "image", image_url: imageUrl });
  if (link) {
    const fields = { type: LINK_ATTACHMENT_TYPE, ...linkFields(link) };
    // The push template reads the first attachment (PER-262).
    if (link.changes) out.unshift(fields);
    else out.push(fields);
  }
  return out;
}

/** Messages by id (newer wins), oldest first, the last `limit`. */
export function mergeMessages(
  a: readonly ChatMessage[],
  b: readonly ChatMessage[],
  limit = CHAT_MESSAGE_LIMIT,
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of [...a, ...b]) byId.set(m.id, m);
  const all = [...byId.values()].sort((x, y) =>
    x.createdAt.localeCompare(y.createdAt),
  );
  return all.slice(Math.max(0, all.length - limit));
}

export function isReadByOther(m: ChatMessage, otherLastReadAt: string | null) {
  return (
    !!otherLastReadAt &&
    new Date(otherLastReadAt).getTime() >= new Date(m.createdAt).getTime()
  );
}

/** "You: …", or what a photo / link message is. */
export function previewOf(m: ChatMessage | null, me: string): string {
  if (!m) return t("webCoachTools:chat.noMessages");
  let body = m.text.trim();
  if (!body) {
    const link = m.attachments.find((a) => a.type === "link");
    body =
      link?.type === "link"
        ? `${linkLabel(link.link.kind)} · ${link.link.title}`
        : m.attachments.some((a) => a.type === "image")
          ? t("webCoachTools:chat.photo")
          : t("webCoachTools:chat.message");
  } else {
    // "Upper B: could do with a different…" (C13j).
    const about = m.attachments.find(
      (a) =>
        a.type === "link" &&
        (a.link.kind === "workout" || a.link.kind === "finished_workout"),
    );
    if (about?.type === "link" && m.userId !== me)
      body = t("webCoachTools:chat.workout.preview", {
        workout: about.link.title,
        text: body,
      });
  }
  return m.userId === me ? t("webCoachTools:chat.youSaid", { body }) : body;
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "11:40", "Yest.", "Mon", "28 Oct" (C6a list). */
export function listTime(iso: string | null, now: Date): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days <= 0) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (days === 1) return t("webCoachTools:chat.yesterdayShort");
  if (days < 7) return weekdayName(d.getDay() || 7, "abbr");
  const locale = displayLocale();
  return locale === undefined
    ? `${d.getDate()} ${MONTHS[d.getMonth()]}`
    : d.toLocaleDateString(locale, { day: "numeric", month: "short" });
}

export function clockTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Duplicate id → already sent; 4xx → refused; else try again. */
export function sendErrorKind(err: {
  status?: number | null;
  message?: string;
}): "duplicate" | "refused" | "retry" {
  const message = err.message ?? "";
  if (/already exists/i.test(message)) return "duplicate";
  const status = err.status ?? 0;
  if (status === 0 || status === 429 || status >= 500) return "retry";
  return status >= 400 ? "refused" : "retry";
}

export function sendErrorCopy(err: { message?: string }): string {
  return /frozen/i.test(err.message ?? "")
    ? t("webCoachTools:chat.notSentEnded")
    : t("webCoachTools:chat.notSent");
}

/** Links and photos in a thread, newest first ("Shared in this chat"). */
export function sharedItems(messages: readonly ChatMessage[]) {
  return messages
    .flatMap((m) =>
      m.attachments.map((a, i) => ({
        key: `${m.id}-${i}`,
        attachment: a,
        createdAt: m.createdAt,
      })),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** The line above the composer for a connection state (null when fine). */
export function composerNotice(status: string): string | null {
  switch (status) {
    case "offline":
      return t("webCoachTools:chat.offline");
    case "not_configured":
      return t("webCoachTools:chat.notConfigured");
    case "error":
      return t("webCoachTools:chat.couldntConnect");
    case "connecting":
      return t("webCoachTools:chat.connecting");
    default:
      return null;
  }
}

/** Where a link opens on the web (forms only, so far). */
export function linkHref(link: ChatLink): string | null {
  return link.kind === "form"
    ? `/coach/library/forms/${encodeURIComponent(link.id)}`
    : null;
}

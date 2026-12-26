/**
 * Pure rules for translated coach–client messages (PER-246, canvas M1–M7).
 *
 * The server saves a translation on the Stream message, beside the original,
 * and signs it. The Stream adapter checks that signature as messages arrive,
 * so `ChatMessage.translation` is always ours: anything else on the message
 * never gets this far.
 */
import type { Language } from "@persistence/i18n";
import type { ChatMessage, ChatTranslation } from "@/domain/models/chat";

/**
 * How long a new message may wait for its translation before the line under it
 * says "Couldn’t translate yet". Most arrive within a few seconds.
 */
export const TRANSLATION_GRACE_MS = 15_000;

/** What a message carries before its signature is checked. */
export type TranslationClaim = ChatTranslation & { signature: string };

const STATUSES: readonly string[] = ["translated", "not_needed", "too_long"];

const textOrNull = (v: unknown): string | null =>
  typeof v === "string" ? v : null;

/** Stream's `translation` field, or null if it isn't shaped like one of ours. */
export function readTranslationClaim(raw: unknown): TranslationClaim | null {
  if (typeof raw !== "object" || raw === null) return null;
  const t = raw as Record<string, unknown>;
  if (
    typeof t.status !== "string" ||
    !STATUSES.includes(t.status) ||
    typeof t.language !== "string" ||
    typeof t.signature !== "string"
  ) {
    return null;
  }
  return {
    status: t.status as ChatTranslation["status"],
    language: t.language,
    sourceLanguage: textOrNull(t.sourceLanguage),
    text: textOrNull(t.text),
    signature: t.signature,
  };
}

/**
 * The exact text the server signs: `signedPayload` in core's
 * `chat/messageTranslation.ts`. Both must build the same string.
 */
export function signedTranslationPayload(
  message: { id: string; text: string },
  t: ChatTranslation,
): string {
  return JSON.stringify([
    "chat-translation-v1",
    message.id,
    message.text,
    t.status,
    t.language,
    t.sourceLanguage,
    t.text,
  ]);
}

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;

/** Whether there is anything to translate (core's `hasWords`). */
export function hasWords(text: string): boolean {
  return /\p{L}/u.test(text.replace(LINK, " ").replace(/[@#]\S+/g, " "));
}

/** What the line under a message says; null when there is no line. */
export type TranslationLine =
  /** `from` is null when the language isn't one we have a name for. */
  | { kind: "translated"; text: string; from: Language | null }
  /** The original shows, with "Try again". */
  | { kind: "failed" }
  /** The client hasn't turned translation on. Nothing to press. */
  | { kind: "off" };

export type TranslationReader = {
  myId: string;
  /** The language on screen. */
  language: Language;
  /**
   * Translation is on, we're connected and the coaching is active, so asking
   * again can work.
   */
  canAsk: boolean;
  /**
   * PER-246 H1–H11: the client has agreed to translation. Without it, every
   * message shows as it was written.
   */
  agreed: boolean;
  /**
   * When they agreed, if we know. Messages already in the chat then wait for
   * their translations from that moment, not from when they were sent.
   */
  agreedAt: number | null;
  /** The coach's side, not agreed: say so under the client's messages (H9). */
  saysNotTranslated: boolean;
  now: number;
};

/** The other person wrote it in another language. */
function inAnotherLanguage(m: ChatMessage, r: TranslationReader): boolean {
  return (
    m.userId !== r.myId &&
    !m.system &&
    m.senderLanguage !== undefined &&
    m.senderLanguage !== r.language &&
    hasWords(m.text)
  );
}

/** The other person's message, waiting for a translation it should have. */
const needsTranslation = (m: ChatMessage, r: TranslationReader): boolean =>
  r.canAsk &&
  r.agreed &&
  m.translation?.language !== r.language &&
  inAnotherLanguage(m, r);

const waitLeft = (m: ChatMessage, r: TranslationReader) =>
  Math.max(new Date(m.createdAt).getTime(), r.agreedAt ?? 0) +
  TRANSLATION_GRACE_MS -
  r.now;

export function translationLine(
  m: ChatMessage,
  r: TranslationReader,
): TranslationLine | null {
  if (m.userId === r.myId || m.system) return null;
  if (!r.agreed) {
    return r.saysNotTranslated && inAnotherLanguage(m, r)
      ? { kind: "off" }
      : null;
  }
  const t = m.translation;
  if (t?.language === r.language) {
    if (t.status !== "translated" || !t.text) return null;
    const from =
      t.sourceLanguage === "de" || t.sourceLanguage === "en"
        ? t.sourceLanguage
        : null;
    return { kind: "translated", text: t.text, from };
  }
  return needsTranslation(m, r) && waitLeft(m, r) <= 0
    ? { kind: "failed" }
    : null;
}

/** Milliseconds until the next line is due, or null if none is waiting. */
export function nextLineIn(
  messages: readonly ChatMessage[],
  r: TranslationReader,
): number | null {
  const waits = messages
    .filter((m) => needsTranslation(m, r))
    .map((m) => waitLeft(m, r))
    .filter((ms) => ms > 0);
  return waits.length > 0 ? Math.min(...waits) : null;
}

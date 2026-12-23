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
function hasWords(text: string): boolean {
  return /\p{L}/u.test(text.replace(LINK, " ").replace(/[@#]\S+/g, " "));
}

/** What the line under a message says; null when there is no line. */
export type TranslationLine =
  /** `from` is null when the language isn't one we have a name for. */
  | { kind: "translated"; text: string; from: Language | null }
  /** The original shows, with "Try again". */
  | { kind: "failed" };

export type TranslationReader = {
  myId: string;
  /** The language on screen. */
  language: Language;
  /**
   * Translation is on, we're connected and the coaching is active, so asking
   * again can work.
   */
  canAsk: boolean;
  now: number;
};

/** The other person's message, waiting for a translation it should have. */
function needsTranslation(m: ChatMessage, r: TranslationReader): boolean {
  return (
    r.canAsk &&
    m.userId !== r.myId &&
    !m.system &&
    m.translation?.language !== r.language &&
    m.senderLanguage !== undefined &&
    m.senderLanguage !== r.language &&
    hasWords(m.text)
  );
}

const waitLeft = (m: ChatMessage, now: number) =>
  new Date(m.createdAt).getTime() + TRANSLATION_GRACE_MS - now;

export function translationLine(
  m: ChatMessage,
  r: TranslationReader,
): TranslationLine | null {
  if (m.userId === r.myId || m.system) return null;
  const t = m.translation;
  if (t?.language === r.language) {
    if (t.status !== "translated" || !t.text) return null;
    const from =
      t.sourceLanguage === "de" || t.sourceLanguage === "en"
        ? t.sourceLanguage
        : null;
    return { kind: "translated", text: t.text, from };
  }
  return needsTranslation(m, r) && waitLeft(m, r.now) <= 0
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
    .map((m) => waitLeft(m, r.now))
    .filter((ms) => ms > 0);
  return waits.length > 0 ? Math.min(...waits) : null;
}

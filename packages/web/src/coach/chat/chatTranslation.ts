/**
 * Translated client messages (PER-246, canvas W1): the rules, and the check
 * that a translation is ours. The phone app has the same rules
 * (packages/mobile chat-translation.service.ts and translationCheck.ts).
 */
import type { Language } from "@persistence/i18n";
import type { ClientConsent } from "../translation/TranslationConsents";
import type { ChatMessage, ChatTranslation } from "./chatModel";

/**
 * How long a new message may wait for its translation before the line under it
 * says "Couldn’t translate yet". Most arrive within a few seconds.
 */
export const TRANSLATION_GRACE_MS = 15_000;

const STATUSES: readonly unknown[] = ["translated", "not_needed", "too_long"];
const textOrNull = (v: unknown) => (typeof v === "string" ? v : null);

/** Stream's `translation` field, or null if it isn't shaped like one of ours. */
function readClaim(
  raw: unknown,
): { translation: ChatTranslation; signature: string } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const t = raw as Record<string, unknown>;
  if (
    !STATUSES.includes(t.status) ||
    typeof t.language !== "string" ||
    typeof t.signature !== "string"
  ) {
    return null;
  }
  return {
    translation: {
      status: t.status as ChatTranslation["status"],
      language: t.language,
      sourceLanguage: textOrNull(t.sourceLanguage),
      text: textOrNull(t.text),
    },
    signature: t.signature,
  };
}

/** The translation on a Stream message if our server made it, else null. */
export type TranslationCheck = (
  message: { id: string; text: string },
  raw: unknown,
) => Promise<ChatTranslation | null>;

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );

/**
 * Whoever sends a message can also write a `translation` on it, so ours are
 * signed. This checks one against the public key from `POST /chat/token`: a
 * made-up translation, one copied from another message and one for text that
 * was edited since all come back null.
 *
 * Null when this browser can't check Ed25519 signatures. The page then shows
 * messages as written, as it does with translation off.
 */
export async function translationCheck(
  publicKey: string,
): Promise<TranslationCheck | null> {
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "raw",
      fromBase64Url(publicKey),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
  } catch {
    return null;
  }
  return async (message, raw) => {
    const claim = readClaim(raw);
    if (!claim) return null;
    const { translation: tr, signature } = claim;
    // The exact text the server signs (core's chat/messageTranslation.ts).
    const payload = JSON.stringify([
      "chat-translation-v1",
      message.id,
      message.text,
      tr.status,
      tr.language,
      tr.sourceLanguage,
      tr.text,
    ]);
    try {
      const genuine = await crypto.subtle.verify(
        { name: "Ed25519" },
        key,
        fromBase64Url(signature),
        new TextEncoder().encode(payload),
      );
      return genuine ? tr : null;
    } catch {
      return null;
    }
  };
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
  /** H9: the client hasn't turned translation on. Nothing to press. */
  | { kind: "off" };

export interface TranslationReader {
  myId: string;
  /** The language on screen. */
  language: Language;
  /**
   * Translation is on, we're connected and the coaching is active, so asking
   * again can work.
   */
  canAsk: boolean;
  /** Whether the client agreed. Unless `on`, messages show as written. */
  consent: ClientConsent;
  /**
   * When we saw them agree, if it was while this thread was open: messages
   * already here wait for their translations from then.
   */
  agreedAt: number | null;
  now: number;
}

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
  r.consent === "on" &&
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
  if (r.consent !== "on") {
    return r.consent === "off" && inAnotherLanguage(m, r)
      ? { kind: "off" }
      : null;
  }
  const tr = m.translation;
  if (tr?.language === r.language) {
    if (tr.status !== "translated" || !tr.text) return null;
    const from =
      tr.sourceLanguage === "de" || tr.sourceLanguage === "en"
        ? tr.sourceLanguage
        : null;
    return { kind: "translated", text: tr.text, from };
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

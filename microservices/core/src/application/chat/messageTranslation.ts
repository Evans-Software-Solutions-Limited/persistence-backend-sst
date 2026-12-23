import { createHmac, timingSafeEqual } from "node:crypto";
import { isLanguage, type Language } from "@persistence/i18n";

/**
 * The translation kept on a Stream message, beside the original, in the custom
 * field `translation` (PER-246). Stream is the only place it is stored: it is
 * read, copied to the phone and deleted with the message.
 *
 * Whoever sent a message can also write custom fields on it, so ours is
 * signed. The signature covers the message id, the original text and the
 * translation. That is how the server tells its own saves (nothing to do) from
 * an edited message or a made-up translation (translate again).
 */
export const TRANSLATION_FIELD = "translation";

/**
 * Stream allows 5 KB of custom data on a message. Ours is the only custom data
 * the apps put there; the rest is headroom.
 */
export const MAX_STORED_BYTES = 4_800;

export type StoredStatus =
  /** `text` is the message in the reader's language. */
  | "translated"
  /** The message was already in the reader's language: nothing to show. */
  | "not_needed"
  /** Too long to translate: only the original can be shown. */
  | "too_long";

export interface StoredTranslation {
  status: StoredStatus;
  /** The language it is for. */
  language: Language;
  /** What the message was written in, or null when that isn't known. */
  sourceLanguage: string | null;
  /** Null unless `status` is `translated`. */
  text: string | null;
  /** `textFingerprint` of the original: an app hides it when this differs. */
  source: string;
  signature: string;
}

/** FNV-1a over UTF-16 units: small enough to repeat in the apps. */
export function textFingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

type Unsigned = Pick<
  StoredTranslation,
  "status" | "language" | "sourceLanguage" | "text"
>;

function sign(
  messageId: string,
  original: string,
  t: Unsigned,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "chat-translation-v1",
        messageId,
        original,
        t.status,
        t.language,
        t.sourceLanguage,
        t.text,
      ]),
    )
    .digest("hex")
    .slice(0, 32);
}

export function storedTranslation(
  messageId: string,
  original: string,
  t: Unsigned,
  secret: string,
): StoredTranslation {
  return {
    ...t,
    source: textFingerprint(original),
    signature: sign(messageId, original, t, secret),
  };
}

export function fitsOnMessage(t: StoredTranslation): boolean {
  return (
    Buffer.byteLength(JSON.stringify({ [TRANSLATION_FIELD]: t })) <=
    MAX_STORED_BYTES
  );
}

/** Our translation of `original` for a reader of `language`, or null. */
export function currentTranslation(
  message: { id: string; text: string; translation: unknown },
  language: Language,
  secret: string,
): StoredTranslation | null {
  const t = message.translation as Partial<StoredTranslation> | null;
  if (
    !t ||
    typeof t !== "object" ||
    !isLanguage(t.language) ||
    t.language !== language ||
    typeof t.signature !== "string"
  ) {
    return null;
  }
  const signed: Unsigned = {
    status: t.status as StoredStatus,
    language: t.language,
    sourceLanguage: t.sourceLanguage ?? null,
    text: t.text ?? null,
  };
  const expected = Buffer.from(sign(message.id, message.text, signed, secret));
  const given = Buffer.from(t.signature);
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? storedTranslation(message.id, message.text, signed, secret)
    : null;
}

import {
  createPrivateKey,
  createPublicKey,
  hkdfSync,
  type KeyObject,
  sign,
  verify,
} from "node:crypto";
import { isLanguage, type Language } from "@persistence/i18n";

/**
 * The translation kept on a Stream message, beside the original, in the custom
 * field `translation` (PER-246). Stream is the only place it is stored: it is
 * read, copied to the phone and deleted with the message.
 *
 * Whoever sent a message can also write custom fields on it, and Stream has no
 * setting to stop that. So ours carries an Ed25519 signature only this server
 * can make, over the message id, the original text and the translation. The
 * reader's app checks it with the public key that `POST /chat/token` returns
 * (`translationKey`) and shows the original if it doesn't match, so a made-up
 * translation, or one for text that has since been edited, is never shown. The
 * server uses the same check to tell its own saves from work to do.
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
  /** Ed25519 over `signedPayload`, base64url. */
  signature: string;
}

type Unsigned = Pick<
  StoredTranslation,
  "status" | "language" | "sourceLanguage" | "text"
>;

/** The exact text that is signed. The apps must build the same string. */
export function signedPayload(
  messageId: string,
  original: string,
  t: Unsigned,
): string {
  return JSON.stringify([
    "chat-translation-v1",
    messageId,
    original,
    t.status,
    t.language,
    t.sourceLanguage,
    t.text,
  ]);
}

/** What comes before the 32-byte seed in a PKCS#8 Ed25519 private key. */
const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

export interface TranslationKeys {
  privateKey: KeyObject;
  publicKey: KeyObject;
  /** The raw 32-byte public key, base64url: safe to give to anyone. */
  publicKeyText: string;
}

let cached: { secret: string; keys: TranslationKeys } | undefined;

/**
 * The key pair, derived from the Stream API secret so there is no extra secret
 * to look after. If that secret is changed, older translations stop matching:
 * the apps show the original, and "Try again" makes a new one.
 */
export function translationKeys(secret: string): TranslationKeys {
  if (cached?.secret === secret) return cached.keys;
  const seed = Buffer.from(
    hkdfSync("sha256", secret, "", "chat-translation-ed25519-v1", 32),
  );
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519, seed]),
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey);
  const keys = {
    privateKey,
    publicKey,
    publicKeyText: publicKey
      .export({ format: "der", type: "spki" })
      .subarray(-32)
      .toString("base64url"),
  };
  cached = { secret, keys };
  return keys;
}

export function storedTranslation(
  messageId: string,
  original: string,
  t: Unsigned,
  keys: TranslationKeys,
): StoredTranslation {
  return {
    ...t,
    signature: sign(
      null,
      Buffer.from(signedPayload(messageId, original, t)),
      keys.privateKey,
    ).toString("base64url"),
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
  keys: TranslationKeys,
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
  const genuine = verify(
    null,
    Buffer.from(signedPayload(message.id, message.text, signed)),
    keys.publicKey,
    Buffer.from(t.signature, "base64url"),
  );
  return genuine ? { ...signed, signature: t.signature } : null;
}

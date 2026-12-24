import type { TranslationCheck } from "@/domain/services/chat.service";
import {
  readTranslationClaim,
  signedTranslationPayload,
} from "@/domain/services/chat-translation.service";
import { getCryptoBackend } from "@/adapters/together/security/cryptoBackend";
import { decode64 } from "@/adapters/together/security/encoding";

/** Payloads already proven, so reopening a thread doesn't check them again. */
const REMEMBERED = 500;

/**
 * PER-246: whoever sends a message can also write a `translation` on it, so
 * ours are signed. This checks one against the public key from
 * `POST /chat/token`. A made-up translation, one copied from another message
 * and one for text that was edited since all come back null.
 */
export function translationCheck(publicKey: string): TranslationCheck {
  let key: Uint8Array;
  try {
    key = decode64(publicKey, true);
  } catch {
    return () => null;
  }
  const proven = new Map<string, string>();
  return (message, raw) => {
    const claim = readTranslationClaim(raw);
    if (!claim) return null;
    const { signature, ...translation } = claim;
    const payload = signedTranslationPayload(message, translation);
    if (proven.get(signature) !== payload) {
      try {
        const genuine = getCryptoBackend().ed25519Verify(
          decode64(signature, true),
          new TextEncoder().encode(payload),
          key,
        );
        if (!genuine) return null;
      } catch {
        return null;
      }
      if (proven.size >= REMEMBERED) proven.clear();
      proven.set(signature, payload);
    }
    return translation;
  };
}

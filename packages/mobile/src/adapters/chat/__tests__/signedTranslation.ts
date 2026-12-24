import type { ChatTranslation } from "@/domain/models/chat";
import { signedTranslationPayload } from "@/domain/services/chat-translation.service";
import { nobleCryptoBackend } from "@/adapters/together/security/cryptoBackend";
import { encode64 } from "@/adapters/together/security/encoding";

const seed = new Uint8Array(32).fill(7);

/** Stands in for the server's key pair. */
export const TEST_TRANSLATION_KEY = encode64(
  nobleCryptoBackend.ed25519PublicKey(seed),
  true,
);

/** A `translation` field as the server would save it on `message`. */
export function signedTranslation(
  message: { id: string; text: string },
  over: Partial<ChatTranslation> = {},
) {
  const t: ChatTranslation = {
    status: "translated",
    language: "en",
    sourceLanguage: "de",
    text: "How did your knee feel?",
    ...over,
  };
  const payload = new TextEncoder().encode(
    signedTranslationPayload(message, t),
  );
  return {
    ...t,
    signature: encode64(nobleCryptoBackend.ed25519Sign(payload, seed), true),
  };
}

/**
 * Made by core's `storedTranslation` with the secret "test-secret". Core's
 * `messageTranslation.test.ts` pins the same values, so if the server ever
 * signs something else, a test fails there and says to change the apps too.
 */
export const SERVER_SIGNED = {
  key: "qpEjpi5UQkrH7uY6gq3zzpfwXBmu5K7D6nQ8KH2az5g",
  message: { id: "msg-1", text: "Wie geht’s dem Knie? 💪" },
  translation: {
    status: "translated",
    language: "en",
    sourceLanguage: "de",
    text: "How’s the knee? 💪",
    signature:
      "WzXURa7lIafytGfEPE8UOnQX0K5r13kECiB_CpCqxKSWbSFOOS0Qaq-MslDqhRoL9wntdv4jYjJsLkB-1SN2Bg",
  },
};

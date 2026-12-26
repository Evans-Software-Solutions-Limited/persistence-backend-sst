import type { Language } from "@persistence/i18n";

/**
 * A client agreeing to have what they and one coach write to each other
 * translated, health details included (PER-246, canvas H1–H11).
 * `GET /translation-consents`, from core's `translationConsentHandler.ts`.
 */
export type TranslationConsent = {
  relationshipId: string;
  /** The reader's side of the coaching. Only the client can choose. */
  role: "client" | "coach";
  other: { id: string; name: string | null; language: Language };
  /** False once the two languages match while an agreement is still on. */
  differs: boolean;
  /**
   * `ask`: never answered this wording. `off`: said not now, or turned it off,
   * and isn't asked again. A coach only ever sees `on` or `off`.
   */
  state: "ask" | "on" | "off";
  /** When the client agreed; null for a coach, or when it isn't on. */
  since: string | null;
};

/** Where the client answered. */
export type TranslationConsentSource = "chat" | "form" | "language";

export type TranslationConsentChoice = "agree" | "not_now" | "turn_off";

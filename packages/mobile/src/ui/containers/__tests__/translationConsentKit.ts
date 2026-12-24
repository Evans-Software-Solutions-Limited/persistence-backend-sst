import type { TranslationConsent } from "@/domain/models/translationConsent";

/** A client writing in English, and the coach they are asked about (PER-246). */
export const consentOf = (
  over: Partial<Omit<TranslationConsent, "other">> & {
    other?: Partial<TranslationConsent["other"]>;
  } = {},
): TranslationConsent => ({
  relationshipId: "rel-1",
  role: "client",
  differs: true,
  state: "ask",
  since: null,
  ...over,
  other: {
    id: "coach-1",
    name: "Jordan Reid",
    language: "de",
    ...over.other,
  },
});

export const agreedOn = (
  over: Parameters<typeof consentOf>[0] = {},
): TranslationConsent =>
  consentOf({ state: "on", since: "2026-11-01T09:00:00.000Z", ...over });

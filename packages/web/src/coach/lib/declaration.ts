import { t } from "@persistence/i18n";

/**
 * The coach declaration (design A D6b; Brad, 20 Nov). Confirmed once before a
 * coach's first personal invite, and again whenever the version changes.
 *
 * Wording approved by Brad as it stands (29 Nov, PER-154). It was drafted
 * for PER-124 from common UK practice (CIMSPA-style qualification,
 * professional indemnity + public liability cover, PAR-Q-style screening,
 * scope of practice, data protection); the canvas has no declaration board.
 * The text is in `@persistence/i18n` (`webCoach:declaration.*`).
 * Changing it means bumping `DECLARATION_VERSION` here AND
 * `COACH_DECLARATION_VERSION` on the API (default `2026-11-v1` in
 * microservices/core/src/application/coaching/declaration.ts), so every coach
 * is asked again.
 *
 * In German too, the hash is of the words the coach saw, so it differs from
 * the English one. The version is the same while both say the same thing. The
 * German must be final before German is released: any change to it after that
 * means bumping the version, as for the English (PER-246).
 *
 * The platform verifies nothing and never says "verified".
 */

export const DECLARATION_VERSION = "2026-11-v1";

// Functions, so the text is in the language on screen when it is shown, and
// the hash is of that same text (PER-246).

export const declarationTitle = () => t("webCoach:declaration.title");

export const declarationIntro = () => t("webCoach:declaration.intro");

export const declarationPoints = (): string[] => [
  t("webCoach:declaration.qualifications"),
  t("webCoach:declaration.insurance"),
  t("webCoach:declaration.screening"),
  t("webCoach:declaration.noDiagnosis"),
  t("webCoach:declaration.privacy"),
];

export const declarationFootnote = () => t("webCoach:declaration.footnote");

export const declarationConfirmLabel = () =>
  t("webCoach:declaration.confirmLabel");

/** The exact text the coach confirms, as hashed into their declaration row. */
export function declarationText(): string {
  return [
    declarationTitle(),
    declarationIntro(),
    ...declarationPoints().map((p) => `- ${p}`),
    declarationFootnote(),
  ].join("\n");
}

/** SHA-256 hex of the text; undefined where Web Crypto isn't available. */
export async function declarationTextHash(
  text: string = declarationText(),
): Promise<string | undefined> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return undefined;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function needsDeclaration(status: {
  currentVersion: string;
  acceptedVersion: string | null;
}): boolean {
  return status.acceptedVersion !== status.currentVersion;
}

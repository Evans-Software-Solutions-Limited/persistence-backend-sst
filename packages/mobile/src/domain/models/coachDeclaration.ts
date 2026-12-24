import { t } from "@persistence/i18n";

/**
 * The coach declaration (design A D6b; Brad, 20 Nov), confirmed once before
 * a coach's first personal invite and again whenever the version changes.
 *
 * Wording approved by Brad as it stands (29 Nov, PER-154). It is the same
 * text the web coach workspace shows (`packages/web/src/coach/lib/declaration.ts`,
 * PER-124); the canvas has no declaration board. Keep the two identical: changing the
 * text means bumping `DECLARATION_VERSION` here, on web AND
 * `COACH_DECLARATION_VERSION` on the API, so every coach is asked again. The
 * platform verifies nothing and never says "verified".
 */

export const DECLARATION_VERSION = "2026-11-v1";

// Functions, so the text is in the language on screen when it is shown, and
// the hash is of that same text (PER-246). The German must be final before
// German is released: a change after that means a new version, as in English.

export const declarationTitle = () => t("coach:declaration.title");

export const declarationIntro = () => t("coach:declaration.intro");

export const declarationPoints = (): string[] => [
  t("coach:declaration.qualifications"),
  t("coach:declaration.insurance"),
  t("coach:declaration.screening"),
  t("coach:declaration.noDiagnosis"),
  t("coach:declaration.privacy"),
];

export const declarationFootnote = () => t("coach:declaration.footnote");

export const declarationConfirmLabel = () =>
  t("coach:declaration.confirmLabel");

/** The exact text the coach confirms, as hashed into their declaration row. */
export function declarationText(): string {
  return [
    declarationTitle(),
    declarationIntro(),
    ...declarationPoints().map((p) => `- ${p}`),
    declarationFootnote(),
  ].join("\n");
}

export function needsDeclaration(status: {
  currentVersion: string;
  acceptedVersion: string | null;
}): boolean {
  return status.acceptedVersion !== status.currentVersion;
}

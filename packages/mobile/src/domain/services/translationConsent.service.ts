/**
 * Pure rules for the agreement to translate what a coach and client write to
 * each other (PER-246, canvas H1–H11).
 */
import { TRANSLATION_CONSENT_VERSION } from "@persistence/i18n";
import type {
  TranslationConsent,
  TranslationConsentChoice,
  TranslationConsentSource,
} from "@/domain/models/translationConsent";
import type { AnswerValue } from "@/domain/models/athleteForms";
import type { FormResponse, Question } from "@/domain/models/coachForms";
import { hasWords } from "./chat-translation.service";
import { firstNameOf } from "./chat.service";

export type TranslationConsents = readonly TranslationConsent[] | null;

/**
 * Where translation with this person stands. Null when nothing should show:
 * it is switched off, both use one language, or we couldn't find out.
 *
 * `role` is the reader's: two people can coach each other, and each agreement
 * is its own.
 */
export function consentWith(
  consents: TranslationConsents,
  role: TranslationConsent["role"],
  otherId: string | null | undefined,
): TranslationConsent | null {
  return (
    consents?.find((c) => c.role === role && c.other.id === otherId) ?? null
  );
}

/** The same, for one coaching relationship. */
export const consentIn = (
  consents: TranslationConsents,
  relationshipId: string | undefined,
): TranslationConsent | null =>
  consents?.find((c) => c.relationshipId === relationshipId) ?? null;

/** Their first name, or `fallback` whole when they have no name yet. */
export const calledBy = (consent: TranslationConsent, fallback: string) =>
  consent.other.name?.trim() ? firstNameOf(consent.other.name) : fallback;

/** Only a yes we know of shows a translation. */
export const isAgreed = (consent: TranslationConsent | null): boolean =>
  consent?.state === "on";

/** The client could turn it on, and it would do something. */
export const canTurnOn = (
  consent: TranslationConsent | null,
): consent is TranslationConsent =>
  consent !== null &&
  consent.role === "client" &&
  consent.differs &&
  consent.state !== "on";

/** The client hasn't been asked yet (H1, H6). */
export const shouldAsk = (
  consent: TranslationConsent | null,
): consent is TranslationConsent =>
  canTurnOn(consent) && consent.state === "ask";

/** The coach's side while the client hasn't turned it on (H9). */
export const showsNotTranslated = (
  consent: TranslationConsent | null,
): boolean =>
  consent !== null &&
  consent.role === "coach" &&
  consent.differs &&
  consent.state !== "on";

/** Something they wrote, with its translations only while it is agreed. */
export function agreedOnly<T extends { translations?: unknown }>(
  written: T,
  consent: TranslationConsent | null,
): T {
  return isAgreed(consent) || !written.translations
    ? written
    : { ...written, translations: undefined };
}

/** H9's "Not translated": under what the client typed, for the coach. */
export const isLeftAsWritten = (
  typed: readonly (string | null)[],
  consent: TranslationConsent | null,
): boolean =>
  showsNotTranslated(consent) &&
  typed.some((text) => text !== null && hasWords(text));

/** The client's agreements to show on the Language page (H7). */
export const ownAgreements = (
  consents: TranslationConsents,
): TranslationConsent[] =>
  (consents ?? []).filter(
    (c) => c.role === "client" && (c.differs || c.state === "on"),
  );

/** Whether the client has typed an answer in their own words (H6). */
export function hasTypedAnswer(
  questions: readonly Question[],
  answerAt: (index: number) => AnswerValue | undefined,
): boolean {
  return questions.some((q, i) => {
    const text = typedText(q, answerAt(i));
    return text !== null && hasWords(text);
  });
}

/** Whether a question can be answered in someone's own words. */
export const takesTyping = (q: Question): boolean =>
  q.type === "short_text" ||
  q.type === "long_text" ||
  (q.type === "yes_no" && q.detailsIfYes === true);

/** The words someone typed for a question, or null when there are none. */
export function typedText(question: Question, answer: unknown): string | null {
  if (question.type === "short_text" || question.type === "long_text") {
    return typeof answer === "string" ? answer : null;
  }
  if (typeof answer !== "object" || answer === null) return null;
  const { value, details } = answer as { value?: unknown; details?: unknown };
  return value === true && typeof details === "string" ? details : null;
}

/** The request for one answer: sent at once to agree, queued to decline. */
export function translationChoiceRequest(
  relationshipId: string,
  choice: TranslationConsentChoice,
  source: TranslationConsentSource,
) {
  return {
    endpoint: `/clients/me/relationships/${encodeURIComponent(relationshipId)}/translation-consent`,
    body: { choice, version: TRANSLATION_CONSENT_VERSION, source },
  };
}

/** What a client typed for one question of a response, if anything. */
export function typedAnswer(
  response: Pick<FormResponse, "version" | "answers"> | null,
  questionId: string,
): string | null {
  const question = response?.version.questions.find((q) => q.id === questionId);
  return question ? typedText(question, response!.answers[questionId]) : null;
}

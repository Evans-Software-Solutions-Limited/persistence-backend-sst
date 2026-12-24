import { t, translator } from "@persistence/i18n";

/**
 * What a review leaves on this device. The line is saved with the workout, so
 * it is always kept in English and put into the reader's language when shown.
 */
const OMISSIONS = [
  "unsupported",
  "notesLocation",
  "incomplete",
  "afterPause",
  "notes",
  "unfinished",
  "location",
] as const;
export type Omission = (typeof OMISSIONS)[number];

/** The line to save. */
export const omission = (kind: Omission): string =>
  translator("en")(`together:omitted.${kind}`);

/** A saved line, in the language on screen. */
export function omissionText(saved: string): string {
  const kind = OMISSIONS.find((k) => omission(k) === saved);
  return kind ? t(`together:omitted.${kind}`) : saved;
}

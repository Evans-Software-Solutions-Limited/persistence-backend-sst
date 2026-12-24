/**
 * What the server sends beside text a coach wrote for a client who reads the
 * app in another language, or a client wrote for their coach (PER-246,
 * `coachTextReads.ts` and `clientTextReads.ts` in core). The original
 * is always there too, and is the only one ever edited, copied or sent back.
 */
export type CoachTextTranslation = {
  /** For "Report translation". */
  id: string;
  text: string;
  sourceLanguage: string | null;
};

/** Missing when translation is off, or there isn't one: show the original. */
export type CoachTranslations<Field extends string> = {
  translations?: Partial<Record<Field, CoachTextTranslation>>;
};

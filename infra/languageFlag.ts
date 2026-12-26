/**
 * PER-246: whether languages that aren't released yet are on. Production is
 * empty, so it writes only what `release.json` releases. Every function that writes to people
 * spreads this into its environment, so none of them can differ
 * (`scripts/__tests__/language-flag.test.ts`). The websites have their own
 * switch, VITE_SHOW_UNRELEASED_LANGUAGES in web.ts.
 */
export const languageEnvironment = (stage: string) => ({
  SHOW_UNRELEASED_LANGUAGES: stage === "production" ? "" : "1",
});

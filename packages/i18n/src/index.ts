export * from "./languages";
export * from "./parseNumber";
export * from "./format";
export type { Namespace } from "./areas";
export * from "./release";
export { serverErrorText } from "./serverErrors";
export {
  type Translate,
  currentLanguage,
  loadLanguage,
  onLanguageChange,
  setCurrentLanguage,
  t,
  translator,
} from "./translate";
export { TRANSLATION_CONSENT_VERSION } from "./translationConsent";

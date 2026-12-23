import enWebCoach from "../catalogues/en/webCoach.json";
import enWebCoachTools from "../catalogues/en/webCoachTools.json";
import enErrors from "../catalogues/en/errors.json";
import enReference from "../catalogues/en/reference.json";
import type { AppText } from "./areas";
import { OTHER_LANGUAGES, type OtherLanguage } from "./languages";
import { addText, downloadWhenLoaded } from "./translate";

/**
 * What the coach workspace adds to `web`, loaded with the workspace only.
 */
const ENGLISH: AppText<"webCoach"> = {
  webCoach: enWebCoach,
  webCoachTools: enWebCoachTools,
  errors: enErrors,
  reference: enReference,
};
const DOWNLOADS: Record<OtherLanguage, () => Promise<AppText<"webCoach">>> = {
  de: () => import("./text/webCoach.de"),
};

addText("en", ENGLISH);
for (const language of OTHER_LANGUAGES)
  downloadWhenLoaded(language, DOWNLOADS[language]);

import enCommon from "../catalogues/en/common.json";
import enMarketing from "../catalogues/en/marketing.json";
import type { AppText } from "./areas";
import { OTHER_LANGUAGES, type OtherLanguage } from "./languages";
import { addText, downloadWhenLoaded } from "./translate";

/**
 * The site's text (PER-246): English with the page, and any other language as
 * one file, fetched when it is chosen.
 */
const ENGLISH: AppText<"web"> = { common: enCommon, marketing: enMarketing };
const DOWNLOADS: Record<OtherLanguage, () => Promise<AppText<"web">>> = {
  de: () => import("./text/web.de"),
};

addText("en", ENGLISH);
for (const language of OTHER_LANGUAGES)
  downloadWhenLoaded(language, DOWNLOADS[language]);

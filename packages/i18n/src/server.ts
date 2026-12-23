import enNotifications from "../catalogues/en/notifications.json";
import enErrors from "../catalogues/en/errors.json";
import deNotifications from "../catalogues/de/notifications.json";
import deErrors from "../catalogues/de/errors.json";
import type { AppText } from "./areas";
import { type Language, SUPPORTED_LANGUAGES } from "./languages";
import { addText } from "./translate";

/**
 * What the server writes to people (PER-246). It holds every language, since
 * each message has its own reader, but only these few areas.
 */
const TEXT: Record<Language, AppText<"server">> = {
  en: { notifications: enNotifications, errors: enErrors },
  de: { notifications: deNotifications, errors: deErrors },
};

for (const language of SUPPORTED_LANGUAGES) addText(language, TEXT[language]);

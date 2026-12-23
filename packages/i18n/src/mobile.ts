import enCommon from "../catalogues/en/common.json";
import enAccount from "../catalogues/en/account.json";
import enTrain from "../catalogues/en/train.json";
import enFuel from "../catalogues/en/fuel.json";
import enTogether from "../catalogues/en/together.json";
import enCoach from "../catalogues/en/coach.json";
import enCoachTools from "../catalogues/en/coachTools.json";
import enNotifications from "../catalogues/en/notifications.json";
import enErrors from "../catalogues/en/errors.json";
import enReference from "../catalogues/en/reference.json";
import type { AppText } from "./areas";
import { OTHER_LANGUAGES, type OtherLanguage } from "./languages";
import { addText, readWhenUsed } from "./translate";

/**
 * The app's text (PER-246). Every language is in the app, so it works offline,
 * but `require` inside a function means Metro reads it only when it is used.
 */
const ENGLISH: AppText<"mobile"> = {
  common: enCommon,
  account: enAccount,
  train: enTrain,
  fuel: enFuel,
  together: enTogether,
  coach: enCoach,
  coachTools: enCoachTools,
  notifications: enNotifications,
  errors: enErrors,
  reference: enReference,
};
const READERS: Record<OtherLanguage, () => AppText<"mobile">> = {
  de: () => ({
    common: require("../catalogues/de/common.json"),
    account: require("../catalogues/de/account.json"),
    train: require("../catalogues/de/train.json"),
    fuel: require("../catalogues/de/fuel.json"),
    together: require("../catalogues/de/together.json"),
    coach: require("../catalogues/de/coach.json"),
    coachTools: require("../catalogues/de/coachTools.json"),
    notifications: require("../catalogues/de/notifications.json"),
    errors: require("../catalogues/de/errors.json"),
    reference: require("../catalogues/de/reference.json"),
  }),
};

addText("en", ENGLISH);
for (const language of OTHER_LANGUAGES)
  readWhenUsed(language, READERS[language]);

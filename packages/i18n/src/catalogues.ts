import enCommon from "../catalogues/en/common.json";
import enAccount from "../catalogues/en/account.json";
import enTrain from "../catalogues/en/train.json";
import enFuel from "../catalogues/en/fuel.json";
import enTogether from "../catalogues/en/together.json";
import enCoach from "../catalogues/en/coach.json";
import enCoachTools from "../catalogues/en/coachTools.json";
import enWebCoach from "../catalogues/en/webCoach.json";
import enWebCoachTools from "../catalogues/en/webCoachTools.json";
import enMarketing from "../catalogues/en/marketing.json";
import enNotifications from "../catalogues/en/notifications.json";
import enErrors from "../catalogues/en/errors.json";
import enReference from "../catalogues/en/reference.json";
import deCommon from "../catalogues/de/common.json";
import deAccount from "../catalogues/de/account.json";
import deTrain from "../catalogues/de/train.json";
import deFuel from "../catalogues/de/fuel.json";
import deTogether from "../catalogues/de/together.json";
import deCoach from "../catalogues/de/coach.json";
import deCoachTools from "../catalogues/de/coachTools.json";
import deWebCoach from "../catalogues/de/webCoach.json";
import deWebCoachTools from "../catalogues/de/webCoachTools.json";
import deMarketing from "../catalogues/de/marketing.json";
import deNotifications from "../catalogues/de/notifications.json";
import deErrors from "../catalogues/de/errors.json";
import deReference from "../catalogues/de/reference.json";
import reviewedCommon from "../reviewed/de/common.json";
import reviewedAccount from "../reviewed/de/account.json";
import reviewedTrain from "../reviewed/de/train.json";
import reviewedFuel from "../reviewed/de/fuel.json";
import reviewedTogether from "../reviewed/de/together.json";
import reviewedCoach from "../reviewed/de/coach.json";
import reviewedCoachTools from "../reviewed/de/coachTools.json";
import reviewedWebCoach from "../reviewed/de/webCoach.json";
import reviewedWebCoachTools from "../reviewed/de/webCoachTools.json";
import reviewedMarketing from "../reviewed/de/marketing.json";
import reviewedNotifications from "../reviewed/de/notifications.json";
import reviewedErrors from "../reviewed/de/errors.json";
import reviewedReference from "../reviewed/de/reference.json";
import type { Language } from "./languages";

/** Text by key, nested as the screens are. Plurals are `key_one` and `key_other`. */
export interface Catalogue {
  readonly [key: string]: string | Catalogue;
}

/**
 * One namespace per area of the product, all listed from the start, so two
 * branches moving different areas never edit the same file.
 */
export const NAMESPACES = [
  "common",
  "account",
  "train",
  "fuel",
  "together",
  "coach",
  "coachTools",
  "webCoach",
  "webCoachTools",
  "marketing",
  "notifications",
  "errors",
  "reference",
] as const;
export type Namespace = (typeof NAMESPACES)[number];

/** The shape `i18next` takes as `resources`. */
export const catalogues = {
  en: {
    common: enCommon,
    account: enAccount,
    train: enTrain,
    fuel: enFuel,
    together: enTogether,
    coach: enCoach,
    coachTools: enCoachTools,
    webCoach: enWebCoach,
    webCoachTools: enWebCoachTools,
    marketing: enMarketing,
    notifications: enNotifications,
    errors: enErrors,
    reference: enReference,
  },
  de: {
    common: deCommon,
    account: deAccount,
    train: deTrain,
    fuel: deFuel,
    together: deTogether,
    coach: deCoach,
    coachTools: deCoachTools,
    webCoach: deWebCoach,
    webCoachTools: deWebCoachTools,
    marketing: deMarketing,
    notifications: deNotifications,
    errors: deErrors,
    reference: deReference,
  },
} satisfies Record<Language, Record<Namespace, Catalogue>>;

/** What a native speaker has approved: key → `reviewStamp` of the two texts. */
export const reviewed: Record<Namespace, Readonly<Record<string, string>>> = {
  common: reviewedCommon,
  account: reviewedAccount,
  train: reviewedTrain,
  fuel: reviewedFuel,
  together: reviewedTogether,
  coach: reviewedCoach,
  coachTools: reviewedCoachTools,
  webCoach: reviewedWebCoach,
  webCoachTools: reviewedWebCoachTools,
  marketing: reviewedMarketing,
  notifications: reviewedNotifications,
  errors: reviewedErrors,
  reference: reviewedReference,
};

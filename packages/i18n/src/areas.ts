import type account from "../catalogues/en/account.json";
import type coach from "../catalogues/en/coach.json";
import type coachTools from "../catalogues/en/coachTools.json";
import type common from "../catalogues/en/common.json";
import type errors from "../catalogues/en/errors.json";
import type fuel from "../catalogues/en/fuel.json";
import type marketing from "../catalogues/en/marketing.json";
import type notifications from "../catalogues/en/notifications.json";
import type reference from "../catalogues/en/reference.json";
import type together from "../catalogues/en/together.json";
import type train from "../catalogues/en/train.json";
import type webCoach from "../catalogues/en/webCoach.json";
import type webCoachTools from "../catalogues/en/webCoachTools.json";

/** Text by key, nested as the screens are. Plurals are `key_one`, `key_other`. */
export interface Catalogue {
  readonly [key: string]: string | Catalogue;
}

/** Every key there is. Types only: this file brings no text into a bundle. */
export interface EnglishText {
  common: typeof common;
  account: typeof account;
  train: typeof train;
  fuel: typeof fuel;
  together: typeof together;
  coach: typeof coach;
  coachTools: typeof coachTools;
  webCoach: typeof webCoach;
  webCoachTools: typeof webCoachTools;
  marketing: typeof marketing;
  notifications: typeof notifications;
  errors: typeof errors;
  reference: typeof reference;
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
] as const satisfies readonly (keyof EnglishText)[];
export type Namespace = (typeof NAMESPACES)[number];

/**
 * Which areas each app carries. `web` is every page of the site; `webCoach` is
 * what the coach workspace adds to it.
 */
export const APP_AREAS = {
  web: ["common", "marketing"],
  webCoach: ["webCoach", "webCoachTools", "errors", "reference"],
  mobile: [
    "common",
    "account",
    "train",
    "fuel",
    "together",
    "coach",
    "coachTools",
    "notifications",
    "errors",
    "reference",
  ],
  server: ["notifications", "errors"],
} as const satisfies Record<string, readonly Namespace[]>;
export type App = keyof typeof APP_AREAS;

/** One language's text for one app: exactly its areas. */
export type AppText<A extends App> = Readonly<
  Record<(typeof APP_AREAS)[A][number], Catalogue>
>;

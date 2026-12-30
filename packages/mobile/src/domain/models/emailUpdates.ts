/**
 * "Email updates" (PER-266): the signed-in person's answer about marketing
 * email, as `GET` / `PUT /me/email-updates` carry it.
 *
 * Nothing to do with `profiles.marketing_consent`, which is advertising
 * measurement.
 */

/** `not_asked`: no answer on record for this account. */
export type EmailUpdatesStatus = "on" | "off" | "not_asked";

export type EmailUpdatesView = {
  status: EmailUpdatesStatus;
  basis: "consent" | "soft_opt_in" | null;
  answeredAt: string | null;
};

/**
 * The wording the app shows on each of its surfaces. The server refuses a yes
 * whose version isn't the one it records, so these move together with
 * `microservices/core/src/application/emailUpdates/surfaces.ts`, and change
 * whenever the text shown changes in any language.
 */
export const EMAIL_WORDING = {
  app_sign_up: "box-1",
  app_prompt_existing: "prompt-existing-1",
  app_prompt_new: "prompt-new-1",
  app_settings: "settings-1",
} as const;

export type AppEmailSurface = keyof typeof EMAIL_WORDING;

export type EmailAnswerInput = {
  wants: boolean;
  surface: AppEmailSurface;
  wording: string;
};

import type { EmailMarketingBasis } from "@persistence/db";

/**
 * Every place someone can answer about marketing email ("Email updates"), and
 * how each one asks (PER-266, canvas "Email updates").
 *
 * `opt_in`: nobody is emailed unless they said yes. An unticked box or a
 * button they choose. The basis is `consent`.
 *
 * `opt_out`: the "soft opt-in". Paying customers are emailed unless they tick
 * "Don't email me these". Only lawful where there is a sale and the opt-out is
 * offered when the address is collected, so only the paid sign-ups use it.
 *
 * The approach is a setting per surface on purpose: if legal confirms that
 * free sign-up qualifies for the soft opt-in, change `approach` there and its
 * wording version, and nothing else.
 *
 * No box is ever pre-ticked on any surface. That is the apps' and the
 * website's job; this file only decides what an answer means.
 *
 * `wording` names the exact text the person saw. Change the version whenever
 * that text changes in any language, so the history says what was agreed to.
 */
export type EmailApproach = "opt_in" | "opt_out";

interface Surface {
  approach: EmailApproach;
  /** The current wording version for this surface. */
  wording: string;
  /** Who may send an answer for it. */
  from: "app" | "website" | "system";
}

export const EMAIL_SURFACES = {
  /** 1a/1b: the box on the app's sign-up form. */
  app_sign_up: { approach: "opt_in", wording: "box-1", from: "app" },
  /** 3a: the one-time pop-up for people who joined before we asked. */
  app_prompt_existing: {
    approach: "opt_in",
    wording: "prompt-existing-1",
    from: "app",
  },
  /** 3b: the one-time pop-up for new Google and Apple sign-ups. */
  app_prompt_new: { approach: "opt_in", wording: "prompt-new-1", from: "app" },
  /** 2a–2c: the "Email updates" switch in Privacy Settings. */
  app_settings: { approach: "opt_in", wording: "settings-1", from: "app" },
  /** 8a–8c: the website form on Home. */
  website_form: { approach: "opt_in", wording: "box-1", from: "website" },
  /** 8d: the same form on /updates, the page posts link to. */
  website_updates_page: {
    approach: "opt_in",
    wording: "box-1",
    from: "website",
  },
  /** Voucher redemption is free, so it uses the box from 1a. */
  voucher_redeem: { approach: "opt_in", wording: "box-1", from: "website" },
  /** 4a/4b: coach plan sign-up. */
  coach_sign_up: {
    approach: "opt_out",
    wording: "soft-opt-in-1",
    from: "website",
  },
  /** 5a/5b: founding access checkout. */
  founding_checkout: {
    approach: "opt_out",
    wording: "soft-opt-in-1",
    from: "website",
  },
  /** 5a/5b: Blue Light Card checkout. */
  blc_checkout: {
    approach: "opt_out",
    wording: "soft-opt-in-1",
    from: "website",
  },
  /** 6a: the link in a marketing email, and the mail app's one-click. */
  unsubscribe_link: {
    approach: "opt_in",
    wording: "unsubscribe-1",
    from: "system",
  },
  /** 6b: "Resubscribe" on the unsubscribe page. */
  resubscribe_link: {
    approach: "opt_in",
    wording: "resubscribe-1",
    from: "system",
  },
  /** Resend told us about an unsubscribe or a spam complaint. */
  resend_webhook: { approach: "opt_in", wording: "resend-1", from: "system" },
  /** The account was deleted. Only ever a withdrawal. */
  account_deleted: {
    approach: "opt_in",
    wording: "account-deleted-1",
    from: "system",
  },
} as const satisfies Record<string, Surface>;

export type EmailSurface = keyof typeof EMAIL_SURFACES;

/** The surfaces a signed-in app may answer for. */
export const APP_SURFACES = [
  "app_sign_up",
  "app_prompt_existing",
  "app_prompt_new",
  "app_settings",
] as const satisfies readonly EmailSurface[];
export type AppSurface = (typeof APP_SURFACES)[number];

/**
 * The website surfaces a signed-in account answers for itself: the paid
 * sign-ups, once the purchase has gone through, and voucher redemption.
 */
export const ACCOUNT_WEB_SURFACES = [
  "coach_sign_up",
  "founding_checkout",
  "blc_checkout",
  "voucher_redeem",
] as const satisfies readonly EmailSurface[];

/** Every surface `PUT /me/email-updates` takes. */
export const ACCOUNT_SURFACES = [
  ...APP_SURFACES,
  ...ACCOUNT_WEB_SURFACES,
] as const satisfies readonly EmailSurface[];

export const wordingFor = (surface: EmailSurface): string =>
  EMAIL_SURFACES[surface].wording;

/** The basis a yes on this surface rests on. */
export const basisFor = (surface: EmailSurface): EmailMarketingBasis =>
  EMAIL_SURFACES[surface].approach === "opt_out" ? "soft_opt_in" : "consent";

/**
 * Whether a yes from this surface was given by someone who proved the address
 * is theirs: signed in to the app with a confirmed address, or holding the
 * address's own unsubscribe link. Only such a yes may turn email back on for
 * an address that is unsubscribed at Resend. A form anyone can type any
 * address into never may. Nor may a paid sign-up: leaving "Don't email me
 * these" unticked is not asking for the emails back. The voucher page's box
 * may: it is a yes ticked by a signed-in account with a confirmed address.
 */
export const provesOwnership = (surface: string): boolean =>
  surface === "resubscribe_link" ||
  surface === "voucher_redeem" ||
  (Object.hasOwn(EMAIL_SURFACES, surface) &&
    EMAIL_SURFACES[surface as EmailSurface].from === "app");

/**
 * Coach platform access links (PER-146). The web coach platform is only for
 * coaches with an active coach subscription; everyone else goes to the coach
 * plans page, which is the Pricing page with its Coaches tab open.
 */

/** The Pricing page with the Coaches tab selected. */
export const COACH_PLANS_PATH = "/pricing?for=coaches";

/**
 * Where `/coach` sends someone without coach access. `from=coach` makes the
 * Pricing page explain why they landed there.
 */
export const COACH_PLANS_REDIRECT = `${COACH_PLANS_PATH}&from=coach`;

/** The coach platform sign-in, linked from the marketing nav and footer. */
export const COACH_SIGN_IN_PATH = "/coach/login";

/**
 * The web coach sign-up and checkout (Brad, 9 Dec 2026): create an account or
 * sign in, answer two questions, choose a coach plan, pay by card.
 */
export const COACH_JOIN_PATH = "/coach/join";

/** Cancel a plan bought by card on the website. */
export const COACH_CANCEL_PATH = "/coach/cancel";

/** Sign in, then back to `COACH_CANCEL_PATH`. */
export const COACH_CANCEL_SIGN_IN_PATH = `${COACH_SIGN_IN_PATH}?next=cancel`;

/** The `?next=` values sign-in honours, and where each goes. */
const NEXT_PATHS: Readonly<Record<string, string>> = {
  join: COACH_JOIN_PATH,
  cancel: COACH_CANCEL_PATH,
};

/** `?next=…` to carry through a sign-in link's email, or "". */
export function nextQuery(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  return Object.hasOwn(NEXT_PATHS, next) ? `?next=${next}` : "";
}

/**
 * Where coach sign-in goes next: back to the sign-up for `?next=join` (a new
 * coach signing in, or confirming their email, part-way through it), to
 * cancelling a plan for `?next=cancel`, else Today. Only those values are
 * honoured, so it can never redirect off-site.
 */
export function afterSignIn(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  return Object.hasOwn(NEXT_PATHS, next) ? NEXT_PATHS[next] : "/coach/today";
}

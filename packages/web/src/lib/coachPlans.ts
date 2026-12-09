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

/**
 * Where coach sign-in goes next: back to the sign-up for `?next=join` (a new
 * coach signing in, or confirming their email, part-way through it), else
 * Today. Only that one value is honoured, so it can never redirect off-site.
 */
export function afterSignIn(search: string): string {
  return new URLSearchParams(search).get("next") === "join"
    ? COACH_JOIN_PATH
    : "/coach/today";
}

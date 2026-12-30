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
 * coach signing in part-way through it), else Today. Only that one value is
 * honoured, so it can never redirect off-site.
 */
export function afterSignIn(search: string): string {
  return new URLSearchParams(search).get("next") === "join"
    ? COACH_JOIN_PATH
    : "/coach/today";
}

/**
 * The sign-up's emailed links (confirm your email, magic link) come back to
 * plain `/coach/callback`. Supabase only honours a return address that is on
 * its allowed list, and the listed one has no query: with `?next=join` on the
 * end it fell back to the phone app's address, which a computer opens as a
 * blank tab (30 Dec 2026). So "this is a sign-up" is kept in this browser
 * instead, for as long as a link can reasonably still be opened.
 */
const JOIN_RETURN_KEY = "persistence.coach.joinReturn";
const JOIN_RETURN_MS = 24 * 60 * 60 * 1000;

/** Call just before asking for an emailed link from the sign-up. */
export function rememberJoinReturn(now: number = Date.now()): void {
  try {
    window.localStorage.setItem(JOIN_RETURN_KEY, String(now));
  } catch {
    // Storage is off: the link still signs them in, and opens Today.
  }
}

/** Call when a link is asked for, or someone signs in, outside the sign-up. */
export function forgetJoinReturn(): void {
  try {
    window.localStorage.removeItem(JOIN_RETURN_KEY);
  } catch {
    // Nothing was kept.
  }
}

function joinReturnRemembered(now: number): boolean {
  try {
    const at = Number(window.localStorage.getItem(JOIN_RETURN_KEY));
    return at > 0 && now >= at && now - at <= JOIN_RETURN_MS;
  } catch {
    return false;
  }
}

/**
 * Where a magic link goes once it has signed someone in (a confirm-email
 * link says it is a sign-up in its own hash and never gets here). A link sent
 * before this change still carries `?next=join`, so that is honoured too.
 * Opened in another browser, the note is not there and they land on Today.
 * Only reads the note, so asking twice gives the same answer; it runs out by
 * itself, and anything asked for outside the sign-up clears it.
 */
export function afterCallback(
  search: string,
  now: number = Date.now(),
): string {
  return joinReturnRemembered(now) ? COACH_JOIN_PATH : afterSignIn(search);
}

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

/**
 * Where coach sign-in goes next: back to the sign-up for `?next=join` (a new
 * coach signing in part-way through it), to cancelling a plan for
 * `?next=cancel`, else Today. Only those values are
 * honoured, so it can never redirect off-site.
 */
export function afterSignIn(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  return Object.hasOwn(NEXT_PATHS, next) ? NEXT_PATHS[next] : "/coach/today";
}

/**
 * The sign-up's emailed links (confirm your email, magic link) come back to
 * plain `/coach/callback`. Supabase only honours a return address that is on
 * its allowed list, and the listed one has no query: with `?next=join` on the
 * end it fell back to the phone app's address, which a computer opens as a
 * blank tab (30 Dec 2026). So "this is a sign-up" is kept in this browser
 * instead, for as long as a link can reasonably still be opened. Signing in to
 * cancel a plan has the same problem, so its note is kept here too, as
 * `cancel:<time>`; the sign-up's is the time alone.
 */
const JOIN_RETURN_KEY = "persistence.coach.joinReturn";
const CANCEL_NOTE = "cancel:";
const JOIN_RETURN_MS = 24 * 60 * 60 * 1000;

/** Call just before asking for an emailed link from the sign-up. */
export function rememberJoinReturn(now: number = Date.now()): void {
  keepNote(String(now));
}

/**
 * Call once the sign-in page has sent a link: keeps where that page was asked
 * to go next, or clears an earlier note when it was asked for nothing.
 */
export function rememberSignInReturn(
  search: string,
  now: number = Date.now(),
): void {
  const next = afterSignIn(search);
  if (next === COACH_JOIN_PATH) rememberJoinReturn(now);
  else if (next === COACH_CANCEL_PATH) keepNote(`${CANCEL_NOTE}${now}`);
  else forgetJoinReturn();
}

function keepNote(note: string): void {
  try {
    window.localStorage.setItem(JOIN_RETURN_KEY, note);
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

/** The page the note in this browser names, or null when none is in date. */
function rememberedReturn(now: number): string | null {
  try {
    const note = window.localStorage.getItem(JOIN_RETURN_KEY) ?? "";
    const cancelling = note.startsWith(CANCEL_NOTE);
    const at = Number(cancelling ? note.slice(CANCEL_NOTE.length) : note);
    if (!(at > 0 && now >= at && now - at <= JOIN_RETURN_MS)) return null;
    return cancelling ? COACH_CANCEL_PATH : COACH_JOIN_PATH;
  } catch {
    return null;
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
  return rememberedReturn(now) ?? afterSignIn(search);
}

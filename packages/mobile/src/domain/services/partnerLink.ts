/**
 * A partner code as a link (PER-247, canvas G4 "Copy link"). It opens
 * Training partners with that person ready to invite; nobody is added until
 * the invitation is sent and accepted. The QR still carries the bare code, so
 * an older version of the app can scan it.
 */
export const PARTNER_LINK_PATH = "together/partners";

/** The page on our site that opens the app at {@link PARTNER_LINK_PATH}. */
export const PARTNER_WEB_PATH = "partner";

/**
 * The site for each build that has one, by the build's own scheme, so a link
 * from the staging app opens the staging app. The page there hands the code
 * to the app, or to the store on a phone without it.
 */
const SITES: Readonly<Record<string, string>> = {
  persistencemobile: "https://persistence.evans-software-solutions.com",
  "persistencemobile-staging":
    "https://staging.persistence.evans-software-solutions.com",
};

/**
 * A link a messenger makes tappable (PER-265), or null for a build with no
 * site of its own (development), which keeps its own-scheme link.
 */
export function partnerWebLink(
  scheme: string | null | undefined,
  code: string,
): string | null {
  const site = scheme ? SITES[scheme] : undefined;
  return site ? `${site}/${PARTNER_WEB_PATH}?code=${code}` : null;
}

const CODE = /^[A-Za-z0-9_-]{32}$/;

/**
 * The code in a scanned, pasted or opened value: bare, inside the app's link
 * or the site's, or in the whole message somebody was sent.
 */
export function partnerCodeFrom(
  value: string | null | undefined,
): string | null {
  const text = value?.trim() ?? "";
  if (CODE.test(text)) return text;
  const query = /(?:together\/partners|\/partner)\/?\?(\S*)/.exec(text)?.[1];
  if (!query) return null;
  const code = /(?:^|&)code=([^&#]*)/.exec(query)?.[1] ?? "";
  return CODE.test(code) ? code : null;
}

/**
 * Whether a failed lookup is the server saying the code doesn't exist any
 * more. Nothing else (no signal, too many searches, a broken answer) is a
 * reason to ask a partner for a new code.
 */
export function partnerCodeGone(failure: unknown): boolean {
  const { code, status } = (failure ?? {}) as {
    code?: unknown;
    status?: unknown;
  };
  return code === "not_found" || status === 404;
}

/**
 * A partner code as a link (PER-247, canvas G4 "Copy link"). It opens
 * Training partners with that person ready to invite; nobody is added until
 * the invitation is sent and accepted. The QR still carries the bare code, so
 * an older version of the app can scan it.
 */
export const PARTNER_LINK_PATH = "together/partners";

const CODE = /^[A-Za-z0-9_-]{32}$/;

/** The code in a scanned, pasted or opened value: bare, or inside our link. */
export function partnerCodeFrom(
  value: string | null | undefined,
): string | null {
  const text = value?.trim() ?? "";
  if (CODE.test(text)) return text;
  const query = /together\/partners\/?\?(.*)$/.exec(text)?.[1];
  if (!query) return null;
  const code = /(?:^|&)code=([^&#]*)/.exec(query)?.[1] ?? "";
  return CODE.test(code) ? code : null;
}

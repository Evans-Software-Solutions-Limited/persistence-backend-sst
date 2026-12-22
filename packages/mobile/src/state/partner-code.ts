import { partnerCodeFrom } from "@/domain/services/partnerLink";
import { accountSlot } from "./account-slot";

/** Your partner code, as the server issued it (7 days). */
export type PartnerCode = { code: string; expiresAt: string };

export const isPartnerCodeLive = (value: PartnerCode, now = Date.now()) =>
  Date.parse(value.expiresAt) > now;

/**
 * The partner code this phone last issued (PER-247). Issuing another cancels
 * it on the server, and with it any link already shared, so it is kept and
 * reused until it expires. An expired code is never given back. The server
 * lets a code be used more than once; only a newer code cancels it.
 */
export const keptPartnerCode = accountSlot<PartnerCode>(
  "persistence.together.partner-code.v1",
  (value) => {
    const v = value as Partial<PartnerCode> | null | undefined;
    if (typeof v?.code !== "string" || typeof v.expiresAt !== "string")
      return null;
    const code = { code: v.code, expiresAt: v.expiresAt };
    return partnerCodeFrom(v.code) === v.code && isPartnerCodeLive(code)
      ? code
      : null;
  },
);

import { t } from "@persistence/i18n";
import { activeSession, signOut } from "./auth";

export interface Challenge {
  challengeId: string;
  verified: boolean;
  eligibilityEmail: string;
  accountEmail: string;
  businessName: string;
  tierName: string;
  months: number;
  expiresAt: string;
}
export interface Redemption {
  voucherId: string;
  businessName: string;
  tierName: string;
  months: number;
  eligibilityEmail: string;
  accountEmail: string;
  expiresAt: string;
}

async function post<T>(
  path: string,
  body: unknown,
  authenticated = true,
): Promise<T> {
  const session = authenticated ? await activeSession() : null;
  const base = import.meta.env.VITE_CORE_API_URL?.replace(/\/$/, "");
  if (!base) throw new Error(t("marketing:redeem.error.notConfigured"));
  const res = await fetch(`${base}/vouchers/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (authenticated && res.status === 401) {
      signOut();
      throw new Error(t("marketing:redeem.error.sessionExpired"));
    }
    throw new Error(
      typeof result.message === "string"
        ? result.message
        : t("marketing:redeem.error.redeemFailed"),
    );
  }
  if (!result.data)
    throw new Error(t("marketing:redeem.error.serverIncomplete"));
  return result.data as T;
}
export const voucherApi = {
  check: (code: string, eligibilityEmail?: string) =>
    post<{ valid: true; requiresEligibilityEmail: boolean }>(
      "check",
      { code, eligibilityEmail },
      false,
    ),
  prepare: (code: string, eligibilityEmail?: string) =>
    post<Challenge>("prepare", { code, eligibilityEmail }),
  verify: (challengeId: string, otp: string) =>
    post<Challenge>("verify", { challengeId, otp }),
  redeem: (challengeId: string) => post<Redemption>("redeem", { challengeId }),
};

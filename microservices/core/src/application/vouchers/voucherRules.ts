import type { GrantableTierId } from "@persistence/subscription-catalog";
import { createHash, randomBytes } from "node:crypto";
export class VoucherError extends Error {
  readonly code: string;
  readonly status: 400 | 401 | 404 | 409 | 429 | 503;
  constructor(
    code = "invalid_voucher",
    status: VoucherError["status"] = 400,
    message = "Unable to use this voucher or verification. Check your details and try again.",
  ) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
export function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new VoucherError("invalid_email");
  return email;
}
/**
 * The inbox a normalized address delivers to, for telling when two addresses
 * are one person: `sam+2@acme.test` is `sam@acme.test`, and Gmail also ignores
 * dots and treats googlemail.com as gmail.com. Only ever compare with it. Mail
 * and eligibility use the address as it was typed. Aliases an email provider
 * keeps to itself (a second name for one inbox) can't be seen from here.
 */
export function mailboxKey(email: string): string {
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1);
  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  // A leading "+" is the name itself, not a tag.
  const untagged = email.slice(0, at).replace(/(?<=.)\+.*$/, "");
  return gmail
    ? `${untagged.replaceAll(".", "")}@gmail.com`
    : `${untagged}@${domain}`;
}
export function normalizeDomains(values: string[]): string[] {
  if (values.length > 50) throw new VoucherError("invalid_domains");
  return [
    ...new Set(
      values.map((v) => {
        const d = v.trim().toLowerCase();
        if (
          d.length > 253 ||
          !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)
        )
          throw new VoucherError("invalid_domains");
        return d;
      }),
    ),
  ];
}
export function eligible(
  email: string,
  domains: string[],
  exact: string | null,
): boolean {
  return (
    (!exact || email === exact) &&
    (!domains.length || domains.includes(email.split("@")[1]))
  );
}
export function generateCode(): string {
  return `PERSIST-${randomBytes(16).toString("hex").toUpperCase()}`;
}
export function canonicalCode(code: string): string {
  return code.trim().toUpperCase();
}
export interface BatchInput {
  businessName: string;
  reference?: string;
  quantity: number;
  tierName: GrantableTierId;
  months: number;
  allowedDomains: string[];
  redeemBy: string | null;
  employeeEmails?: string[];
}
